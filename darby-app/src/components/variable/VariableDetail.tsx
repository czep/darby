import { useMemo, useOptimistic, useState, useTransition } from "react";
import { usePatchDataset, useTransform, useVarDetail } from "../../api/hooks";
import type { DatasetEntry, Filter, Flag, TransformOp, VarDetail, VarProfile } from "../../api/types";
import { fmtInt, fmtNum, fmtPct, KIND_TITLE } from "../../lib/format";
import { useViewCode, useWidth } from "../../lib/hooks";
import { emptyRecipe, useDispatch, type AnalyzeKind } from "../../state/app-state";
import { BoxStrip, Ecdf, Plot, type PlotSelection } from "../plots/Plots";
import { Button, CodeBlock, ErrorBox, FlagIcon, KindBadge, Select, Spinner, inputCls } from "../ui/ui";

const FLAG_HELP: Record<string, string> = {
  all_missing: "Nothing to analyse here; consider dropping the column.",
  constant: "Carries no information within this dataset.",
  high_missing: "Check whether missingness is random or tied to another variable.",
  unique: "Every value occurs once: this can identify rows.",
  near_unique: "Looks like an identifier, but some values repeat. Possible duplicates?",
  numeric_as_text: "Convert with as.numeric() / readr::parse_number() to analyse as numbers.",
  date_as_text: "Convert with as.Date() / lubridate to analyse as dates.",
  empty_strings: "Empty strings are not NA; they may hide missing data.",
  whitespace: "Leading/trailing spaces make equal values look different; trimws() them.",
  case_variants: "The same category spelled differently splits counts.",
  unused_levels: "Factor levels with no observations; droplevels() removes them.",
  sentinel: "Codes like 99 or 999999 often mean missing/refused. Recode to NA before computing means.",
  clumps: "Single values far more common than their neighbours: rounding, defaults, or magic numbers.",
  lumpy: "Values concentrate on a few points: maybe a discrete measure stored as continuous.",
  outliers: "Extreme values can dominate means and plots.",
  zero_inflated: "Many zeros: consider analysing zero vs non-zero separately.",
  few_values: "Probably categorical or ordinal; consider factor().",
};

export function VariableDetailView({
  dataset,
  vars,
  variable,
}: {
  dataset: DatasetEntry;
  vars: VarProfile[];
  variable: string | null;
}) {
  const dispatch = useDispatch();
  const id = dataset.id;
  const name = variable ?? vars[0]?.name ?? null;
  const q = useVarDetail(id, dataset.version, name);
  const idx = vars.findIndex((v) => v.name === name);
  const go = (v: string) => dispatch({ type: "variable", id, variable: v });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 border-b border-stone-200 bg-stone-50 px-1.5 py-1">
        <Button size="xs" disabled={idx <= 0} onClick={() => go(vars[idx - 1].name)} title="Previous variable (k)">
          ◀
        </Button>
        <Select
          value={name ?? ""}
          onChange={go}
          options={vars.map((v, i) => ({ value: v.name, label: `${i + 1}. ${v.name}` }))}
          className="max-w-[260px] font-mono"
        />
        <Button size="xs" disabled={idx >= vars.length - 1} onClick={() => go(vars[idx + 1].name)} title="Next variable (j)">
          ▶
        </Button>
        <span className="text-[11px] text-stone-500">
          {idx + 1} of {vars.length}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {q.isPending && <Spinner />}
        {q.error && <ErrorBox error={q.error} />}
        {q.data && name && <Detail key={name} dataset={dataset} d={q.data} vars={vars} />}
      </div>
    </div>
  );
}

function Detail({ dataset, d, vars }: { dataset: DatasetEntry; d: VarDetail; vars: VarProfile[] }) {
  const dispatch = useDispatch();
  const id = dataset.id;
  const numeric = !!d.plot.ecdf;
  const [plotMode, setPlotMode] = useState<"dist" | "ecdf">("dist");
  const [trimmed, setTrimmed] = useState(false);
  const [logY, setLogY] = useState(false);
  const trim = d.plot.trim;
  const shownSpec = trimmed && trim ? { ...trim, n: d.plot.n, n_missing: d.plot.n_missing } : d.plot;
  const [ref, width] = useWidth<HTMLDivElement>(700);
  const plotW = Math.max(320, Math.min(width - 8, 900));

  useViewCode(
    `${dataset.name}$${d.name}`,
    `${d.code.summary}\n\n${d.code.plot ?? ""}`.trim(),
  );

  const viewRows = (filters: Filter[], sortDesc?: boolean) =>
    dispatch({
      type: "open",
      id,
      tab: "data",
      recipe: {
        ...emptyRecipe(),
        filters,
        sort: sortDesc === undefined ? [] : [{ col: d.name, desc: sortDesc }],
      },
    });

  const onSelect = (sel: PlotSelection) => {
    if (sel.kind === "value") {
      // values from labelled bars look like "1 = Male": filter on the code
      const raw = d.kind === "labelled" ? sel.value.split(" = ")[0] : sel.value;
      viewRows([{ col: d.name, op: "eq", value: raw }]);
    } else {
      viewRows([
        { col: d.name, op: "ge", value: sel.lo },
        { col: d.name, op: "lt", value: sel.hi },
      ]);
    }
  };

  const analyze = (kind: AnalyzeKind, a?: string[], b?: string[]) =>
    dispatch({ type: "analyze", id, prefill: { kind, a, b } });

  return (
    <div className="flex flex-col gap-2 p-2">
      <Header dataset={dataset} d={d} />
      <div className="flex flex-wrap gap-3">
        <div ref={ref} className="min-w-[340px] flex-[3]">
          {numeric && (
            <div className="mb-1 flex gap-1">
              <Button size="xs" active={plotMode === "dist"} onClick={() => setPlotMode("dist")}>
                distribution
              </Button>
              <Button size="xs" active={plotMode === "ecdf"} onClick={() => setPlotMode("ecdf")}>
                cumulative (ECDF)
              </Button>
              {plotMode === "dist" && d.plot.type === "hist" && (
                <>
                  <span className="mx-1 border-l border-stone-300" />
                  {trim && (
                    <Button size="xs" active={trimmed} onClick={() => setTrimmed(!trimmed)} title="Show the central 98% of values">
                      1–99% range
                    </Button>
                  )}
                  <Button size="xs" active={logY} onClick={() => setLogY(!logY)} title="Log-scaled counts reveal sparse tails">
                    log counts
                  </Button>
                </>
              )}
              {trimmed && trim && plotMode === "dist" && (
                <span className="text-[11px] text-stone-500">
                  {fmtInt(trim.below)} below {fmtNum(trim.lo)}, {fmtInt(trim.above)} above {fmtNum(trim.hi)} not shown
                </span>
              )}
            </div>
          )}
          {plotMode === "ecdf" && d.plot.ecdf ? (
            <Ecdf points={d.plot.ecdf} width={plotW} height={240} />
          ) : (
            <Plot spec={shownSpec} width={plotW} height={240} size="detail" onSelect={onSelect} logY={logY} />
          )}
          {d.plot.box && !(trimmed && trim && plotMode === "dist") && <BoxStrip box={d.plot.box} width={plotW} />}
          {(d.plot.type === "hist" || d.plot.type === "time") && (
            <div className="text-[11px] text-stone-500">
              Click a bar to view its rows.
              {d.plot.type === "hist" && d.plot.clumps.length > 0 && " Orange marks are spikes: single values far more common than their neighbours."}
            </div>
          )}
        </div>
        <div className="flex min-w-[280px] flex-[2] flex-col gap-2">
          <StatsTable d={d} />
          {d.flags.length > 0 && (
            <div className="rounded-sm border border-amber-200 bg-amber-50/50 p-1.5">
              {d.flags.map((f, i) => (
                <div key={i} className="text-xs">
                  <div className="flex items-center gap-1.5">
                    <FlagIcon flag={f} />
                    <span className="text-stone-800">{f.message}</span>
                  </div>
                  {FLAG_HELP[f.code] && <div className="ml-3.5 text-[11px] text-stone-500">{FLAG_HELP[f.code]}</div>}
                  <Fixes dataset={dataset} d={d} flag={f} />
                </div>
              ))}
            </div>
          )}
          {d.kind === "labelled" && (
            <div>
              <Fixes dataset={dataset} d={d} flag={{ code: "labelled", severity: "info", message: "" }} />
            </div>
          )}
          <Actions d={d} vars={vars} viewRows={viewRows} analyze={analyze} />
        </div>
      </div>
      {d.labels && d.labels.length > 0 && <ValueLabels d={d} />}
      <FreqTable d={d} onPick={(v) => onSelect({ kind: "value", value: v })} />
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        <CodeBlock code={d.code.summary} />
        {d.code.plot && <CodeBlock code={d.code.plot} />}
      </div>
    </div>
  );
}

function Header({ dataset, d }: { dataset: DatasetEntry; d: VarDetail }) {
  const patch = usePatchDataset(dataset.id);
  const [label, setLabel] = useOptimistic(d.label ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(d.label ?? "");
  const [, startTransition] = useTransition();
  const editable = dataset.ns !== "env";
  const save = () => {
    setEditing(false);
    startTransition(async () => {
      setLabel(draft);
      await patch.mutateAsync({ labels: { [d.name]: draft } });
    });
  };
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-stone-200 pb-1">
      <h2 className="font-mono text-base font-semibold text-stone-900">{d.name}</h2>
      <span className="font-mono text-xs text-stone-500">&lt;{d.type}&gt;</span>
      <KindBadge kind={d.kind} />
      <span className="text-[11px] text-stone-500">{KIND_TITLE[d.kind]}</span>
      {editing ? (
        <span className="flex items-center gap-1">
          <input
            autoFocus
            className={`${inputCls} w-80`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setEditing(false);
            }}
          />
          <Button size="xs" variant="primary" onClick={save}>
            Save
          </Button>
        </span>
      ) : (
        <button
          className={`text-sm ${label ? "text-stone-700" : "text-stone-400 italic"} ${editable ? "hover:text-sky-700" : "cursor-default"}`}
          title={editable ? "Edit variable label" : "Adopt this data frame into Darby to edit labels"}
          onClick={() => {
            if (!editable) return;
            setDraft(label);
            setEditing(true);
          }}
        >
          {label || (editable ? "add a label…" : "no label")}
        </button>
      )}
      <ErrorBox error={patch.error} />
    </div>
  );
}

function StatsTable({ d }: { d: VarDetail }) {
  const s = d.stats ?? {};
  const rows: [string, React.ReactNode][] = [
    ["n", fmtInt(d.n)],
    ["missing", `${fmtInt(d.n_missing)} (${fmtPct(d.pct_missing)})`],
    ["distinct", `${fmtInt(d.n_distinct)} (${fmtPct(d.unique_ratio)} of non-missing)`],
  ];
  const num = (k: string, label = k) => {
    if (s[k] !== undefined && s[k] !== null) rows.push([label, fmtNum(s[k] as number)]);
  };
  if ("mean" in s) {
    num("mean");
    num("sd");
    num("min");
    num("p01", "1%");
    num("p05", "5%");
    num("q1", "25%");
    num("median");
    num("q3", "75%");
    num("p95", "95%");
    num("p99", "99%");
    num("max");
    num("sum");
    rows.push(["zeros", fmtInt(s.zeros as number)]);
    rows.push(["negatives", fmtInt(s.negatives as number)]);
  } else if ("min_length" in s) {
    rows.push(["length", `${s.min_length}–${s.max_length} (mean ${fmtNum(s.mean_length as number)})`]);
    rows.push(["empty strings", fmtInt(s.empty as number)]);
    rows.push(["whitespace-padded", fmtInt(s.whitespace as number)]);
    if (s.n_levels != null) rows.push(["levels", fmtInt(s.n_levels as number)]);
  } else if ("span_days" in s) {
    rows.push(["min", s.min as string], ["25%", s.q1 as string], ["median", s.median as string], ["75%", s.q3 as string], ["max", s.max as string]);
    rows.push(["span", `${fmtNum(s.span_days as number)} days`]);
  } else if ("pct_true" in s) {
    rows.push(["TRUE", `${fmtInt(s.true as number)} (${fmtPct(s.pct_true as number)})`], ["FALSE", fmtInt(s.false as number)]);
  }
  return (
    <table className="text-xs">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k} className="border-b border-stone-100">
            <td className="pr-3 text-stone-500">{k}</td>
            <td className="text-right font-mono text-stone-900 tabular-nums">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Actions({
  d,
  vars,
  viewRows,
  analyze,
}: {
  d: VarDetail;
  vars: VarProfile[];
  viewRows: (f: Filter[], sortDesc?: boolean) => void;
  analyze: (kind: AnalyzeKind, a?: string[], b?: string[]) => void;
}) {
  const others = vars.filter((v) => v.name !== d.name);
  const [other, setOther] = useState(
    () =>
      others.find(
        (v) =>
          (v.kind === "categorical" || v.kind === "discrete" || v.kind === "logical" || v.kind === "labelled") &&
          v.n_distinct > 1 &&
          v.n_distinct <= 50,
      )?.name ??
      others[0]?.name ??
      "",
  );
  const groupable = d.kind === "categorical" || d.kind === "discrete" || d.kind === "logical" || d.kind === "labelled";
  return (
    <div className="flex flex-col gap-1 text-xs">
      <div className="flex flex-wrap gap-1">
        <Button onClick={() => viewRows([], false)}>Rows sorted ↑</Button>
        <Button onClick={() => viewRows([], true)}>Rows sorted ↓</Button>
        {d.n_missing > 0 && <Button onClick={() => viewRows([{ col: d.name, op: "is_na" }])}>Rows where NA</Button>}
        <Button onClick={() => analyze("dupcheck", [d.name])} title="Which values occur more than once?">
          Duplicates
        </Button>
        <Button onClick={() => analyze("countcounts", [d.name])} title="How many values occur once, twice, …?">
          Count of counts
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-stone-500">with</span>
        <Select value={other} onChange={setOther} options={others.map((v) => v.name)} className="max-w-[160px] font-mono" />
        <Button onClick={() => analyze("crosstab", [d.name], [other])}>Crosstab</Button>
        {groupable ? (
          <Button onClick={() => analyze("summary", [d.name], [other])} title={`Summarise ${other} by ${d.name}`}>
            Summarise it by {d.name}
          </Button>
        ) : (
          <Button onClick={() => analyze("summary", [other], [d.name])} title={`Summarise ${d.name} by ${other}`}>
            Summarise {d.name} by it
          </Button>
        )}
        <Button onClick={() => analyze("countcounts", [d.name], [other])} title={`How many ${d.name} have more than one ${other}?`}>
          # {other} per {d.name}
        </Button>
      </div>
    </div>
  );
}

function ValueLabels({ d }: { d: VarDetail }) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-stone-700">Value labels</h3>
      <div className="flex flex-wrap gap-x-4 font-mono text-[11px] text-stone-700">
        {d.labels?.map((l) => (
          <span key={String(l.value)}>
            {String(l.value)} = {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function FreqTable({ d, onPick }: { d: VarDetail; onPick: (v: string) => void }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"n" | "value">("n");
  const [limit, setLimit] = useState(25);
  const rows = useMemo(() => {
    let r = d.freq;
    if (q) r = r.filter((x) => x.value.toLowerCase().includes(q.toLowerCase()));
    if (sort === "value") {
      r = [...r].sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        return !Number.isNaN(na) && !Number.isNaN(nb) ? na - nb : a.value.localeCompare(b.value);
      });
    }
    return r;
  }, [d.freq, q, sort]);
  const maxN = Math.max(...d.freq.map((f) => f.n), 1);
  return (
    <div>
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold text-stone-700">Frequencies</h3>
        <input className={`${inputCls} w-40`} placeholder="find value…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button size="xs" active={sort === "n"} onClick={() => setSort("n")}>by count</Button>
        <Button size="xs" active={sort === "value"} onClick={() => setSort("value")}>by value</Button>
        <span className="text-[11px] text-stone-500">
          {fmtInt(d.n_distinct)} distinct{d.freq_truncated ? `; top ${fmtInt(d.freq.length)} listed` : ""} · click to view rows
        </span>
      </div>
      <table className="mt-0.5 text-xs">
        <thead>
          <tr className="text-[11px] text-stone-500">
            <th className="pr-3 text-left font-normal">value</th>
            <th className="pr-2 text-right font-normal">n</th>
            <th className="pr-2 text-right font-normal">%</th>
            <th className="pr-2 text-right font-normal">cum %</th>
            <th className="w-40" />
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((r) => (
            <tr key={r.value} className="cursor-pointer hover:bg-sky-50" onClick={() => onPick(r.value)}>
              <td className="max-w-[360px] truncate pr-3 font-mono text-stone-800">{r.value}</td>
              <td className="pr-2 text-right font-mono tabular-nums">{fmtInt(r.n)}</td>
              <td className="pr-2 text-right font-mono text-stone-600 tabular-nums">{fmtPct(r.pct)}</td>
              <td className="pr-2 text-right font-mono text-stone-500 tabular-nums">{fmtPct(r.cum_pct)}</td>
              <td>
                <div className="h-2 bg-[#5b7fa6]" style={{ width: `${(100 * r.n) / maxN}%`, minWidth: 1 }} />
              </td>
            </tr>
          ))}
          {d.n_missing > 0 && !q && (
            <tr className="text-stone-400">
              <td className="pr-3 font-mono italic">NA</td>
              <td className="pr-2 text-right font-mono">{fmtInt(d.n_missing)}</td>
              <td className="pr-2 text-right font-mono">{fmtPct(d.pct_missing)}</td>
              <td />
              <td />
            </tr>
          )}
        </tbody>
      </table>
      {rows.length > limit && (
        <Button size="xs" variant="ghost" onClick={() => setLimit(limit + 100)}>
          show more ({fmtInt(rows.length - limit)} remaining)
        </Button>
      )}
    </div>
  );
}

const FIXES: Record<string, { op: TransformOp; label: (f: Flag) => string }[]> = {
  sentinel: [{ op: "set_na", label: (f) => `Recode ${f.value} to NA` }],
  numeric_as_text: [{ op: "as_numeric", label: () => "Convert to number" }],
  date_as_text: [
    { op: "as_date", label: () => "Convert to date" },
    { op: "as_datetime", label: () => "Convert to date-time" },
  ],
  whitespace: [{ op: "trim", label: () => "Trim whitespace" }],
  case_variants: [{ op: "trim", label: () => "Trim whitespace" }],
  all_missing: [{ op: "drop", label: () => "Drop column" }],
  constant: [{ op: "drop", label: () => "Drop column" }],
  labelled: [{ op: "as_factor", label: () => "Convert labels to factor" }],
};

/** One-click fixes. Darby changes only its working copy and logs the code. */
function Fixes({ dataset, d, flag }: { dataset: DatasetEntry; d: VarDetail; flag: Flag }) {
  const fixes = FIXES[flag.code];
  const t = useTransform();
  const dispatch = useDispatch();
  if (!fixes) return null;
  return (
    <div className="mt-0.5 ml-3.5 flex flex-wrap items-center gap-1">
      {fixes.map((fx) => (
        <Button
          key={fx.op}
          size="xs"
          disabled={t.isPending}
          title={dataset.ns === "env" ? "Adopts a copy into Darby's library first; your R object is untouched" : "Changes Darby's working copy; the source file is untouched"}
          onClick={() =>
            t.mutate(
              {
                dataset,
                op: fx.op,
                v: d.name,
                values: fx.op === "set_na" && flag.value != null ? [flag.value] : undefined,
              },
              {
                onSuccess: (newId) => {
                  if (fx.op === "drop") dispatch({ type: "open", id: newId, tab: "overview" });
                  else dispatch({ type: "variable", id: newId, variable: d.name });
                },
              },
            )
          }
        >
          {dataset.ns === "env" ? "Adopt & " : ""}
          {fx.label(flag)}
        </Button>
      ))}
      <ErrorBox error={t.error} />
    </div>
  );
}
