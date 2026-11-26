import { AppError } from "@/lib/action";
import { requireSessionStaff } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { loadSession } from "@/lib/session-data";

export async function GET(_req: Request, ctx: { params: Promise<{ sid: string }> }) {
  const { sid } = await ctx.params;
  let userId: string;
  try {
    userId = (await requireSessionStaff(sid)).user.id;
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found", { status: 404 });
    throw e;
  }
  const { session, drills, entries } = await loadSession(sid, userId);
  const isEval = session.kind === "evaluation";
  const header = [
    ...(isEval ? ["rank", "bib"] : []),
    "first_name", "last_name", "birth_year",
    ...drills.map((d) => `${d.key} (${d.unit})`),
    ...(isEval ? ["evaluator_avg", "combined"] : []),
  ];
  const rows = entries.map((e) => [
    ...(isEval ? [e.rank, e.bib] : []),
    e.player.first_name, e.player.last_name, e.player.birth_year,
    ...drills.map((d) => e.results[d.id]),
    ...(isEval ? [e.evaluatorAvg?.toFixed(2), e.combined] : []),
  ]);
  const filename = `${session.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${session.held_on}.csv`;
  return new Response(toCsv([header, ...rows]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
