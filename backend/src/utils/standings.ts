import type { Team } from "@ff-mern/ff-types";

// Keep only the small, public standings rows. Firestore's document version
// validates every hit, including changes made by other processes.
const summarize = (team: Team) => ({
  id: team.id,
  name: team.name,
  owner: team.owner,
  ownerName: team.ownerName,
  logo: team.logo,
  points: (team.weekInfo ?? []).map(
    (info) => (info.weekScore ?? 0) + (info.addedPoints ?? 0)
  ),
});

type Row = ReturnType<typeof summarize>;
const rows = new Map<string, { version: FirebaseFirestore.Timestamp; row: Row }>();

export function rememberStanding(doc: FirebaseFirestore.DocumentSnapshot, team: Team) {
  const row = summarize(team);
  if (!doc.updateTime) return row;
  rows.delete(doc.id);
  rows.set(doc.id, { version: doc.updateTime, row });
  if (rows.size > 500) rows.delete(rows.keys().next().value);
  return row;
}

export async function readStandings(db: FirebaseFirestore.Firestore, leagueId: string) {
  const query = db.collection("teams").where("league", "==", leagueId);
  const versions = await query.select().get();
  const result = new Map<string, Row>();
  const missing = versions.docs.filter((doc) => {
    const cached = rows.get(doc.id);
    if (!cached || !cached.version.isEqual(doc.updateTime)) return true;
    result.set(doc.id, cached.row);
    return false;
  });
  if (missing.length) {
    // Read changed rows at the same instant as the version check. A scoring
    // transaction can otherwise leave us with a mix of old and new results.
    const fresh = await db.runTransaction(
      (transaction) => transaction.getAll(...missing.map((doc) => doc.ref)),
      { readOnly: true, readTime: versions.readTime }
    );
    for (const doc of fresh) {
      const team = doc.data() as Team | undefined;
      if (team?.league === leagueId) {
        result.set(doc.id, rememberStanding(doc, team));
      }
    }
  }
  return {
    teams: versions.docs.flatMap((doc) => result.get(doc.id) ?? []),
    reads: missing.length,
  };
}
