import { useEffect } from "react";
import { useDatasetEntry, useDatasetProfile } from "../api/hooks";
import { fmtInt } from "../lib/format";
import { useDispatch, useView, type DatasetTab } from "../state/app-state";
import { Analyze } from "./analyze/Analyze";
import { DataViewer } from "./data/DataViewer";
import { Overview } from "./overview/Overview";
import { ErrorBox, Spinner, Tabs } from "./ui/ui";
import { VariableDetailView } from "./variable/VariableDetail";

export function DatasetView({ id }: { id: string }) {
  const entry = useDatasetEntry(id);
  const view = useView(id);
  const dispatch = useDispatch();
  const profile = useDatasetProfile(id, entry?.version);
  const setTab = (tab: DatasetTab) => dispatch({ type: "tab", id, tab });

  // j/k step through variables on the variable page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
      if (view.tab !== "variable" || !profile.data) return;
      const names = profile.data.vars.map((v) => v.name);
      const i = names.indexOf(view.variable ?? names[0]);
      if (e.key === "j" && i < names.length - 1) dispatch({ type: "variable", id, variable: names[i + 1] });
      if (e.key === "k" && i > 0) dispatch({ type: "variable", id, variable: names[i - 1] });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [view.tab, view.variable, profile.data, dispatch, id]);

  if (!entry) return <div className="p-3 text-xs text-stone-500">This dataset is no longer available.</div>;

  const p = profile.data;
  const source =
    entry.ns === "env"
      ? "global environment"
      : entry.source.url ?? entry.source.path ?? (entry.parent ? `derived` : entry.source.type);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-end gap-3 border-b border-stone-300 bg-stone-50 px-2 pt-1">
        <div className="pb-1">
          <span className="font-mono text-sm font-semibold text-stone-900">{entry.name}</span>
          <span className="ml-2 font-mono text-[11px] text-stone-500">
            {fmtInt(entry.nrow)} × {entry.ncol} · {entry.size}
          </span>
          <span className="ml-2 max-w-[40vw] truncate text-[11px] text-stone-400" title={source}>
            {source}
          </span>
          {(entry.description || p?.dataset.label) && (
            <span className="ml-2 text-[11px] text-stone-600 italic">{entry.description || p?.dataset.label}</span>
          )}
        </div>
        <div className="ml-auto">
          <Tabs
            value={view.tab}
            onChange={setTab}
            items={[
              { value: "overview", label: "Overview" },
              { value: "data", label: "Data" },
              { value: "variable", label: view.variable ? `Variable: ${view.variable}` : "Variable" },
              { value: "analyze", label: "Analyze" },
            ]}
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 bg-white">
        {profile.error && <ErrorBox error={profile.error} />}
        {!p && profile.isPending && view.tab !== "data" && <Spinner label="Profiling dataset…" />}
        {p && view.tab === "overview" && <Overview id={id} profile={p} />}
        {view.tab === "data" && (
          <DataViewer
            key={id}
            id={id}
            name={entry.name}
            version={entry.version}
            allColumns={p?.vars.map((v) => v.name) ?? []}
            vars={p?.vars}
          />
        )}
        {p && view.tab === "variable" && <VariableDetailView dataset={entry} vars={p.vars} variable={view.variable} />}
        {p && view.tab === "analyze" && <Analyze key={id} dataset={entry} vars={p.vars} />}
      </div>
    </div>
  );
}
