export const POSITIONS: Record<string, string> = {
  C: "Centre", LW: "Left wing", RW: "Right wing", D: "Defence", G: "Goalie",
};

export const fullName = (p: { first_name: string; last_name: string }) =>
  `${p.first_name} ${p.last_name}`;

export function fmtDate(value: string | Date) {
  const d = typeof value === "string" && value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

/** "17.4 s" or "6/10". */
export function fmtValue(value: number, unit: string) {
  const n = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return unit.startsWith("/") ? `${n}${unit}` : `${n} ${unit}`;
}

/** Current hockey season, e.g. "2026-27". Seasons roll over in August. */
export function currentSeason(now = new Date()) {
  const start = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}
