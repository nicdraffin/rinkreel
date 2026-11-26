import { fmtDate } from "@/lib/format";

/**
 * Small line chart of one drill over time. "Up" always means better: for timed
 * drills the axis is flipped, so a faster time plots higher.
 */
export function DrillChart({
  points, lowerIsBetter, unit,
}: { points: { date: string; value: number }[]; lowerIsBetter: boolean; unit: string }) {
  if (points.length < 2) return <p className="sub">One result so far. The chart appears after the next test.</p>;
  const W = 320, H = 130, L = 14, R = 14, T = 22, B = 26;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const x = (i: number) => L + (i * (W - L - R)) / (points.length - 1);
  const y = (v: number) => {
    const better = lowerIsBetter ? (hi - v) / span : (v - lo) / span;
    return H - B - better * (H - T - B);
  };
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  const summary = points.map((p) => `${fmtDate(p.date)}: ${fmt(p.value)}${unit}`).join(", ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Results over time. ${summary}`}>
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#dbe3ec" />
      <polyline fill="none" stroke="#1d6fe0" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"
        points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r={i === points.length - 1 ? 4.5 : 3} fill="#1d6fe0" />
          <text x={x(i)} y={y(p.value) - 8} fontSize="10" fontWeight="700" fill="#0b1f3a"
            textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>{fmt(p.value)}</text>
          {(i === 0 || i === points.length - 1) && (
            <text x={x(i)} y={H - 8} fontSize="10" fill="#64748b" textAnchor={i === 0 ? "start" : "end"}>{fmtDate(p.date)}</text>
          )}
        </g>
      ))}
    </svg>
  );
}

/** Bar showing where a player sits in the anonymous age group. */
export function PercentileBar({ percentile }: { percentile: number }) {
  return (
    <div className="relative h-2.5 rounded-full bg-slate-200" role="img" aria-label={`Better than ${percentile}% of the age group`}>
      <div className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${Math.max(percentile, 3)}%` }} />
    </div>
  );
}
