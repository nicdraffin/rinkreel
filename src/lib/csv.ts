/** Minimal CSV parser: handles quoted fields, escaped quotes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export type RosterRow = {
  first_name: string; last_name: string; birth_year: number;
  position: string | null; shoots: string | null;
  jersey_number: number | null; guardian_email: string | null;
};

const POSITIONS = ["C", "LW", "RW", "D", "G"];

/**
 * Parses a roster CSV. Required columns: first_name, last_name, birth_year.
 * Optional: position, shoots, jersey, guardian_email. Rows with problems are
 * reported by line number and skipped, so one typo doesn't block the import.
 */
export function parseRoster(text: string): { rows: RosterRow[]; errors: string[] } {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], errors: ["The file is empty."] };
  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const col = (name: string) => header.indexOf(name);
  const missing = ["first_name", "last_name", "birth_year"].filter((n) => col(n) === -1);
  if (missing.length) return { rows: [], errors: [`Missing column(s): ${missing.join(", ")}.`] };

  const rows: RosterRow[] = [];
  const errors: string[] = [];
  table.slice(1).forEach((line, i) => {
    const get = (name: string) => (col(name) === -1 ? "" : (line[col(name)] ?? "").trim());
    const lineNo = i + 2;
    const first = get("first_name"), last = get("last_name");
    const year = Number(get("birth_year"));
    if (!first || !last) return errors.push(`Line ${lineNo}: name is missing.`);
    if (!Number.isInteger(year) || year < 1990 || year > 2100)
      return errors.push(`Line ${lineNo}: birth_year "${get("birth_year")}" isn't a valid year.`);
    const position = get("position").toUpperCase() || null;
    if (position && !POSITIONS.includes(position))
      return errors.push(`Line ${lineNo}: position must be one of ${POSITIONS.join(", ")}.`);
    const shoots = get("shoots").toUpperCase().slice(0, 1) || null;
    if (shoots && shoots !== "L" && shoots !== "R")
      return errors.push(`Line ${lineNo}: shoots must be L or R.`);
    const jersey = get("jersey") || get("jersey_number");
    if (jersey && !/^\d{1,2}$/.test(jersey)) return errors.push(`Line ${lineNo}: jersey must be a number.`);
    const email = get("guardian_email").toLowerCase() || null;
    if (email && !/^\S+@\S+\.\S+$/.test(email))
      return errors.push(`Line ${lineNo}: guardian_email "${email}" isn't a valid email.`);
    rows.push({
      first_name: first, last_name: last, birth_year: year, position, shoots,
      jersey_number: jersey ? Number(jersey) : null, guardian_email: email,
    });
  });
  return { rows, errors };
}
