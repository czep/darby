import { useEffect, useMemo, useRef, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { api, enc } from "../../api/client";
import type { Cell, ColumnMeta, Filter, Recipe, RowsPage, Sample, VarProfile } from "../../api/types";
import { fmtCell, fmtInt } from "../../lib/format";
import { useDebounced, useViewCode } from "../../lib/hooks";
import { emptyRecipe, useDispatch, useView } from "../../state/app-state";
import { Button, ErrorBox, Field, Popover, Select, Spinner, inputCls } from "../ui/ui";
import { ColumnsPanel } from "./ColumnsPanel";
import { FilterEditor, filterText } from "./FilterEditor";

const PAGE = 100;
const ROW_H = 21;
const ROWNUM_W = 64;

function isTrivial(r: Recipe) {
  return !r.filters.length && !r.search && !r.sample && !r.sort.length && !r.columns;
}

export function DataViewer({
  id,
  name,
  version,
  allColumns,
  vars,
}: {
  id: string;
  name: string;
  version: string | number;
  allColumns: string[];
  vars?: VarProfile[];
}) {
  const view = useView(id);
  const dispatch = useDispatch();
  const recipe = view.recipe;
  const setRecipe = (r: Recipe) => dispatch({ type: "recipe", id, recipe: r });
  const scrollRef = useRef<HTMLDivElement>(null);
  const [labelMode, setLabelMode] = useState<"code" | "label" | "both">("label");
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<{ index: number | null; initial?: Partial<Filter> } | null>(null);

  // search box: local state, debounced into the recipe
  const [search, setSearch] = useState(recipe.search);
  const debounced = useDebounced(search, 350);
  useEffect(() => {
    if (debounced !== recipe.search) setRecipe({ ...recipe, search: debounced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  useEffect(() => setSearch(recipe.search), [recipe.search]);

  const fetchPage = (page: number) =>
    api.post<RowsPage>(`/datasets/${enc(id)}/rows`, {
      recipe,
      offset: page * PAGE,
      limit: PAGE,
      log: page === 0 && !isTrivial(recipe),
    });

  // first page gives us the total row count and column metadata
  const [visiblePages, setVisiblePages] = useState<number[]>([0]);
  const queries = useQueries({
    queries: [...new Set([0, ...visiblePages])].map((p) => ({
      queryKey: ["rows", id, version, recipe, p],
      queryFn: () => fetchPage(p),
      staleTime: Infinity,
    })),
  });
  const first = queries[0];
  const [lastGood, setLastGood] = useState<RowsPage | null>(null);
  useEffect(() => {
    if (first.data) setLastGood(first.data);
  }, [first.data]);
  const meta = first.data ?? lastGood;
  const pages = useMemo(() => {
    const m = new Map<number, RowsPage>();
    const ps = [...new Set([0, ...visiblePages])];
    queries.forEach((q, i) => q.data && m.set(ps[i], q.data));
    return m;
  }, [queries, visiblePages]);

  useViewCode(`${name}: data view`, meta?.code);

  const total = meta?.total ?? 0;
  const columns: ColumnMeta[] = meta?.columns ?? [];

  const virt = useVirtualizer({
    count: total,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_H,
    overscan: 30,
  });
  const items = virt.getVirtualItems();
  const startPage = items.length ? Math.floor(items[0].index / PAGE) : 0;
  const endPage = items.length ? Math.floor(items[items.length - 1].index / PAGE) : 0;
  useEffect(() => {
    const ps: number[] = [];
    for (let p = startPage; p <= endPage; p++) ps.push(p);
    setVisiblePages((old) => (old.join() === ps.join() ? old : ps));
  }, [startPage, endPage]);

  // jump back to the top when the view definition changes
  const recipeKey = JSON.stringify(recipe);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [recipeKey]);

  const colWidth = (c: ColumnMeta) => {
    if (widths[c.name]) return widths[c.name];
    const sample = pages.get(0)?.data[c.name]?.slice(0, 50) ?? [];
    let longest = 0;
    for (const v of sample) longest = Math.max(longest, displayValue(c, v, labelMode).length);
    const head = c.name.length * 7 + 26;
    return Math.max(48, Math.min(320, Math.max(head, longest * 6.8 + 14)));
  };
  const totalW = ROWNUM_W + columns.reduce((a, c) => a + colWidth(c), 0);

  const getCell = (row: number, col: string): { v: Cell; rownum: number } | null => {
    const p = pages.get(Math.floor(row / PAGE));
    if (!p) return null;
    const i = row - p.offset;
    return { v: p.data[col]?.[i] ?? null, rownum: p.rows[i] };
  };

  const sortOf = (col: string) => recipe.sort.find((s) => s.col === col);
  const cycleSort = (col: string, additive: boolean) => {
    const cur = sortOf(col);
    const others = additive ? recipe.sort.filter((s) => s.col !== col) : [];
    const next = !cur ? [...others, { col, desc: false }] : !cur.desc ? [...(additive ? recipe.sort.map((s) => (s.col === col ? { col, desc: true } : s)) : [{ col, desc: true }])] : others;
    setRecipe({ ...recipe, sort: next });
  };
  const addFilter = (f: Filter) => setRecipe({ ...recipe, filters: [...recipe.filters, f] });
  const hideCol = (col: string) => {
    const cur = recipe.columns ?? allColumns;
    if (cur.length > 1) setRecipe({ ...recipe, columns: cur.filter((c) => c !== col) });
  };
  const moveCol = (col: string, dir: -1 | 1 | "first") => {
    const cur = [...(recipe.columns ?? allColumns)];
    const i = cur.indexOf(col);
    cur.splice(i, 1);
    const j = dir === "first" ? 0 : Math.max(0, Math.min(cur.length, i + dir));
    cur.splice(j, 0, col);
    setRecipe({ ...recipe, columns: cur });
  };

  const goTo = (row: number) => virt.scrollToIndex(Math.max(0, Math.min(row, total - 1)), { align: "start" });

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-stone-200 bg-stone-50 px-1.5 py-1">
        <input
          className={`${inputCls} w-44`}
          placeholder="Search text columns…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Popover
          open={editing !== null}
          onOpenChange={(o) => !o && setEditing(null)}
          width={340}
          trigger={() => (
            <Button size="sm" onClick={() => setEditing({ index: null })}>
              + Filter
            </Button>
          )}
        >
          {editing && columns.length > 0 && (
            <FilterEditor
              columns={allColumnMeta(columns, allColumns, vars)}
              vars={vars}
              initial={editing.index !== null ? recipe.filters[editing.index] : editing.initial}
              onCancel={() => setEditing(null)}
              onApply={(f) => {
                const fs = [...recipe.filters];
                if (editing.index !== null) fs[editing.index] = f;
                else fs.push(f);
                setRecipe({ ...recipe, filters: fs });
                setEditing(null);
              }}
            />
          )}
        </Popover>
        {recipe.filters.map((f, i) => (
          <span
            key={i}
            className="inline-flex items-center rounded-sm border border-sky-300 bg-sky-50 font-mono text-[11px] text-sky-900"
          >
            <button className="px-1 hover:underline" onClick={() => setEditing({ index: i })}>
              {filterText(f)}
            </button>
            <button
              className="border-l border-sky-200 px-1 hover:bg-sky-100"
              onClick={() => setRecipe({ ...recipe, filters: recipe.filters.filter((_, j) => j !== i) })}
            >
              ✕
            </button>
          </span>
        ))}
        <SampleControl
          recipe={recipe}
          columns={allColumns}
          vars={vars}
          onChange={(sample, sort) => setRecipe({ ...recipe, sample, sort: sort ?? recipe.sort })}
        />
        <Popover
          align="left"
          trigger={({ toggle, open }) => (
            <Button size="sm" onClick={toggle} active={open || !!recipe.columns}>
              Columns {recipe.columns ? `(${recipe.columns.length}/${allColumns.length})` : ""}
            </Button>
          )}
        >
          <ColumnsPanel
            all={allColumns}
            vars={vars}
            selected={recipe.columns}
            onChange={(cols) => setRecipe({ ...recipe, columns: cols })}
          />
        </Popover>
        {recipe.sort.length > 0 && (
          <span className="inline-flex items-center rounded-sm border border-stone-300 bg-white font-mono text-[11px]">
            <span className="px-1">
              sort: {recipe.sort.map((s) => `${s.col}${s.desc ? "↓" : "↑"}`).join(", ")}
            </span>
            <button className="border-l border-stone-200 px-1 hover:bg-stone-100" onClick={() => setRecipe({ ...recipe, sort: [] })}>
              ✕
            </button>
          </span>
        )}
        {!isTrivial(recipe) && (
          <Button size="sm" variant="ghost" onClick={() => { setSearch(""); setRecipe(emptyRecipe()); }}>
            Reset view
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1">
          {columns.some((c) => c.labels) && (
            <Select
              value={labelMode}
              onChange={(v) => setLabelMode(v as typeof labelMode)}
              options={[
                { value: "label", label: "value labels" },
                { value: "both", label: "code = label" },
                { value: "code", label: "codes" },
              ]}
            />
          )}
          <span className="text-[11px] text-stone-500">go to</span>
          <Button size="xs" onClick={() => goTo(0)}>first</Button>
          <Button size="xs" onClick={() => goTo(Math.floor(total / 2))}>middle</Button>
          <Button size="xs" onClick={() => goTo(total - 1)}>last</Button>
          <input
            className={`${inputCls} w-16 font-mono`}
            placeholder="row #"
            onKeyDown={(e) => {
              if (e.key === "Enter") goTo(Number((e.target as HTMLInputElement).value) - 1);
            }}
          />
        </div>
      </div>

      {/* status line */}
      <div className="flex items-center gap-2 border-b border-stone-200 px-1.5 py-0.5 text-[11px] text-stone-600">
        <span className="font-mono">
          {fmtInt(total)} {meta && total !== meta.nrow ? `of ${fmtInt(meta.nrow)} ` : ""}rows
        </span>
        <span>· {columns.length} columns</span>
        {first.isFetching && <span className="text-sky-700">updating…</span>}
        <span className="ml-auto text-stone-400">
          click header to sort (shift = add) · double-click a cell to filter on its value
        </span>
      </div>

      {first.error && <ErrorBox error={first.error} />}
      {!meta && first.isPending && <Spinner label="Loading rows…" />}

      {/* grid */}
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto bg-white font-mono text-xs">
        <div style={{ width: totalW, minWidth: "100%" }}>
          <div className="sticky top-0 z-20 flex border-b border-stone-300 bg-stone-100" style={{ height: 34 }}>
            <div
              className="sticky left-0 z-30 border-r border-stone-300 bg-stone-100 px-1 pt-0.5 text-right text-[10px] text-stone-500"
              style={{ width: ROWNUM_W, minWidth: ROWNUM_W }}
              title="Original row number"
            >
              row
            </div>
            {columns.map((c) => (
              <HeaderCell
                key={c.name}
                col={c}
                width={colWidth(c)}
                sort={sortOf(c.name)}
                sortIndex={recipe.sort.findIndex((s) => s.col === c.name)}
                multiSort={recipe.sort.length > 1}
                onSort={(add) => cycleSort(c.name, add)}
                onResize={(w) => setWidths((ws) => ({ ...ws, [c.name]: w }))}
                onMenu={(action) => {
                  switch (action) {
                    case "asc":
                      setRecipe({ ...recipe, sort: [{ col: c.name, desc: false }] });
                      break;
                    case "desc":
                      setRecipe({ ...recipe, sort: [{ col: c.name, desc: true }] });
                      break;
                    case "filter":
                      setEditing({ index: null, initial: { col: c.name } });
                      break;
                    case "na":
                      addFilter({ col: c.name, op: "is_na" });
                      break;
                    case "notna":
                      addFilter({ col: c.name, op: "not_na" });
                      break;
                    case "hide":
                      hideCol(c.name);
                      break;
                    case "left":
                      moveCol(c.name, -1);
                      break;
                    case "right":
                      moveCol(c.name, 1);
                      break;
                    case "first":
                      moveCol(c.name, "first");
                      break;
                    case "groups":
                      setRecipe({
                        ...recipe,
                        sample: { type: "groups", col: c.name, k: 5, seed: newSeed() },
                        sort: [{ col: c.name, desc: false }, ...recipe.sort.filter((s) => s.col !== c.name)],
                      });
                      break;
                    case "details":
                      dispatch({ type: "variable", id, variable: c.name });
                      break;
                  }
                }}
              />
            ))}
          </div>
          <div style={{ height: virt.getTotalSize(), position: "relative" }}>
            {items.map((it) => {
              const firstCell = columns.length ? getCell(it.index, columns[0].name) : null;
              return (
                <div
                  key={it.key}
                  className={`absolute left-0 flex border-b border-stone-100 hover:bg-sky-50 ${it.index % 2 ? "bg-stone-50/50" : ""}`}
                  style={{ top: it.start, height: ROW_H, width: totalW, minWidth: "100%" }}
                >
                  <div
                    className="sticky left-0 z-10 border-r border-stone-200 bg-stone-50 px-1 text-right leading-[20px] text-stone-400"
                    style={{ width: ROWNUM_W, minWidth: ROWNUM_W }}
                  >
                    {firstCell ? fmtInt(firstCell.rownum) : ""}
                  </div>
                  {columns.map((c) => {
                    const cell = getCell(it.index, c.name);
                    return (
                      <DataCell
                        key={c.name}
                        col={c}
                        width={colWidth(c)}
                        value={cell?.v}
                        loading={!cell}
                        labelMode={labelMode}
                        onFilter={(v) => addFilter(v === null ? { col: c.name, op: "is_na" } : { col: c.name, op: "eq", value: v as string | number | boolean })}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        {meta && total === 0 && <div className="p-3 text-stone-500">No rows match this view.</div>}
      </div>
    </div>
  );
}

// all columns' metadata (the page only carries the displayed columns)
function allColumnMeta(shown: ColumnMeta[], all: string[], vars?: VarProfile[]): ColumnMeta[] {
  return all.map(
    (name) =>
      shown.find((c) => c.name === name) ?? {
        name,
        type: vars?.find((v) => v.name === name)?.type ?? "",
        kind: vars?.find((v) => v.name === name)?.kind ?? "text",
        label: null,
        labels: vars?.find((v) => v.name === name)?.labels ?? null,
        levels: null,
        numeric: false,
      },
  );
}

function newSeed() {
  return Math.floor(Math.random() * 99999) + 1;
}

function displayValue(c: ColumnMeta, v: Cell | undefined, mode: "code" | "label" | "both"): string {
  if (v === undefined) return "";
  if (v === null) return "NA";
  if (c.labels && mode !== "code") {
    const lab = c.labels.find((l) => l.value === v)?.label;
    if (lab) return mode === "label" ? lab : `${fmtCell(v)} = ${lab}`;
  }
  return fmtCell(v);
}

function DataCell({
  col,
  width,
  value,
  loading,
  labelMode,
  onFilter,
}: {
  col: ColumnMeta;
  width: number;
  value: Cell | undefined;
  loading: boolean;
  labelMode: "code" | "label" | "both";
  onFilter: (v: Cell) => void;
}) {
  const right = col.numeric && !(col.labels && labelMode !== "code");
  const text = loading ? "" : displayValue(col, value ?? null, labelMode);
  return (
    <div
      className={`truncate border-r border-stone-100 px-1 leading-[20px] ${right ? "text-right tabular-nums" : ""} ${value === null && !loading ? "text-stone-300 italic" : "text-stone-800"}`}
      style={{ width, minWidth: width }}
      title={text.length * 6.8 > width - 8 ? text : undefined}
      onDoubleClick={() => !loading && onFilter(value ?? null)}
    >
      {loading ? <span className="inline-block h-2 w-3/5 rounded-sm bg-stone-100 align-middle" /> : text}
    </div>
  );
}

type HeaderAction = "asc" | "desc" | "filter" | "na" | "notna" | "hide" | "left" | "right" | "first" | "groups" | "details";

function HeaderCell({
  col,
  width,
  sort,
  sortIndex,
  multiSort,
  onSort,
  onResize,
  onMenu,
}: {
  col: ColumnMeta;
  width: number;
  sort: { desc: boolean } | undefined;
  sortIndex: number;
  multiSort: boolean;
  onSort: (additive: boolean) => void;
  onResize: (w: number) => void;
  onMenu: (a: HeaderAction) => void;
}) {
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const move = (ev: MouseEvent) => onResize(Math.max(36, width + ev.clientX - x0));
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const items: [HeaderAction, string][] = [
    ["asc", "Sort ascending"],
    ["desc", "Sort descending"],
    ["filter", "Filter…"],
    ["na", "Only rows where NA"],
    ["notna", "Exclude NA"],
    ["groups", "Random groups of this column"],
    ["first", "Move to first"],
    ["left", "Move left"],
    ["right", "Move right"],
    ["hide", "Hide column"],
    ["details", "Variable details"],
  ];
  return (
    <div
      className={`group relative flex flex-col justify-center overflow-hidden border-r border-stone-300 px-1 ${col.numeric && !col.labels ? "items-end" : ""}`}
      style={{ width, minWidth: width }}
      title={col.label ?? undefined}
    >
      <button
        className="flex max-w-full items-center gap-0.5 truncate font-semibold text-stone-800 hover:text-sky-700"
        onClick={(e) => onSort(e.shiftKey)}
      >
        <span className="truncate">{col.name}</span>
        {sort && (
          <span className="text-sky-700">
            {sort.desc ? "↓" : "↑"}
            {multiSort && <sub>{sortIndex + 1}</sub>}
          </span>
        )}
      </button>
      <span className="max-w-full truncate text-[10px] leading-3 font-normal text-stone-500">{col.label ?? col.type}</span>
      <div className={`absolute top-0.5 ${col.numeric && !col.labels ? "left-0.5" : "right-1.5"} hidden group-hover:block`}>
        <Popover
          align={col.numeric && !col.labels ? "left" : "right"}
          width={200}
          trigger={({ toggle }) => (
            <button className="rounded-sm bg-stone-200 px-0.5 text-[10px] text-stone-600 hover:bg-stone-300" onClick={toggle}>
              ▾
            </button>
          )}
        >
          {(close) => (
            <div className="py-0.5 font-sans">
              {items.map(([a, l]) => (
                <button
                  key={a}
                  className="block w-full px-2 py-0.5 text-left text-xs text-stone-700 hover:bg-sky-50"
                  onClick={() => {
                    close();
                    onMenu(a);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
        </Popover>
      </div>
      <div className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-sky-300" onMouseDown={startResize} />
    </div>
  );
}

function SampleControl({
  recipe,
  columns,
  vars,
  onChange,
}: {
  recipe: Recipe;
  columns: string[];
  vars?: VarProfile[];
  onChange: (s: Sample | null, sort?: Recipe["sort"]) => void;
}) {
  const s = recipe.sample;
  // good grouping candidates: ids and high-cardinality categoricals first
  const groupCols = useMemo(() => {
    if (!vars) return columns;
    const rank = (k: string) => (k === "id" || k === "text" ? 0 : k === "categorical" || k === "discrete" ? 1 : 2);
    return [...vars].sort((a, b) => rank(a.kind) - rank(b.kind)).map((v) => v.name);
  }, [vars, columns]);
  const label = !s ? "Sample" : s.type === "rows" ? `Sample: ${s.n} random rows` : `Sample: ${s.k} random ${s.col}`;
  return (
    <Popover
      width={300}
      trigger={({ toggle, open }) => (
        <Button size="sm" onClick={toggle} active={open || !!s}>
          {label}
        </Button>
      )}
    >
      <div className="flex flex-col gap-1.5 p-2 text-xs">
        <p className="text-[11px] text-stone-500">
          The first rows are rarely typical. Look at a random sample instead, or pick a few random
          groups (e.g. ids) and see all their rows in order.
        </p>
        <label className="flex items-center gap-1">
          <input type="radio" checked={!s} onChange={() => onChange(null)} /> All rows
        </label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            checked={s?.type === "rows"}
            onChange={() => onChange({ type: "rows", n: 100, seed: newSeed() })}
          />
          Random rows
          {s?.type === "rows" && (
            <input
              className={`${inputCls} ml-1 w-16 font-mono`}
              type="number"
              min={1}
              value={s.n}
              onChange={(e) => onChange({ ...s, n: Math.max(1, Number(e.target.value)) })}
            />
          )}
        </label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            checked={s?.type === "groups"}
            onChange={() => {
              const col = groupCols[0];
              onChange({ type: "groups", col, k: 5, seed: newSeed() }, [{ col, desc: false }, ...recipe.sort.filter((x) => x.col !== col)]);
            }}
          />
          Random groups
        </label>
        {s?.type === "groups" && (
          <div className="ml-4 flex flex-col gap-1">
            <Field label="group by">
              <Select
                value={s.col}
                onChange={(col) =>
                  onChange({ ...s, col }, [{ col, desc: false }, ...recipe.sort.filter((x) => x.col !== s.col && x.col !== col)])
                }
                options={groupCols}
              />
            </Field>
            <Field label="groups">
              <input
                className={`${inputCls} w-16 font-mono`}
                type="number"
                min={1}
                value={s.k}
                onChange={(e) => onChange({ ...s, k: Math.max(1, Number(e.target.value)) })}
              />
            </Field>
            <Field label="then sort by">
              <Select
                value={recipe.sort.find((x) => x.col !== s.col)?.col ?? ""}
                onChange={(col) =>
                  onChange(s, col ? [{ col: s.col, desc: false }, { col, desc: false }] : [{ col: s.col, desc: false }])
                }
                options={[{ value: "", label: "(original order)" }, ...columns.filter((c) => c !== s.col)]}
              />
            </Field>
          </div>
        )}
        {s && (
          <div className="flex items-center gap-1">
            <Button size="xs" variant="primary" onClick={() => onChange({ ...s, seed: newSeed() })}>
              ↻ Reshuffle
            </Button>
            <span className="font-mono text-[11px] text-stone-500">seed {s.seed}</span>
          </div>
        )}
      </div>
    </Popover>
  );
}
