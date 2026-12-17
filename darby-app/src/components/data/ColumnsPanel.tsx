import { useState } from "react";
import type { VarProfile } from "../../api/types";
import { Button, KindBadge, inputCls } from "../ui/ui";

/** Show/hide and reorder columns. `selected` null means all, natural order. */
export function ColumnsPanel({
  all,
  vars,
  selected,
  onChange,
}: {
  all: string[];
  vars: VarProfile[] | undefined;
  selected: string[] | null;
  onChange: (cols: string[] | null) => void;
}) {
  const [q, setQ] = useState("");
  const [drag, setDrag] = useState<string | null>(null);
  const shown = selected ?? all;
  const hidden = all.filter((c) => !shown.includes(c));
  const ordered = [...shown, ...hidden];
  const prof = (c: string) => vars?.find((v) => v.name === c);
  const set = (cols: string[]) => {
    const same = cols.length === all.length && cols.every((c, i) => c === all[i]);
    onChange(same ? null : cols);
  };
  const toggle = (c: string) => {
    if (shown.includes(c)) {
      if (shown.length > 1) set(shown.filter((x) => x !== c));
    } else set([...shown, c]);
  };
  const move = (from: string, to: string) => {
    if (from === to || !shown.includes(from)) return;
    const next = shown.filter((c) => c !== from);
    const idx = next.indexOf(to);
    next.splice(idx < 0 ? next.length : idx, 0, from);
    set(next);
  };
  const ql = q.toLowerCase();
  return (
    <div className="flex w-72 flex-col">
      <div className="flex flex-wrap gap-1 border-b border-stone-200 p-1.5">
        <input
          autoFocus
          className={`${inputCls} w-full`}
          placeholder="Find column…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button size="xs" onClick={() => onChange(null)}>
          All / reset
        </Button>
        <Button size="xs" onClick={() => set(shown.filter((c) => c.toLowerCase().includes(ql)))} disabled={!q}>
          Only matching
        </Button>
        <Button
          size="xs"
          onClick={() => set(all.filter((c) => (prof(c)?.n_missing ?? 0) > 0))}
          title="Show only columns with missing values"
        >
          With NAs
        </Button>
        <Button size="xs" onClick={() => set([...shown].sort((a, b) => a.localeCompare(b)))}>
          A→Z
        </Button>
      </div>
      <div className="max-h-[60vh] overflow-auto py-0.5">
        {ordered
          .filter((c) => !ql || c.toLowerCase().includes(ql))
          .map((c) => {
            const p = prof(c);
            const on = shown.includes(c);
            return (
              <div
                key={c}
                draggable={on}
                onDragStart={() => setDrag(c)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => drag && move(drag, c)}
                className={`flex items-center gap-1 px-1.5 text-xs ${on ? "" : "opacity-50"} ${drag === c ? "bg-sky-50" : "hover:bg-stone-50"}`}
              >
                <span className={`w-3 text-stone-400 ${on ? "cursor-grab" : ""}`}>⋮⋮</span>
                <input type="checkbox" checked={on} onChange={() => toggle(c)} />
                <span className="flex-1 truncate font-mono" title={p?.label ?? c}>
                  {c}
                </span>
                {p && <KindBadge kind={p.kind} />}
              </div>
            );
          })}
      </div>
      <div className="border-t border-stone-200 px-1.5 py-0.5 text-[11px] text-stone-500">
        {shown.length} of {all.length} shown · drag to reorder
      </div>
    </div>
  );
}
