import { withRosterScoreAliases } from "@ff-mern/ff-types";
import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Container, Button, Alert } from "react-bootstrap";
import LeagueButton from "../shared/LeagueButton";
import TeamScoringBreakdown from "./TeamScoringBreakdown";
import EditWeek from "../shared/EditWeek";
import "../../CSS/LeaguePages.css";
import { useLeagueWeek } from "../../hooks/useLeagueWeek";
import { useStandings } from "../../hooks/query/useStandings";
import { usePlayerScores } from "../../hooks/query/usePlayerScores";
import {
  ScoringToggleType,
  StatTypeToggleButton,
} from "../shared/StatTypeToggleButton";
import { useRunScoresMutation } from "../../hooks/query/useRunScoresMutation";
import { useSingleTeam } from "../../hooks/query/useSingleTeam";
import { TeamSelectionDropdown } from "../shared/TeamSelectionDropdown";

const RunScores = () => {
  const { id } = useParams() as { id: string };
  const { league, week, setWeek, leagueLoading } = useLeagueWeek(id);
  const standings = useStandings(id);
  const teams = standings.data?.teams ?? [];
  const [selection, setSelectedTeamId] = useState<string>();
  const selectedTeamId = teams.find((team) => team.id === selection)?.id ?? teams[0]?.id;
  const { team: selectedTeam, isLoading: teamLoading } = useSingleTeam(selectedTeamId);
  const scores = usePlayerScores(id, week, !!league);
  const playerData = useMemo(
    () => selectedTeam && scores.data
      ? withRosterScoreAliases(scores.data.players, [selectedTeam], week)
      : undefined,
    [selectedTeam, scores.data, week]
  );
  const [selectedDisplay, setDisplay] = useState<ScoringToggleType>("scoring");
  const {
    mutate: runScores,
    isLoading: scoresLoading,
    data: scoringResult,
    error: scoringError,
  } = useRunScoresMutation(id, week);
  const dataLoading = leagueLoading || standings.isLoading || teamLoading || scoresLoading;

  const updateSelectedTeam = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedTeamId(e.target.value);
  };

  const handleToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDisplay(e.target.value as ScoringToggleType);
  };

  return (
    <Container fluid className="league-page scores-page">
      <div className="mt-2">
        <LeagueButton id={id} />
      </div>
      <h1 className="h3 mt-3">Weekly scores</h1>
      <div className="scores-controls">
        <div className="score-display-toggle">
          <span>Display:</span>
          <StatTypeToggleButton
            selected={selectedDisplay}
            onChange={handleToggle}
          />
        </div>
        <EditWeek
          week={week || 1}
          maxWeeks={league?.numWeeks}
          onChange={(e) => setWeek(parseInt(e.target.value))}
        />
        {teams.length > 0 && (
          <div className="score-team-select">
            <span className="d-block mb-1">Team</span>
            <TeamSelectionDropdown
              teams={teams}
              selectedTeam={selectedTeamId}
              updateTeam={updateSelectedTeam}
            />
          </div>
        )}
      </div>
      {standings.isError && <Alert variant="danger">Could not load the teams.</Alert>}
      {scores.isLoading && <p role="status">Loading player scores…</p>}
      {scores.isError && <Alert variant="warning">Player scores are unavailable.</Alert>}
      {league && selectedTeam && (
        <TeamScoringBreakdown
          leagueScoringCategories={league.scoringSettings}
          team={selectedTeam}
          allTeams={teams}
          week={week || 1}
          playerData={playerData}
          dataDisplay={selectedDisplay}
        />
      )}
      <div className="mb-3">
        <Button
          variant="success"
          disabled={!league || scoresLoading}
          onClick={() => runScores()}
        >
          Calculate Scores
        </Button>
      </div>
      {scoringError && <Alert variant="danger">{scoringError.message}</Alert>}
      {!!scoringResult?.errors.length && (
        <Alert variant="warning">
          <p>Scores saved with the following warnings:</p>
          <ul>
            {scoringResult.errors.map((warning, index) => (
              <li key={index}>
                {warning.team.name}: {warning.desc}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {dataLoading ? <div className="spinning-loader" /> : ""}
    </Container>
  );
};

export default RunScores;
