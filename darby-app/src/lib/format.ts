import { format } from "d3-format";
import type { Cell, Kind } from "../api/types";

const intFmt = format(",d");
const sigFmt = format(",.4~g");

export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return intFmt(Math.round(n));
}

/**
 * Compact, analyst-friendly number formatting for statistics. Thousands
 * separators only from 10,000 up, so years and codes read naturally.
 */
export function fmtNum(n: number | string | null | undefined): string {
  if (n === null || n === undefined) return "–";
  if (typeof n === "string") return n;
  if (!Number.isFinite(n)) return String(n);
  const a = Math.abs(n);
  if (Number.isInteger(n)) return a >= 1e4 ? intFmt(n) : String(n);
  if (a >= 1e6 || a < 1e-3) return sigFmt(n);
  if (a >= 1e4) return fixed2(n);
  return plainFmt(n);
}

const fixed2 = format(",.2~f");
const plainFmt = format(".4~r");

/** Raw values in the data grid: like R's print, no grouping. */
export function fmtRaw(n: number): string {
  if (!Number.isFinite(n) || Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(7)));
}

export function fmtPct(p: number | null | undefined, digits?: number): string {
  if (p === null || p === undefined || Number.isNaN(p)) return "–";
  if (p === 0) return "0%";
  const pct = p * 100;
  const d = digits ?? (pct < 0.1 ? 2 : pct < 10 ? 1 : 0);
  return `${pct.toFixed(d)}%`;
}

const compact = format(".3~s");
export function fmtCompact(n: number): string {
  if (Math.abs(n) < 1000) return fmtNum(n);
  return compact(n).replace("G", "B");
}

export function fmtCell(v: Cell): string {
  if (v === null) return "NA";
  if (typeof v === "number") return fmtRaw(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return v;
}

export function isNumericKind(kind: Kind): boolean {
  return kind === "continuous" || kind === "discrete" || kind === "id";
}

export const KIND_LABEL: Record<Kind, string> = {
  continuous: "cont",
  discrete: "disc",
  id: "id",
  categorical: "cat",
  text: "text",
  logical: "lgl",
  date: "date",
  datetime: "time",
  labelled: "lbl",
  other: "other",
};

export const KIND_TITLE: Record<Kind, string> = {
  continuous: "Continuous numeric",
  discrete: "Discrete numeric (few distinct values)",
  id: "Identifier (nearly all values unique)",
  categorical: "Categorical",
  text: "Text (many distinct values)",
  logical: "Logical",
  date: "Date",
  datetime: "Date-time",
  labelled: "Labelled (value labels)",
  other: "Other",
};
