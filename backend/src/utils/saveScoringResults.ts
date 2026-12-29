import { isDeepStrictEqual } from "node:util";
import type { Firestore } from "firebase-admin/firestore";
import {
  League,
  PlayerScoreData,
  RunScoresResponse,
  Team,
  getCurrentSeason,
} from "@ff-mern/ff-types";
import { rememberStanding } from "./standings.js";
import { calculateCumulativeScores } from "./cumulativeScoring.js";
import { withRosterScoreAliases } from "./scoringNames.js";
import { resolveScoringLineup } from "./scoringResolution.js";

/** Recalculate from current lineups, but only send changed results to Firestore. */
export const saveScoringResults = async (
  db: Firestore,
  leagueId: string,
  league: League,
  week: number,
  data: PlayerScoreData,
  completed: Set<string>
): Promise<RunScoresResponse & { updated: boolean }> => {
  const season = getCurrentSeason();
  const leagueRef = db.collection("leagues").doc(leagueId);
  const weeklyRef = db
    .collection("leagueScoringData")
    .doc(`${season}${week}${leagueId}`);
  const cumulativeRef = db.collection("cumulativePlayerScores").doc(leagueId);

  const committed = await db.runTransaction(async (transaction) => {
    // All comparisons use transactional reads, so overlapping runs and lineup
    // saves retry against current results instead of committing a stale plan.
    const [leagueSnapshot, weeklySnapshot, cumulativeSnapshot] =
      await transaction.getAll(leagueRef, weeklyRef, cumulativeRef);
    const currentLeague = leagueSnapshot.data() as League | undefined;
    if (
      !currentLeague ||
      !isDeepStrictEqual(currentLeague.scoringSettings, league.scoringSettings)
    ) {
      throw new Error(
        "Scoring settings changed during this run; please calculate scores again."
      );
    }
    if (week > currentLeague.numWeeks) {
      throw new Error("Week is out of range");
    }
    const snapshot = await transaction.get(
      db.collection("teams").where("league", "==", leagueId)
    );
    // Cache only the version we actually read, before any score changes.
    const teams = snapshot.docs.map((doc) => {
      const team = doc.data() as Team;
      if (doc.updateTime) rememberStanding(doc, team);
      return team;
    });
    const scoringData = withRosterScoreAliases(data, teams, week);
    const errors: RunScoresResponse["errors"] = [];
    const substitutionsToLog: {
      teamId: string;
      starter: string;
      backup: string;
      slot: string;
    }[] = [];
    const teamUpdates = teams.map((team) => {
      const resolved = resolveScoringLineup(team, week, scoringData, completed);
      errors.push(...resolved.errors);
      const previousSubstitutions = team.weekInfo[week].substitutions || [];
      for (const substitution of resolved.substitutions) {
        if (
          !previousSubstitutions.some((previous) =>
            isDeepStrictEqual(previous, substitution)
          )
        )
          substitutionsToLog.push({ teamId: team.id, ...substitution });
      }
      const info = {
        ...team.weekInfo[week],
        weekScore: resolved.weekScore,
        scoringLineup: resolved.lineup,
        substitutions: resolved.substitutions,
      };
      const changed = !isDeepStrictEqual(team.weekInfo[week], info);
      team.weekInfo[week] = info;
      return changed;
    });
    const previousCumulative = cumulativeSnapshot.data() || {};
    // Use original provider keys; roster aliases must never duplicate totals.
    const cumulative = calculateCumulativeScores(
      previousCumulative,
      week,
      data
    );
    const weeklyChanged = !isDeepStrictEqual(
      weeklySnapshot.data()?.playerData,
      scoringData
    );
    const cumulativeChanged = !isDeepStrictEqual(
      previousCumulative,
      cumulative
    );
    const lastScoredWeek = Math.max(week, currentLeague.lastScoredWeek || 0);
    const leagueChanged = currentLeague.lastScoredWeek !== lastScoredWeek;

    // Finish calculating every result before queuing any writes. Firestore
    // commits changed teams, player scores, totals and status atomically.
    snapshot.docs.forEach((doc, index) => {
      if (teamUpdates[index]) {
        transaction.update(doc.ref, { weekInfo: teams[index].weekInfo });
      }
    });
    if (weeklyChanged) transaction.set(weeklyRef, { playerData: scoringData });
    if (cumulativeChanged) transaction.set(cumulativeRef, cumulative);
    if (leagueChanged) transaction.update(leagueRef, { lastScoredWeek });

    return {
      substitutionsToLog,
      teams,
      errors,
      data: scoringData,
      updated:
        weeklyChanged ||
        cumulativeChanged ||
        leagueChanged ||
        teamUpdates.some(Boolean),
    };
  });
  const { substitutionsToLog, ...result } = committed;
  // Firestore can retry the callback. Log only the committed attempt, after
  // saving, so failed writes and unchanged scoring runs never announce a swap.
  for (const substitution of substitutionsToLog)
    console.log(
      JSON.stringify({
        event: "backup_substitution_applied",
        leagueId,
        season,
        week,
        ...substitution,
      })
    );
  for (const warning of result.errors) {
    console.warn(
      JSON.stringify({
        event: "scoring_lineup_warning",
        leagueId,
        season,
        week,
        teamId: warning.team.id,
        slot: warning.player.lineup,
        starter: warning.player.fullName,
        backup: warning.player.backup,
        reason: warning.desc,
      })
    );
  }
  return result;
};
