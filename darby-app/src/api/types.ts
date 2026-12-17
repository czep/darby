// Types mirroring the Darby R API (see R/api.R).

export type Namespace = "lib" | "derived" | "env";

export type Kind =
  | "continuous"
  | "discrete"
  | "id"
  | "categorical"
  | "text"
  | "logical"
  | "date"
  | "datetime"
  | "labelled"
  | "other";

export interface DatasetEntry {
  id: string;
  name: string;
  ns: Namespace;
  source: {
    type: "env" | "file" | "url" | "derived";
    name?: string;
    path?: string;
    url?: string;
    parent?: string;
    code?: string;
    recipe?: Record<string, unknown>;
  };
  nrow: number;
  ncol: number;
  bytes: number;
  size: string;
  version: string | number;
  description: string;
  created: string | null;
  opened: string | null;
  format: string;
  parent?: string | null;
  label?: string | null;
}

export interface ValueLabel {
  value: number | string;
  label: string;
}

export interface ColumnMeta {
  name: string;
  type: string;
  kind: Kind;
  label: string | null;
  labels: ValueLabel[] | null;
  levels: string[] | null;
  numeric: boolean;
}

export interface Flag {
  code: string;
  severity: "info" | "warn";
  message: string;
  value?: number | string | null;
}

export type TransformOp = "set_na" | "as_numeric" | "as_date" | "as_datetime" | "trim" | "as_factor" | "drop";

export interface HistBin {
  x0: number;
  x1: number;
  n: number;
}

export type PlotSpec =
  | ({ type: "hist"; bins: HistBin[]; clumps: { x: number; n: number }[]; integer?: boolean; x_label?: string } & PlotCommon)
  | ({
      type: "bars";
      bars: { label: string; n: number }[];
      other_n: number;
      other_k: number;
      ordered: boolean;
      n_distinct: number;
    } & PlotCommon)
  | ({ type: "time"; unit: string; bins: { t: string; n: number }[]; min: string; max: string } & PlotCommon)
  | ({ type: "empty" } & PlotCommon);

export interface PlotCommon {
  n: number;
  n_missing: number;
  ecdf?: { x: number; p: number }[];
  box?: BoxStats;
  trim?: HistSpec & { below: number; above: number; lo: number; hi: number };
}

export type HistSpec = Extract<PlotSpec, { type: "hist" }>;

export interface BoxStats {
  min: number;
  lo: number;
  q1: number;
  median: number;
  q3: number;
  hi: number;
  max: number;
  mean: number;
  n_out: number;
}

export type VarStats = Record<string, number | string | boolean | null>;

export interface VarProfile {
  name: string;
  type: string;
  kind: Kind;
  label: string | null;
  labels: ValueLabel[] | null;
  n: number;
  n_missing: number;
  pct_missing: number;
  n_distinct: number;
  unique_ratio: number;
  stats: VarStats | null;
  top: { value: string; n: number; pct: number }[];
  flags: Flag[];
  plot: PlotSpec;
}

export interface VarDetail extends Omit<VarProfile, "top"> {
  freq: { value: string; n: number; pct: number; cum_pct: number }[];
  freq_truncated: boolean;
  code: { summary: string; plot: string | null };
}

export interface DatasetFacts {
  nrow: number;
  ncol: number;
  dup_rows: number;
  keys: string[][];
  sorted_by: { col: string; desc: boolean }[];
  missing_cells: number;
  pct_missing_cells: number;
  complete_rows: number;
  vars_with_missing: number;
  granularity: string;
  kinds: Record<string, number>;
}

export interface DatasetProfile {
  dataset: DatasetEntry;
  facts: DatasetFacts;
  vars: VarProfile[];
}


//
// recipes / rows
//

export type FilterOp =
  | "eq"
  | "ne"
  | "lt"
  | "le"
  | "gt"
  | "ge"
  | "between"
  | "in"
  | "not_in"
  | "is_na"
  | "not_na"
  | "contains"
  | "not_contains"
  | "starts_with"
  | "ends_with"
  | "regex";

export interface Filter {
  col: string;
  op: FilterOp;
  value?: string | number | boolean | (string | number)[] | null;
  value2?: string | number | null;
}

export type Sample =
  | { type: "rows"; n: number; seed: number }
  | { type: "groups"; col: string; k: number; seed: number };

export interface Recipe {
  filters: Filter[];
  search: string;
  sample: Sample | null;
  sort: { col: string; desc: boolean }[];
  columns: string[] | null;
}

export type Cell = string | number | boolean | null;

export interface RowsPage {
  total: number;
  nrow: number;
  offset: number;
  limit: number;
  columns: ColumnMeta[];
  rows: number[];
  data: Record<string, Cell[]>;
  code: string;
}


//
// analysis
//

export interface AnalysisResult {
  dataset: DatasetEntry;
  code: string;
  columns: ColumnMeta[];
  nrow: number;
  truncated: boolean;
  data: Record<string, Cell[]>;
  row?: string[];
  col?: string[];
  by?: string[];
  x?: string[];
  y?: string[];
  cols?: string[];
  summary?: {
    rows: number;
    distinct_keys: number;
    duplicated_keys: number;
    rows_in_duplicates: number;
    unique: boolean;
  };
}


//
// minimap
//

export interface MinimapSegment {
  label: string;
  n: number;
  t: "v" | "b" | "c" | "o" | "na";
  q?: number;
}

export interface MinimapVar {
  name: string;
  kind: Kind;
  n_distinct: number;
  mode: "values" | "binned" | "top";
  segments: MinimapSegment[];
}

export interface Minimap {
  n: number;
  vars: MinimapVar[];
}


//
// import / fs
//

export interface FsEntry {
  name: string;
  path: string;
  dir: boolean;
  size: string | null;
  mtime: string;
  importable: boolean;
}

export interface FsListing {
  dir: string;
  parent: string;
  home: string;
  wd: string;
  entries: FsEntry[];
}

export interface ImportOptions {
  delim?: string;
  skip?: number;
  header?: boolean;
  na?: string[];
  sheet?: string;
  encoding?: string;
  col_types?: Record<string, string>;
  user_na?: boolean;
}

export interface ImportSpec {
  source: string;
  format?: string;
  name?: string;
  description?: string;
  options: ImportOptions;
  refresh?: boolean;
}

export interface ImportPreview {
  path: string;
  url: string | null;
  format: string;
  size: string;
  sheets: string[] | null;
  delim: string | null;
  name: string;
  columns: ColumnMeta[];
  data: Record<string, Cell[]>;
  nrow_preview: number;
  problems: Record<string, Cell>[] | null;
  warnings: string[];
  code: string;
}


//
// session / log
//

export interface Session {
  r_version: string;
  darby_version: string;
  mem_mb: number;
  home: string;
  wd: string;
  pid: number;
}

export interface LogEntry {
  seq: number;
  time: string;
  dataset: string;
  action: string;
  code: string;
}

export interface CodeLog {
  entries: LogEntry[];
  script: string;
  path: string;
}
