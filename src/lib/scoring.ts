// Evaluation ranking. Pure functions, so they're easy to test and to audit
// when a parent asks how a ranking was worked out.

export type DrillMeta = { id: string; lower_is_better: boolean };

export type EvalInput = {
  playerId: string;
  /** drill id -> result */
  results: Record<string, number>;
  /** Evaluator scores, each 1 to 5. */
  evaluatorScores: number[];
};

export type EvalRow = EvalInput & {
  drillScore: number | null; // 0..1, best in the group = 1
  evaluatorAvg: number | null; // 1..5
  combined: number | null; // 0..100
  rank: number | null;
};

/**
 * Combined score = drillWeight x drill score + (1 - drillWeight) x evaluator score.
 * Each drill is scaled across the group so the best result is 1 and the worst is 0,
 * then a player's drills are averaged. A player needs at least one drill result
 * and one evaluator score to be ranked; otherwise combined is null.
 */
export function rankEvaluation(inputs: EvalInput[], drills: DrillMeta[], drillWeight: number): EvalRow[] {
  const ranges = new Map<string, { lo: number; hi: number }>();
  for (const d of drills) {
    const values = inputs.map((i) => i.results[d.id]).filter((v): v is number => v != null);
    if (values.length) ranges.set(d.id, { lo: Math.min(...values), hi: Math.max(...values) });
  }

  const rows: EvalRow[] = inputs.map((input) => {
    const scaled: number[] = [];
    for (const d of drills) {
      const value = input.results[d.id];
      const range = ranges.get(d.id);
      if (value == null || !range) continue;
      const n = range.hi === range.lo ? 1 : (value - range.lo) / (range.hi - range.lo);
      scaled.push(d.lower_is_better && range.hi !== range.lo ? 1 - n : n);
    }
    const drillScore = scaled.length ? scaled.reduce((a, b) => a + b, 0) / scaled.length : null;
    const evaluatorAvg = input.evaluatorScores.length
      ? input.evaluatorScores.reduce((a, b) => a + b, 0) / input.evaluatorScores.length
      : null;
    const combined =
      drillScore == null || evaluatorAvg == null
        ? null
        : Math.round((drillWeight * drillScore + (1 - drillWeight) * ((evaluatorAvg - 1) / 4)) * 100);
    return { ...input, drillScore, evaluatorAvg, combined, rank: null };
  });

  // Equal scores share a rank (1, 2, 2, 4).
  const ranked = rows.filter((r) => r.combined != null).sort((a, b) => b.combined! - a.combined!);
  ranked.forEach((row, i) => {
    row.rank = i > 0 && ranked[i - 1].combined === row.combined ? ranked[i - 1].rank : i + 1;
  });
  return rows.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
}
