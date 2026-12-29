import { performance } from "node:perf_hooks";
import type { RequestHandler, Response } from "express";

type RequestPhase =
  | "firestore"
  | "nflverse"
  | "firestore-teams"
  | "firestore-league"
  | "firestore-player-scores";

export async function timeRequestPhase<T>(
  res: Response,
  phase: RequestPhase,
  operation: () => Promise<T>
): Promise<T> {
  const startedAt = performance.now();
  try {
    return await operation();
  } finally {
    const timings: Partial<Record<RequestPhase, number>> = (res.locals.requestPhases ??= {});
    timings[phase] = Number(((timings[phase] ?? 0) + performance.now() - startedAt).toFixed(1));
    if (!res.headersSent) {
      res.set("Server-Timing", Object.entries(timings)
        .map(([name, duration]) => `${name};dur=${duration}`)
        .join(", "));
    }
  }
}

export const logRequestTiming: RequestHandler = (req, res, next) => {
  const isHealthCheck = req.path === "/";
  if (!isHealthCheck && !/^\/api\/v1(?:\/|$)/i.test(req.path)) {
    return next();
  }

  const startedAt = performance.now();
  const fallbackRoute = isHealthCheck ? "/" : "/api/v1/*";

  const log = (outcome: "finished" | "aborted") => {
    const routePath: unknown = req.route?.path;
    // Use the route definition so IDs and query strings never appear in logs.
    const route =
      typeof routePath === "string" && routePath !== "*"
        ? (`${res.locals.routeMount ?? ""}${routePath}`).replace(/\/$/, "") || "/"
        : fallbackRoute;
    const renderRequestId = req.get("Rndr-Id");
    const record = {
      event: "http_request",
      method: req.method,
      route,
      status: res.headersSent ? res.statusCode : null,
      outcome,
      durationMs: Number((performance.now() - startedAt).toFixed(1)),
      firestoreMs: res.locals.requestPhases?.firestore,
      nflverseMs: res.locals.requestPhases?.nflverse,
      firestoreTeamsMs: res.locals.requestPhases?.["firestore-teams"],
      firestoreTeamsQueryMs: res.locals.teamsRead?.queryMs,
      firestoreTeamsDecodeMs: res.locals.teamsRead?.decodeMs,
      firestoreTeamsDocuments: res.locals.teamsRead?.documents,
      teamsResponseBytes: res.locals.teamsResponseBytes,
      standingsFullReads: res.locals.standingsFullReads,
      firestoreLeagueMs: res.locals.requestPhases?.["firestore-league"],
      firestorePlayerScoresMs: res.locals.requestPhases?.["firestore-player-scores"],
      renderRequestId: renderRequestId && /^[A-Za-z0-9_-]{1,80}$/.test(renderRequestId)
        ? renderRequestId
        : undefined,
    };
    console.log(JSON.stringify(record));
  };

  const onFinish = () => {
    res.off("close", onClose);
    log("finished");
  };
  const onClose = () => {
    res.off("finish", onFinish);
    log("aborted");
  };
  res.once("finish", onFinish);
  res.once("close", onClose);
  next();
};
