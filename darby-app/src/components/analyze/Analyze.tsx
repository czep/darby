import { useEffect, useMemo, useState } from "react";
import { useAnalysis, usePromote } from "../../api/hooks";
import { enc } from "../../api/client";
import type { AnalysisResult, Cell, DatasetEntry, VarProfile } from "../../api/types";
import { fmtCell, fmtInt, fmtPct } from "../../lib/format";
import { useViewCode } from "../../lib/hooks";
import { emptyRecipe, useDispatch, useView, type AnalyzeKind } from "../../state/app-state";
import { Button, ErrorBox, Field, KindBadge, Select, Spinner } from "../ui/ui";

const KINDS: { value: AnalyzeKind; label: string; help: string }[] = [
  { value: "crosstab", label: "Crosstab", help: "Counts for combinations of two variables, with row/column percentages." },
  { value: "summary", label: "Group summary", help: "Statistics of variables within groups." },
  { value: "countcounts", label: "Count of counts", help: "How many x have k rows? With y: how many x have more than one y?" },
  { value: "dupcheck", label: "Duplicates", help: "Do these columns uniquely identify rows? Which keys repeat?" },
];

const handledPrefills = new Set<number>();

const SUMMARY_FNS = ["mean", "sd", "min", "q1", "median", "q3", "max", "sum", "n_miss", "n_distinct"];

export function Analyze({ dataset, vars }: { dataset: DatasetEntry; vars: VarProfile[] }) {
  const id = dataset.id;
  const view = useView(id);
  const mut = useAnalysis(id);
  const [kind, setKind] = useState<AnalyzeKind>(view.analyze?.kind ?? "crosstab");
  const names = vars.map((v) => v.name);
  const groupable = (v: VarProfile) =>
    (v.kind === "categorical" || v.kind === "logical" || v.kind === "discrete" || v.kind === "labelled") &&
    v.n_distinct > 1 &&
    v.n_distinct <= 50;
  const firstCat = vars.find(groupable)?.name ?? names[0];
  const secondCat = vars.find((v) => v.name !== firstCat && groupable(v))?.name ?? "";
  const firstNum = vars.find((v) => v.kind === "continuous")?.name ?? names[0];

  const [a, setA] = useState<string[]>([firstCat]);
  const [b, setB] = useState<string[]>(kind === "crosstab" ? (secondCat ? [secondCat] : []) : [firstNum]);
  const [weight, setWeight] = useState("");
  const [fns, setFns] = useState<string[]>(["mean", "median", "min", "max", "n_miss"]);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const run = (k: AnalyzeKind, aa: string[], bb: string[]) => {
    const body =
      k === "crosstab"
        ? { row: aa, col: bb, weight: weight || null }
        : k === "summary"
          ? { by: aa, vars: bb, fns }
          : k === "countcounts"
            ? { x: aa, y: bb }
            : { cols: aa };
    mut.mutate({ kind: k, body }, { onSuccess: setResult });
  };

  // A prefill from elsewhere (e.g. the variable page) sets the form during
  // render, then an effect runs the analysis once per prefill.
  const prefill = view.analyze;
  const [seen, setSeen] = useState<number | undefined>(undefined);
  if (prefill && prefill.nonce !== seen) {
    setSeen(prefill.nonce);
    setKind(prefill.kind);
    setA(prefill.a ?? []);
    setB(prefill.b ?? []);
  }
  useEffect(() => {
    if (!prefill || handledPrefills.has(prefill.nonce)) return;
    handledPrefills.add(prefill.nonce);
    if (prefill.a?.length) run(prefill.kind, prefill.a, prefill.b ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.nonce]);

  useViewCode(`${dataset.name}: ${kind}`, result?.code);

  const k = KINDS.find((x) => x.value === kind)!;
  const labels: Record<AnalyzeKind, [string, string | null]> = {
    crosstab: ["rows", "columns"],
    summary: ["group by", "summarise"],
    countcounts: ["x", "distinct y (optional)"],
    dupcheck: ["key columns", null],
  };
  const [la, lb] = labels[kind];

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-72 shrink-0 flex-col gap-2 overflow-auto border-r border-stone-200 bg-stone-50 p-2">
        <div className="flex flex-wrap gap-1">
          {KINDS.map((x) => (
            <Button key={x.value} size="xs" active={kind === x.value} onClick={() => setKind(x.value)}>
              {x.label}
            </Button>
          ))}
        </div>
        <p className="text-[11px] text-stone-500">{k.help}</p>
        <VarPicker
          label={la}
          vars={vars}
          value={a}
          onChange={setA}
          max={kind === "crosstab" ? 2 : 6}
        />
        {lb && (
          <VarPicker
            label={lb}
            vars={vars}
            value={b}
            onChange={setB}
            max={kind === "crosstab" ? 1 : kind === "countcounts" ? 3 : 20}
            filter={kind === "summary" ? undefined : undefined}
          />
        )}
        {kind === "crosstab" && (
          <Field label="weight">
            <Select
              value={weight}
              onChange={setWeight}
              options={[{ value: "", label: "(none)" }, ...vars.filter((v) => v.kind === "continuous" || v.kind === "discrete").map((v) => v.name)]}
            />
          </Field>
        )}
        {kind === "summary" && (
          <div className="flex flex-wrap gap-x-2 gap-y-0.5">
            {SUMMARY_FNS.map((f) => (
              <label key={f} className="flex items-center gap-0.5 font-mono text-[11px] text-stone-700">
                <input
                  type="checkbox"
                  checked={fns.includes(f)}
                  onChange={(e) => setFns(e.target.checked ? [...fns, f] : fns.filter((x) => x !== f))}
                />
                {f}
              </label>
            ))}
          </div>
        )}
        <Button variant="primary" disabled={!a.length || (kind === "summary" && !b.length) || mut.isPending} onClick={() => run(kind, a, b)}>
          {mut.isPending ? "Running…" : "Run"}
        </Button>
        <ErrorBox error={mut.error} />
        <p className="text-[11px] text-stone-500">
          Results are saved as derived datasets (sidebar → Derived) so you can revisit, filter, or export them.
        </p>
      </div>
      <div className="min-w-0 flex-1 overflow-auto">
        {mut.isPending && <Spinner label="Computing in R…" />}
        {result && !mut.isPending && <ResultView result={result} />}
        {!result && !mut.isPending && (
          <div className="p-3 text-xs text-stone-500">Choose variables and press Run.</div>
        )}
      </div>
    </div>
  );
}

function VarPicker({
  label,
  vars,
  value,
  onChange,
  max,
}: {
  label: string;
  vars: VarProfile[];
  value: string[];
  onChange: (v: string[]) => void;
  max: number;
  filter?: (v: VarProfile) => boolean;
}) {
  const avail = vars.filter((v) => !value.includes(v.name));
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-medium text-stone-600">{label}</span>
      <div className="flex flex-wrap gap-0.5">
        {value.map((v) => (
          <span key={v} className="inline-flex items-center rounded-sm border border-stone-300 bg-white font-mono text-[11px]">
            <span className="px-1">{v}</span>
            <button className="border-l border-stone-200 px-1 hover:bg-stone-100" onClick={() => onChange(value.filter((x) => x !== v))}>
              ✕
            </button>
          </span>
        ))}
      </div>
      {value.length < max && (
        <select
          className="rounded-sm border border-stone-300 bg-white px-1 py-0.5 font-mono text-xs"
          value=""
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
        >
          <option value="">+ add…</option>
          {avail.map((v) => (
            <option key={v.name} value={v.name}>
              {v.name} ({v.kind}, {fmtInt(v.n_distinct)})
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function ResultView({ result }: { result: AnalysisResult }) {
  const dispatch = useDispatch();
  const promote = usePromote();
  const ds = result.dataset;
  const isPivot = !!result.col?.length && !!result.row?.length && result.row.length === 1;
  return (
    <div className="flex flex-col gap-1 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-sm font-semibold text-stone-900">{ds.name}</span>
        <span className="text-[11px] text-stone-500">
          {fmtInt(result.nrow)} rows × {result.columns.length} cols · {ds.ns}
        </span>
        <Button size="xs" onClick={() => dispatch({ type: "open", id: ds.id, tab: "data", recipe: emptyRecipe() })}>
          Open in data viewer
        </Button>
        <Button size="xs" onClick={() => dispatch({ type: "open", id: ds.id, tab: "overview" })}>
          Profile it
        </Button>
        {ds.ns === "derived" && (
          <Button size="xs" onClick={() => promote.mutate(ds.id)} disabled={promote.isPending || promote.isSuccess}>
            {promote.isSuccess ? "In library" : "Keep in library"}
          </Button>
        )}
        <a
          className="rounded-sm border border-stone-300 bg-white px-1 text-[11px] leading-4 text-stone-700 hover:bg-stone-100"
          href={`/api/datasets/${enc(ds.id)}/export`}
          download={`${ds.name}.csv`}
        >
          Export CSV
        </a>
      </div>
      {result.summary && <DupSummary s={result.summary} />}
      {isPivot ? <Pivot result={result} /> : <ResultTable result={result} />}
    </div>
  );
}

function DupSummary({ s }: { s: NonNullable<AnalysisResult["summary"]> }) {
  return (
    <div className={`rounded-sm border px-2 py-1 text-xs ${s.unique ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
      {s.unique ? (
        <>These columns uniquely identify all {fmtInt(s.rows)} rows.</>
      ) : (
        <>
          Not unique: {fmtInt(s.distinct_keys)} distinct keys for {fmtInt(s.rows)} rows.{" "}
          {fmtInt(s.duplicated_keys)} keys repeat, covering {fmtInt(s.rows_in_duplicates)} rows.
        </>
      )}
    </div>
  );
}

function cellText(v: Cell, col: string): string {
  if (typeof v === "number" && (col.startsWith("pct") || col.endsWith("_pct") || col === "cum_pct")) return fmtPct(v);
  return fmtCell(v);
}

export function ResultTable({ result }: { result: AnalysisResult }) {
  const cols = result.columns;
  const n = Math.min(result.nrow, 1000);
  return (
    <div className="overflow-auto">
      <table className="border-collapse font-mono text-xs">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.name} className="sticky top-0 border-b border-stone-300 bg-stone-100 px-1.5 py-0.5 text-left font-semibold whitespace-nowrap text-stone-800">
                {c.name} <KindBadge kind={c.kind} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: n }, (_, i) => (
            <tr key={i} className="border-b border-stone-100 hover:bg-sky-50">
              {cols.map((c) => {
                const v = result.data[c.name]?.[i] ?? null;
                return (
                  <td key={c.name} className={`px-1.5 whitespace-nowrap ${c.numeric ? "text-right tabular-nums" : ""} ${v === null ? "text-stone-300 italic" : ""}`}>
                    {cellText(v, c.name)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {result.nrow > n && <div className="p-1 text-[11px] text-stone-500">Showing {n} of {fmtInt(result.nrow)} rows. Open in the data viewer to see all.</div>}
    </div>
  );
}

type PivotMode = "n" | "pct_row" | "pct_col" | "pct";

function Pivot({ result }: { result: AnalysisResult }) {
  const [mode, setMode] = useState<PivotMode>("n");
  const rowVar = result.row![0];
  const colVar = result.col![0];
  const { rows, cols, cell, rowTot, colTot, total } = useMemo(() => {
    const d = result.data;
    const len = d.n.length;
    const key = (v: Cell) => (v === null ? "NA" : String(fmtCell(v)));
    const rowsSet: string[] = [];
    const colsSet: string[] = [];
    const m = new Map<string, number>();
    const rowTot = new Map<string, number>();
    const colTot = new Map<string, number>();
    let total = 0;
    for (let i = 0; i < len; i++) {
      const r = key(d[rowVar][i]);
      const c = key(d[colVar][i]);
      const n = Number(d.n[i]);
      if (!rowTot.has(r)) rowsSet.push(r);
      if (!colTot.has(c)) colsSet.push(c);
      m.set(`${r}\u0000${c}`, n);
      rowTot.set(r, (rowTot.get(r) ?? 0) + n);
      colTot.set(c, (colTot.get(c) ?? 0) + n);
      total += n;
    }
    return { rows: rowsSet, cols: colsSet, cell: (r: string, c: string) => m.get(`${r}\u0000${c}`) ?? 0, rowTot, colTot, total };
  }, [result, rowVar, colVar]);

  const val = (r: string, c: string) => {
    const n = cell(r, c);
    switch (mode) {
      case "n":
        return n;
      case "pct_row":
        return n / (rowTot.get(r) || 1);
      case "pct_col":
        return n / (colTot.get(c) || 1);
      case "pct":
        return n / (total || 1);
    }
  };
  const maxV = Math.max(...rows.flatMap((r) => cols.map((c) => val(r, c))), 1e-9);
  const fmt = (v: number) => (mode === "n" ? fmtInt(v) : fmtPct(v));

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        {(
          [
            ["n", "counts"],
            ["pct_row", "row %"],
            ["pct_col", "column %"],
            ["pct", "total %"],
          ] as [PivotMode, string][]
        ).map(([m, l]) => (
          <Button key={m} size="xs" active={mode === m} onClick={() => setMode(m)}>
            {l}
          </Button>
        ))}
        <span className="text-[11px] text-stone-500">
          {rowVar} (rows) × {colVar} (columns) · shading ∝ value
        </span>
      </div>
      <div className="overflow-auto">
        <table className="border-collapse font-mono text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 border-b border-stone-300 bg-stone-100 px-1.5 text-left text-[11px] font-normal text-stone-500">
                {rowVar} \ {colVar}
              </th>
              {cols.map((c) => (
                <th key={c} className="border-b border-stone-300 bg-stone-100 px-1.5 text-right font-semibold whitespace-nowrap text-stone-800">
                  {c}
                </th>
              ))}
              <th className="border-b border-l border-stone-300 bg-stone-100 px-1.5 text-right font-semibold text-stone-600">total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r} className="border-b border-stone-100">
                <td className="sticky left-0 bg-white px-1.5 font-semibold whitespace-nowrap text-stone-800">{r}</td>
                {cols.map((c) => {
                  const v = val(r, c);
                  return (
                    <td
                      key={c}
                      className="px-1.5 text-right tabular-nums"
                      style={{ background: `rgba(91,127,166,${(0.55 * v) / maxV})` }}
                    >
                      {cell(r, c) === 0 ? <span className="text-stone-300">·</span> : fmt(v)}
                    </td>
                  );
                })}
                <td className="border-l border-stone-200 px-1.5 text-right text-stone-600 tabular-nums">
                  {mode === "pct_row" ? "100%" : mode === "n" ? fmtInt(rowTot.get(r) ?? 0) : fmtPct((rowTot.get(r) ?? 0) / total)}
                </td>
              </tr>
            ))}
            <tr className="border-t border-stone-300">
              <td className="sticky left-0 bg-white px-1.5 text-stone-600">total</td>
              {cols.map((c) => (
                <td key={c} className="px-1.5 text-right text-stone-600 tabular-nums">
                  {mode === "pct_col" ? "100%" : mode === "n" ? fmtInt(colTot.get(c) ?? 0) : fmtPct((colTot.get(c) ?? 0) / total)}
                </td>
              ))}
              <td className="border-l border-stone-200 px-1.5 text-right text-stone-800 tabular-nums">{fmtInt(total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
