import { Table } from "react-bootstrap";
import React from "react";
import type { Standing } from "../../../../hooks/query/useStandings";
import styles from "./TableStyle.module.css";

const backgroundIters = [
  "first-background",
  "second-background",
  "third-background",
];

type ScorePlacementTableProps = {
  teams: Standing[];
  week: number;
};

const ScorePlacementTable = ({ teams, week }: ScorePlacementTableProps) => {
  const points = (team: Standing) => team.points[week] ?? 0;
  const teamSorter = (a: Standing, b: Standing) => points(b) - points(a);
  return (
    <Table striped bordered className="weekly-standings-table">
      <thead>
        <tr>
          <th scope="col">Place</th>
          <th scope="col">Team Name</th>
          <th scope="col">Points</th>
        </tr>
      </thead>
      <tbody>
        {[...teams].sort(teamSorter).map((team, i) => (
          <tr key={i} id={i <= 2 ? styles[backgroundIters[i]] : ""}>
            <td>{i + 1}</td>
            <td>{team.name}</td>
            <td>
              {points(team).toFixed(2)}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
};

export default ScorePlacementTable;
