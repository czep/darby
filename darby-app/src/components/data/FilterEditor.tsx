import { useId, useState } from "react";
import type { ColumnMeta, Filter, FilterOp, Kind, VarProfile } from "../../api/types";
import { Button, Select, inputCls } from "../ui/ui";

const OP_LABEL: Record<FilterOp, string> = {
  eq: "=",
  ne: "≠",
  lt: "<",
  le: "≤",
  gt: ">",
  ge: "≥",
  between: "between",
  in: "is one of",
  not_in: "is not one of",
  is_na: "is NA",
  not_na: "is not NA",
  contains: "contains",
  not_contains: "doesn't contain",
  starts_with: "starts with",
  ends_with: "ends with",
  regex: "matches regex",
};

export function opsForKind(kind: Kind): FilterOp[] {
  switch (kind) {
    case "continuous":
    case "discrete":
    case "id":
    case "date":
    case "datetime":
      return ["eq", "ne", "gt", "ge", "lt", "le", "between", "in", "not_in", "is_na", "not_na"];
    case "logical":
      return ["eq", "is_na", "not_na"];
    case "labelled":
      return ["eq", "ne", "in", "not_in", "gt", "lt", "between", "is_na", "not_na"];
    default:
      return ["eq", "ne", "in", "not_in", "contains", "not_contains", "starts_with", "ends_with", "regex", "is_na", "not_na"];
  }
}

export function filterText(f: Filter): string {
  const v = Array.isArray(f.value) ? f.value.join(", ") : String(f.value ?? "");
  if (f.op === "is_na" || f.op === "not_na") return `${f.col} ${OP_LABEL[f.op]}`;
  if (f.op === "between") return `${f.col} in [${v}, ${f.value2 ?? ""}]`;
  if (f.op === "in" || f.op === "not_in") return `${f.col} ${OP_LABEL[f.op]} {${v}}`;
  return `${f.col} ${OP_LABEL[f.op]} ${v}`;
}

export function FilterEditor({
  columns,
  vars,
  initial,
  onApply,
  onCancel,
}: {
  columns: ColumnMeta[];
  vars: VarProfile[] | undefined;
  initial?: Partial<Filter>;
  onApply: (f: Filter) => void;
  onCancel: () => void;
}) {
  const listId = useId();
  const [col, setCol] = useState(initial?.col ?? columns[0]?.name ?? "");
  const meta = columns.find((c) => c.name === col);
  const kind: Kind = meta?.kind ?? "text";
  const ops = opsForKind(kind);
  const [op, setOp] = useState<FilterOp>(
    initial?.op && ops.includes(initial.op) ? initial.op : ops[0],
  );
  const [value, setValue] = useState(
    Array.isArray(initial?.value) ? initial.value.join(", ") : initial?.value != null ? String(initial.value) : "",
  );
  const [value2, setValue2] = useState(initial?.value2 != null ? String(initial.value2) : "");

  const suggestions: string[] = (() => {
    if (meta?.labels) return meta.labels.map((l) => String(l.value));
    if (meta?.levels) return meta.levels;
    const p = vars?.find((v) => v.name === col);
    return p?.top.map((t) => t.value) ?? [];
  })();

  const needsValue = op !== "is_na" && op !== "not_na";
  const placeholder =
    kind === "date" ? "YYYY-MM-DD" : kind === "datetime" ? "YYYY-MM-DD HH:MM:SS" : op === "in" || op === "not_in" ? "a, b, c" : "value";

  const apply = () => {
    const f: Filter = { col, op };
    if (needsValue) {
      if (op === "in" || op === "not_in") f.value = value.split(",").map((s) => s.trim()).filter(Boolean);
      else f.value = kind === "logical" ? value.toUpperCase() === "TRUE" : value;
      if (op === "between") f.value2 = value2;
    }
    onApply(f);
  };

  return (
    <div
      className="flex flex-col gap-1.5 p-2"
      onKeyDown={(e) => {
        if (e.key === "Enter") apply();
      }}
    >
      <div className="flex gap-1">
        <Select
          value={col}
          onChange={(c) => {
            setCol(c);
            const k = columns.find((x) => x.name === c)?.kind ?? "text";
            if (!opsForKind(k).includes(op)) setOp(opsForKind(k)[0]);
          }}
          options={columns.map((c) => c.name)}
          className="max-w-[180px]"
        />
        <Select
          value={op}
          onChange={(o) => setOp(o as FilterOp)}
          options={ops.map((o) => ({ value: o, label: OP_LABEL[o] }))}
        />
      </div>
      {needsValue && (
        <div className="flex gap-1">
          {kind === "logical" ? (
            <Select value={value || "TRUE"} onChange={setValue} options={["TRUE", "FALSE"]} />
          ) : (
            <input
              autoFocus
              className={`${inputCls} flex-1 font-mono`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={placeholder}
              list={listId}
            />
          )}
          {op === "between" && (
            <input
              className={`${inputCls} flex-1 font-mono`}
              value={value2}
              onChange={(e) => setValue2(e.target.value)}
              placeholder="upper"
            />
          )}
          <datalist id={listId}>
            {suggestions.slice(0, 200).map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
      )}
      {meta?.labels && (
        <div className="max-h-24 overflow-auto font-mono text-[11px] text-stone-500">
          {meta.labels.map((l) => (
            <button
              key={String(l.value)}
              className="block hover:text-sky-700"
              onClick={() => setValue(String(l.value))}
            >
              {String(l.value)} = {l.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-1">
        <Button size="xs" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="xs" variant="primary" onClick={apply}>
          Apply
        </Button>
      </div>
    </div>
  );
}
