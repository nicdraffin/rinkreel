// Rule-based feedback drafts from skill-test numbers. Stored with
// author_type 'system' and always reviewed by a coach before a family sees them.
//
// This is the seam for the first real AI step: swap this function for a
// language-model call that takes the same input and returns the same shape,
// and store those drafts with author_type 'ai'. Nothing else needs to change.

export type DraftInput = {
  firstName: string;
  results: {
    drillName: string; unit: string; lowerIsBetter: boolean;
    latest: number; previous: number | null; percentile: number | null;
  }[];
};

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

export function draftFromResults({ firstName, results }: DraftInput): string[] {
  if (results.length === 0) return [];
  const points: string[] = [];

  const changes = results
    .filter((r) => r.previous != null && r.previous !== r.latest)
    .map((r) => {
      const diff = r.latest - r.previous!;
      const improved = r.lowerIsBetter ? diff < 0 : diff > 0;
      // Relative change, so seconds and hits out of 10 can be compared.
      return { r, improved, size: Math.abs(diff) / Math.max(Math.abs(r.previous!), 1), diff: Math.abs(diff) };
    });

  const best = changes.filter((c) => c.improved).sort((a, b) => b.size - a.size)[0];
  if (best) {
    const { r, diff } = best;
    points.push(
      r.unit.startsWith("/")
        ? `${r.drillName}: ${num(r.latest)}${r.unit}, up from ${num(r.previous!)}${r.unit}. The work is paying off.`
        : `${r.drillName}: ${num(r.latest)} ${r.unit}, ${num(diff)} ${r.unit} better than last time. The work is paying off.`,
    );
  }

  const worse = changes.filter((c) => !c.improved).sort((a, b) => b.size - a.size)[0];
  if (worse) {
    const { r } = worse;
    points.push(
      `${r.drillName} slipped from ${num(r.previous!)} to ${num(r.latest)}${r.unit.startsWith("/") ? r.unit : ` ${r.unit}`}. Worth a few extra reps at practice.`,
    );
  }

  const ranked = results.filter((r) => r.percentile != null).sort((a, b) => a.percentile! - b.percentile!);
  const focus = ranked[0];
  if (focus && focus !== worse?.r && ranked.length > 1) {
    points.push(`Biggest room to grow compared with the age group: ${focus.drillName.toLowerCase()}. Make it the focus before the next test.`);
  }
  const strength = ranked[ranked.length - 1];
  if (strength && strength !== best?.r && strength !== focus && strength.percentile! >= 60) {
    points.push(`${strength.drillName} is a strength for ${firstName} within the age group.`);
  }

  if (points.length === 0) points.push(`First results are in for ${firstName}. These are the baseline to beat next time.`);
  return points.slice(0, 3);
}
