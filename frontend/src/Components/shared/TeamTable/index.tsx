import { DefenseStatsMetadata } from "../../../hooks/query/useNflDefenseStats";
import React, { useMemo } from "react";
import { Badge, Table } from "react-bootstrap";
import {
  AbbreviationToFullTeam,
  FinalizedLineup,
  FinalizedPlayer,
  LineupSettings,
  playerTeamIsNflAbbreviation,
  Position,
  TeamFantasyPositionPerformance,
  Week,
  lineupSorter,
  NFLSchedule,
  TeamSchedule,
  TeamWeekInfo,
  SinglePosition,
  StoredPlayerInformation,
  withPlayerScoreAliases,
} from "@ff-mern/ff-types";
import { InlineTeamTile } from "../InlineTeamTile";
import { usePlayerScores } from "../../../hooks/query/usePlayerScores";
import { PlayerActionButton } from "../PlayerActionButton";
import { MatchupOverlay } from "../MatchupOverlay";
import { getStatBreakdown } from "../../../utils/statBreakdown";

type TableType = "starters" | "bench" | "backup";

type TeamTableProps = {
  players: FinalizedLineup;
  positionsInTable: LineupSettings;
  substitutions?: TeamWeekInfo["substitutions"];
  nflSchedule?: NFLSchedule;
  nflDefenseStats?: TeamFantasyPositionPerformance;
  nflDefenseMetadata?: DefenseStatsMetadata;
  name: TableType;
  week: Week;
  isOwner: boolean;
  isAdmin?: boolean;
  handlePlayerChange: (
    player: FinalizedPlayer,
    name: TableType,
    opp: FinalizedPlayer,
    teamId?: string
  ) => void;
  handleBenchPlayer: (player: FinalizedPlayer, teamId?: string) => void;
  teamId?: string;
  showScores?: boolean;
  leagueId?: string;
};

const findOppositePlayers = (
  player: FinalizedPlayer,
  isStarter: boolean,
  allPlayers: FinalizedLineup
) => {
  if (isStarter) {
    return allPlayers["bench"].filter(
      (benchPlayer) => player.lineup.indexOf(benchPlayer.position) >= 0
    );
  }
  return Object.keys(allPlayers)
    .filter((pos) => pos.indexOf(player.position) >= 0)
    .reduce((acc: FinalizedPlayer[], position: string) => {
      acc = acc.concat(allPlayers[position as Position]);
      return acc;
    }, []);
};

const hasPlayerAlreadyPlayed = (gameTime: string | undefined): boolean => {
  if (!gameTime) return false;
  const now = new Date();
  const gameDate = new Date(gameTime);
  return now > gameDate;
};

export const TeamTable = ({
  players,
  positionsInTable,
  substitutions,
  nflSchedule,
  nflDefenseStats,
  nflDefenseMetadata,
  name,
  week,
  isOwner,
  isAdmin = false,
  handlePlayerChange,
  handleBenchPlayer,
  teamId,
  showScores = false,
  leagueId,
}: TeamTableProps) => {
  const iterablePositions = Object.keys(positionsInTable)
    .reduce((acc: Position[], pos: string) => {
      acc = acc.concat([...Array<Position>(1).fill(pos as Position)]);
      return acc;
    }, [])
    .sort(lineupSorter);
  const { data: playerScores, isError: scoresFailed } = usePlayerScores(
    leagueId || "",
    parseInt(week),
    showScores
  );
  const scoresByPlayer = useMemo(
    () =>
      showScores && playerScores
        ? withPlayerScoreAliases(playerScores.players, Object.values(players).flat())
        : undefined,
    [showScores, playerScores, players]
  );
  return (
    <div className="team-table-wrapper">
      {showScores && scoresFailed && name === "starters" && (
        <p role="alert">Player scores are unavailable.</p>
      )}
      <Table
        striped
        bordered
        hover
        className="roster-table left-scrollable-table"
        role="table"
        aria-label={`${name} roster`}
      >
        <thead role="rowgroup">
          <tr role="row">
            {isOwner ? (
              <th scope="col" role="columnheader">
                Move
              </th>
            ) : null}
            <th scope="col" role="columnheader" className="text-center">
              Position
            </th>
            <th scope="col" role="columnheader" className="text-center">
              Player
            </th>
            <th scope="col" role="columnheader" className="text-center">
              Matchup
            </th>
            {showScores && (
              <th scope="col" role="columnheader" className="text-center">
                Points
              </th>
            )}
            {showScores && (
              <th scope="col" role="columnheader" className="text-center">
                Stats
              </th>
            )}
            {isOwner && name === "starters" ? (
              <th scope="col" role="columnheader">
                Backup
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {iterablePositions.reduce((acc: JSX.Element[], pos: Position) => {
            if (positionsInTable[pos] === 0) {
              return acc;
            }
            const newRows = players[pos] ?? [];
            acc = acc.concat(
              newRows.map((player, i) => {
                let opponentTeam: TeamSchedule | undefined = undefined;
                if (
                  nflSchedule &&
                  player.team !== "None" &&
                  AbbreviationToFullTeam[player.team] in nflSchedule
                ) {
                  opponentTeam =
                    nflSchedule[AbbreviationToFullTeam[player.team]];
                }
                const substitution = substitutions?.find(
                  ({ slot, backup }) => slot === pos && backup === player.fullName
                );
                const playerPlayed =
                  !isAdmin && hasPlayerAlreadyPlayed(opponentTeam?.[week]?.gameTime);
                return (
                  <tr
                    role="row"
                    key={
                      player.position +
                      player.lineup +
                      player.fullName +
                      i.toString()
                    }
                    className={
                      substitution ? "roster-substitution" : playerPlayed ? "player-played" : undefined
                    }
                  >
                    {isOwner ? (
                      <td
                        role="cell"
                        className="centered-td align-middle roster-move"
                      >
                        <PlayerActionButton
                          player={player}
                          oppositePlayers={findOppositePlayers(
                            player,
                            name === "starters",
                            players
                          )}
                          disabled={playerPlayed}
                          handlePlayerChange={handlePlayerChange}
                          handleBenchPlayer={handleBenchPlayer}
                          teamId={teamId}
                          actionType="move"
                          tableType={name}
                        />
                      </td>
                    ) : null}
                    <td
                      role="cell"
                      className="centered-td align-middle roster-position"
                      data-label="Position"
                    >
                      <span>
                        {name === "starters" ? player.lineup : player.position}
                      </span>
                    </td>
                    <td
                      role="cell"
                      className="centered-td align-middle roster-player"
                    >
                      <div className="d-flex align-items-center">
                        <InlineTeamTile team={player.team} showName={false} />
                        <span className="flex-nowrap ml-2">
                          {player.fullName}
                        </span>
                      </div>
                      {substitution && (
                        <div className="d-flex flex-wrap align-items-center mt-1 text-left">
                          <Badge variant="info" className="mr-2">
                            Subbed in
                          </Badge>
                          <small>Replaced {substitution.starter}</small>
                        </div>
                      )}
                    </td>
                    <td
                      role="cell"
                      className="centered-td align-middle roster-matchup"
                      data-label="Matchup"
                    >
                      <div>
                        {nflDefenseStats &&
                        opponentTeam &&
                        playerTeamIsNflAbbreviation(player.team) ? (
                          <MatchupOverlay
                            player={player}
                            opponentTeam={opponentTeam}
                            week={week}
                            nflDefenseStats={nflDefenseStats}
                            metadata={nflDefenseMetadata}
                          />
                        ) : (
                          "n/a"
                        )}
                      </div>
                    </td>
                    {showScores && (
                      <td
                        role="cell"
                        className="centered-td align-middle roster-points"
                        data-label="Points"
                      >
                        {scoresByPlayer ? scoresByPlayer[
                          player.sanitizedName
                        ]?.scoring?.totalPoints?.toFixed(1) || "0.00" : "—"}
                      </td>
                    )}
                    {showScores && (
                      <td
                        role="cell"
                        className="centered-td align-middle roster-stats"
                        data-label="Stats"
                      >
                        {scoresByPlayer ? getStatBreakdown(
                          player.position as SinglePosition,
                          scoresByPlayer?.[
                            player.sanitizedName
                          ] as StoredPlayerInformation
                        ) : "—"}
                      </td>
                    )}
                    {isOwner && name === "starters" ? (
                      <td
                        role="cell"
                        className="roster-backup"
                        data-label="Backup"
                      >
                        <PlayerActionButton
                          player={player}
                          oppositePlayers={findOppositePlayers(
                            player,
                            true,
                            players
                          )}
                          disabled={playerPlayed || !player.fullName}
                          handlePlayerChange={handlePlayerChange}
                          teamId={teamId}
                          actionType="backup"
                          tableType={name}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })
            );
            return acc;
          }, [])}
        </tbody>
      </Table>
    </div>
  );
};
