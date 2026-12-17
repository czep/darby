import { useState } from "react";
import { useAdopt, useDatasets, useDeleteDataset, usePromote } from "../api/hooks";
import type { DatasetEntry, Namespace } from "../api/types";
import { fmtCompact } from "../lib/format";
import { useAppState, useDispatch } from "../state/app-state";
import { Button, ErrorBox, Spinner } from "./ui/ui";

const SECTIONS: { ns: Namespace; title: string; hint: string }[] = [
  { ns: "lib", title: "Library", hint: "Imported or adopted datasets. Darby works on its own copy." },
  { ns: "derived", title: "Derived", hint: "Tables Darby created: crosstabs, summaries, duplicate checks." },
  { ns: "env", title: "R environment", hint: "Data frames in your global environment (read-only view)." },
];

export function Sidebar() {
  const q = useDatasets();
  const { active } = useAppState();
  const dispatch = useDispatch();
  const [filter, setFilter] = useState("");
  const adopt = useAdopt();
  const del = useDeleteDataset();
  const promote = usePromote();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const all = (q.data ?? []).filter((d) => !filter || d.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="flex h-full flex-col bg-stone-50 text-xs">
      <div className="flex gap-1 border-b border-stone-200 p-1.5">
        <input
          className="min-w-0 flex-1 rounded-sm border border-stone-300 bg-white px-1 py-0.5 text-xs"
          placeholder="Filter datasets…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <Button variant="primary" onClick={() => dispatch({ type: "import", open: true })}>
          Import
        </Button>
      </div>
      {q.isPending && <Spinner />}
      <ErrorBox error={q.error ?? adopt.error ?? del.error ?? promote.error} />
      <div className="min-h-0 flex-1 overflow-auto">
        {SECTIONS.map((s) => {
          const items = all.filter((d) => d.ns === s.ns);
          const isCollapsed = collapsed[s.ns];
          return (
            <div key={s.ns} className="border-b border-stone-200">
              <button
                className="flex w-full items-center gap-1 px-1.5 pt-1.5 pb-0.5 text-left text-[11px] font-semibold tracking-wide text-stone-500 uppercase"
                title={s.hint}
                onClick={() => setCollapsed({ ...collapsed, [s.ns]: !isCollapsed })}
              >
                <span className="w-2">{isCollapsed ? "▸" : "▾"}</span>
                {s.title}
                <span className="font-normal text-stone-400">{items.length}</span>
              </button>
              {!isCollapsed && (
                <div className="pb-1">
                  {items.length === 0 && (
                    <div className="px-4 py-0.5 text-[11px] text-stone-400">
                      {s.ns === "lib"
                        ? "Nothing yet. Import a file or adopt a data frame."
                        : s.ns === "env"
                          ? "No data frames in .GlobalEnv"
                          : "Run an analysis to create one."}
                    </div>
                  )}
                  {items.map((d) => (
                    <Item
                      key={d.id}
                      d={d}
                      active={d.id === active}
                      onOpen={() => dispatch({ type: "open", id: d.id })}
                      confirming={confirm === d.id}
                      onAdopt={() =>
                        adopt.mutate(d.name, {
                          onSuccess: (e) => dispatch({ type: "open", id: e.id }),
                        })
                      }
                      onPromote={() => promote.mutate(d.id)}
                      onDelete={() => {
                        if (confirm !== d.id) {
                          setConfirm(d.id);
                          setTimeout(() => setConfirm((c) => (c === d.id ? null : c)), 3000);
                          return;
                        }
                        del.mutate(d.id, { onSuccess: () => dispatch({ type: "close", id: d.id }) });
                        setConfirm(null);
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Item({
  d,
  active,
  onOpen,
  onAdopt,
  onPromote,
  onDelete,
  confirming,
}: {
  d: DatasetEntry;
  active: boolean;
  onOpen: () => void;
  onAdopt: () => void;
  onPromote: () => void;
  onDelete: () => void;
  confirming: boolean;
}) {
  return (
    <div
      className={`group flex cursor-pointer items-center gap-1 py-px pr-1 pl-4 ${active ? "bg-sky-100" : "hover:bg-stone-200/60"}`}
      onClick={onOpen}
      title={[d.description, d.source.path ?? d.source.url ?? "", d.parent ? `derived from ${d.parent}` : ""].filter(Boolean).join("\n")}
    >
      <span className={`min-w-0 flex-1 truncate font-mono ${active ? "font-semibold text-sky-900" : "text-stone-800"}`}>{d.name}</span>
      <span className="shrink-0 font-mono text-[10px] text-stone-500 group-hover:hidden">
        {fmtCompact(d.nrow)}×{d.ncol}
      </span>
      <span className="hidden shrink-0 gap-0.5 group-hover:flex" onClick={(e) => e.stopPropagation()}>
        {d.ns === "env" && (
          <Button size="xs" onClick={onAdopt} title="Copy into Darby's library (enables label editing, survives restarts)">
            adopt
          </Button>
        )}
        {d.ns === "derived" && (
          <Button size="xs" onClick={onPromote} title="Keep in library">
            keep
          </Button>
        )}
        {d.ns !== "env" && (
          <Button size="xs" variant={confirming ? "danger" : "ghost"} onClick={onDelete} title="Remove Darby's copy (never touches the original file)">
            {confirming ? "sure?" : "✕"}
          </Button>
        )}
      </span>
    </div>
  );
}
