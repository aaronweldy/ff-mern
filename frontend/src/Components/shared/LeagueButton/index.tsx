import React from "react";
import { Col, Row } from "react-bootstrap";
import { Link } from "react-router-dom";
import { FaArrowLeft } from "react-icons/fa";
import "../../../CSS/LeaguePages.css";

type LeagueButtonProps = {
  id: string;
};

export default function LeagueButton({ id }: LeagueButtonProps) {
  return (
    <Row>
      <Col>
        <Link
          to={`/league/${id}/`}
          className="btn btn-outline-dark"
          aria-label="Back to league"
        >
          <FaArrowLeft />
        </Link>
      </Col>
    </Row>
  );
}
