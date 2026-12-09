import { stdin } from "node:process";
import { createInterface } from "node:readline";

const requestsByEndpoint = new Map();

for await (const line of createInterface({ input: stdin, crlfDelay: Infinity })) {
  // Render CLI text output can prefix each application log with a timestamp.
  const start = line.indexOf('{"event":"http_request"');
  if (start === -1) continue;

  let request;
  try {
    request = JSON.parse(line.slice(start, line.lastIndexOf("}") + 1));
  } catch {
    continue;
  }
  if (request.outcome !== "finished" || !Number.isFinite(request.durationMs)) {
    continue;
  }

  const endpoint = `${request.method} ${request.route}`;
  if (!requestsByEndpoint.has(endpoint)) requestsByEndpoint.set(endpoint, []);
  requestsByEndpoint.get(endpoint).push(request);
}

function percentile(sortedValues, quantile) {
  return sortedValues[Math.ceil(sortedValues.length * quantile) - 1] ?? null;
}

const results = [...requestsByEndpoint].map(([endpoint, requests]) => {
  const durations = requests.map(({ durationMs }) => durationMs).sort((a, b) => a - b);
  const fieldP95 = (key) => percentile(
    requests.map((request) => request[key]).filter(Number.isFinite).sort((a, b) => a - b),
    0.95
  );
  return {
    endpoint,
    requests: durations.length,
    "p50 ms": percentile(durations, 0.5),
    "p95 ms": percentile(durations, 0.95),
    ">= 1500 ms": durations.filter((ms) => ms >= 1500).length,
    "Firestore p95 ms": fieldP95("firestoreMs"),
    "NFLverse p95 ms": fieldP95("nflverseMs"),
    "Teams total p95 ms": fieldP95("firestoreTeamsMs"),
    "Teams query p95 ms": fieldP95("firestoreTeamsQueryMs"),
    "Teams decode p95 ms": fieldP95("firestoreTeamsDecodeMs"),
    "Team docs p95": fieldP95("firestoreTeamsDocuments"),
    "Teams JSON bytes p95": fieldP95("teamsResponseBytes"),
    "League read p95 ms": fieldP95("firestoreLeagueMs"),
    "Player scores read p95 ms": fieldP95("firestorePlayerScoresMs"),
  };
});

if (results.length) {
  console.table(results.sort((a, b) => b["p95 ms"] - a["p95 ms"]));
} else {
  console.error("No completed HTTP request timing logs found.");
  process.exitCode = 1;
}
