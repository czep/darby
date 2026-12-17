import { useMemo, useState } from "react";
import type { DatasetProfile, Flag, VarProfile } from "../../api/types";
import { fmtInt, fmtNum, fmtPct } from "../../lib/format";
import { useViewCode, useWidth } from "../../lib/hooks";
import { useDispatch, useView } from "../../state/app-state";
import { Plot } from "../plots/Plots";
import { Button, FlagIcon, KindBadge, inputCls } from "../ui/ui";
import { MinimapView } from "./Minimap";

export function Overview({ id, profile }: { id: string; profile: DatasetProfile }) {
  const view = useView(id);
  const dispatch = useDispatch();
  const name = profile.dataset.name;
  useViewCode(
    `${name}: overview`,
    `glimpse(${name})\nsummary(${name})\n# Darby's profile flags each variable's type, missingness, keys, spikes, and more`,
  );
  return (
    <div className="flex h-full min-h-0 flex-col">
      <FactsStrip id={id} profile={profile} />
      <IssuesList id={id} vars={profile.vars} />
      <div className="flex items-center gap-1 border-b border-stone-200 bg-stone-50 px-2 py-0.5">
        <Button
          size="xs"
          active={view.overviewMode === "table"}
          onClick={() => dispatch({ type: "overviewMode", id, mode: "table" })}
        >
          Variables
        </Button>
        <Button
          size="xs"
          active={view.overviewMode === "minimap"}
          onClick={() => dispatch({ type: "overviewMode", id, mode: "minimap" })}
        >
          Minimap
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {view.overviewMode === "table" ? (
          <VariableTable id={id} vars={profile.vars} />
        ) : (
          <MinimapView id={id} version={profile.dataset.version} />
        )}
      </div>
    </div>
  );
}

function Fact({ label, value, title }: { label: string; value: React.ReactNode; title?: string }) {
  return (
    <div className="flex items-baseline gap-1" title={title}>
      <span className="text-[11px] text-stone-500">{label}</span>
      <span className="font-mono text-xs text-stone-900">{value}</span>
    </div>
  );
}

function FactsStrip({ id, profile }: { id: string; profile: DatasetProfile }) {
  const f = profile.facts;
  const dispatch = useDispatch();
  const showVar = (v: string) => dispatch({ type: "variable", id, variable: v });
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 border-b border-stone-200 bg-white px-2 py-1">
      <Fact label="rows" value={fmtInt(f.nrow)} />
      <Fact label="cols" value={fmtInt(f.ncol)} />
      <Fact label="size" value={profile.dataset.size} />
      <Fact
        label="dup rows"
        value={<span className={f.dup_rows > 0 ? "text-amber-700" : undefined}>{fmtInt(f.dup_rows)}</span>}
        title="Rows that exactly duplicate another row"
      />
      <Fact
        label="missing"
        value={`${fmtPct(f.pct_missing_cells)} of cells, ${f.vars_with_missing} vars`}
      />
      <Fact label="complete rows" value={`${fmtInt(f.complete_rows)} (${fmtPct(f.complete_rows / Math.max(f.nrow, 1))})`} />
      <Fact
        label="key"
        title="Columns (or pairs of columns) that uniquely identify each row"
        value={
          f.keys.length ? (
            f.keys.slice(0, 3).map((k, i) => (
              <span key={i} className="mr-1.5">
                {k.map((c, j) => (
                  <span key={c}>
                    {j > 0 && " × "}
                    <button className="text-sky-700 hover:underline" onClick={() => showVar(c)}>
                      {c}
                    </button>
                  </span>
                ))}
              </span>
            ))
          ) : (
            <span className="text-stone-500">none found</span>
          )
        }
      />
      <Fact
        label="sorted by"
        title="Implicit sort order of the rows as stored"
        value={
          f.sorted_by.length ? (
            f.sorted_by.map((s, i) => (
              <span key={s.col}>
                {i > 0 && ", "}
                <button className="text-sky-700 hover:underline" onClick={() => showVar(s.col)}>
                  {s.col}
                </button>
                {s.desc && " ↓"}
              </span>
            ))
          ) : (
            <span className="text-stone-500" title="No column order explains the row order">none detected</span>
          )
        }
      />
      <span className="text-[11px] italic text-stone-500">{f.granularity}</span>
    </div>
  );
}

function IssuesList({ id, vars }: { id: string; vars: VarProfile[] }) {
  const dispatch = useDispatch();
  const [expanded, setExpanded] = useState(false);
  const issues = useMemo(() => {
    const out: { v: string; f: Flag }[] = [];
    for (const v of vars) for (const f of v.flags) out.push({ v: v.name, f });
    const rank = (f: Flag) => (f.severity === "warn" ? 0 : 1);
    return out.sort((a, b) => rank(a.f) - rank(b.f));
  }, [vars]);
  if (!issues.length) return null;
  const warn = issues.filter((i) => i.f.severity === "warn").length;
  const shown = expanded ? issues : issues.slice(0, 6);
  return (
    <div className="border-b border-stone-200 bg-amber-50/40 px-2 py-0.5">
      <div className="flex items-center gap-2 text-[11px] text-stone-600">
        <span className="font-semibold text-stone-700">Things to know</span>
        <span>
          {warn} warnings · {issues.length - warn} notes
        </span>
        {issues.length > 6 && (
          <button className="text-sky-700 hover:underline" onClick={() => setExpanded(!expanded)}>
            {expanded ? "show fewer" : `show all ${issues.length}`}
          </button>
        )}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(380px,1fr))] gap-x-4">
        {shown.map(({ v, f }, i) => (
          <button
            key={i}
            className="flex min-w-0 items-center gap-1.5 text-left text-xs hover:bg-amber-100/60"
            onClick={() => dispatch({ type: "variable", id, variable: v })}
          >
            <FlagIcon flag={f} />
            <span className="shrink-0 font-mono font-medium text-stone-800">{v}</span>
            <span className="truncate text-stone-600">{f.message}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

type SortKey = "index" | "name" | "kind" | "missing" | "distinct" | "flags";

function summaryText(v: VarProfile): string {
  const s = v.stats;
  if (!s) return "";
  switch (v.kind) {
    case "continuous":
    case "discrete":
    case "id":
    case "labelled":
      if (s.min === undefined) return v.top[0] ? `top ${v.top[0].value}` : "";
      return `${fmtNum(s.min as number)} · ${fmtNum(s.median as number)} · ${fmtNum(s.max as number)}  μ ${fmtNum(s.mean as number)}`;
    case "date":
    case "datetime":
      return `${s.min} → ${s.max}`;
    case "logical":
      return `TRUE ${fmtPct(s.pct_true as number)}`;
    default:
      return v.top
        .slice(0, 3)
        .map((t) => `${t.value.length > 18 ? t.value.slice(0, 17) + "…" : t.value} ${fmtPct(t.pct)}`)
        .join(" · ");
  }
}

function VariableTable({ id, vars }: { id: string; vars: VarProfile[] }) {
  const dispatch = useDispatch();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "index", desc: false });
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const sparkW = width > 1100 ? 160 : 120;

  const rows = useMemo(() => {
    const ql = q.toLowerCase();
    let r = vars.map((v, i) => ({ v, i }));
    if (ql) r = r.filter(({ v }) => v.name.toLowerCase().includes(ql) || (v.label ?? "").toLowerCase().includes(ql));
    if (onlyFlagged) r = r.filter(({ v }) => v.flags.length > 0);
    const key = (x: { v: VarProfile; i: number }): number | string => {
      switch (sort.key) {
        case "index":
          return x.i;
        case "name":
          return x.v.name.toLowerCase();
        case "kind":
          return x.v.kind;
        case "missing":
          return x.v.pct_missing;
        case "distinct":
          return x.v.n_distinct;
        case "flags":
          return x.v.flags.filter((f) => f.severity === "warn").length * 100 + x.v.flags.length;
      }
    };
    r.sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      const c = ka < kb ? -1 : ka > kb ? 1 : 0;
      return sort.desc ? -c : c;
    });
    return r;
  }, [vars, q, sort, onlyFlagged]);

  const th = (label: string, k: SortKey | null, cls = "") => (
    <th
      className={`sticky top-0 z-10 border-b border-stone-300 bg-stone-100 px-1.5 py-0.5 text-left text-[11px] font-medium text-stone-600 ${k ? "cursor-pointer hover:text-stone-900" : ""} ${cls}`}
      onClick={() =>
        k && setSort((s) => ({ key: k, desc: s.key === k ? !s.desc : k === "missing" || k === "distinct" || k === "flags" }))
      }
    >
      {label}
      {k && sort.key === k && (sort.desc ? " ↓" : " ↑")}
    </th>
  );

  return (
    <div ref={ref}>
      <div className="flex items-center gap-2 px-2 py-1">
        <input
          className={`${inputCls} w-56`}
          placeholder="Find variable…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <label className="flex items-center gap-1 text-xs text-stone-600">
          <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
          only flagged
        </label>
        <span className="text-[11px] text-stone-500">
          {rows.length} of {vars.length} variables · click a row for details
        </span>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {th("#", "index", "w-8 text-right")}
            {th("variable", "name")}
            {th("type", "kind", "w-24")}
            {th("distribution", null)}
            {th("missing", "missing", "w-28")}
            {th("distinct", "distinct", "w-20 text-right")}
            {th("min · median · max / top values", null)}
            {th("flags", "flags", "w-14")}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ v, i }) => (
            <tr
              key={v.name}
              className="cursor-pointer border-b border-stone-100 hover:bg-sky-50"
              onClick={() => dispatch({ type: "variable", id, variable: v.name })}
            >
              <td className="px-1.5 text-right font-mono text-[11px] text-stone-400">{i + 1}</td>
              <td className="max-w-[260px] px-1.5 py-0.5">
                <div className="truncate font-mono text-xs font-medium text-stone-900">{v.name}</div>
                {v.label && <div className="truncate text-[11px] leading-3 text-stone-500">{v.label}</div>}
              </td>
              <td className="px-1.5 whitespace-nowrap">
                <span className="mr-1 font-mono text-[11px] text-stone-500">{v.type}</span>
                <KindBadge kind={v.kind} />
              </td>
              <td className="px-1.5 py-0.5" onClick={(e) => e.stopPropagation()}>
                <Plot spec={v.plot} width={sparkW} height={26} size="spark" />
              </td>
              <td className="px-1.5">
                <MissingBar n={v.n_missing} pct={v.pct_missing} />
              </td>
              <td className="px-1.5 text-right font-mono text-xs text-stone-700">
                {fmtInt(v.n_distinct)}
                {v.unique_ratio === 1 && v.n_distinct > 1 && (
                  <span className="ml-0.5 text-[10px] text-emerald-700" title="all values unique">
                    U
                  </span>
                )}
              </td>
              <td className="max-w-[360px] truncate px-1.5 font-mono text-[11px] text-stone-700" title={summaryText(v)}>
                {summaryText(v)}
              </td>
              <td className="px-1.5">
                <div className="flex gap-0.5">
                  {v.flags.map((f, j) => (
                    <FlagIcon key={j} flag={f} />
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MissingBar({ n, pct }: { n: number; pct: number }) {
  if (n === 0) return <span className="font-mono text-[11px] text-stone-300">0</span>;
  return (
    <div className="flex items-center gap-1" title={`${fmtInt(n)} missing`}>
      <div className="h-1.5 w-10 bg-stone-200">
        <div
          className={pct > 0.2 ? "h-full bg-amber-500" : "h-full bg-stone-500"}
          style={{ width: `${Math.max(pct * 100, 2)}%` }}
        />
      </div>
      <span className="font-mono text-[11px] text-stone-700">{fmtPct(pct)}</span>
    </div>
  );
}
