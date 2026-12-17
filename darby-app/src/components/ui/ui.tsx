import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import type { Flag, Kind } from "../../api/types";
import { KIND_COLOR } from "../../lib/colors";
import { KIND_LABEL, KIND_TITLE } from "../../lib/format";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost" | "danger";
  size?: "xs" | "sm";
  active?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export function Button({
  variant = "default",
  size = "sm",
  active,
  className = "",
  ref,
  ...rest
}: BtnProps) {
  const base =
    "inline-flex items-center gap-1 rounded-sm border whitespace-nowrap select-none disabled:opacity-40 disabled:cursor-not-allowed";
  const sz = size === "xs" ? "px-1 py-0 text-[11px] leading-4" : "px-1.5 py-0.5 text-xs leading-4";
  const v = {
    default: active
      ? "border-stone-500 bg-stone-700 text-white"
      : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100",
    primary: "border-sky-700 bg-sky-700 text-white hover:bg-sky-800",
    ghost: active
      ? "border-transparent bg-stone-200 text-stone-900"
      : "border-transparent text-stone-600 hover:bg-stone-200 hover:text-stone-900",
    danger: "border-red-300 bg-white text-red-700 hover:bg-red-50",
  }[variant];
  return <button ref={ref} type="button" className={`${base} ${sz} ${v} ${className}`} {...rest} />;
}

export function KindBadge({ kind }: { kind: Kind }) {
  return (
    <span
      title={KIND_TITLE[kind]}
      className={`inline-block rounded-sm px-1 font-mono text-[10px] leading-4 ${KIND_COLOR[kind]}`}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}

export function FlagIcon({ flag }: { flag: Flag }) {
  return (
    <span
      title={flag.message}
      className={`inline-block h-2 w-2 rounded-full ${flag.severity === "warn" ? "bg-amber-500" : "bg-sky-400"}`}
    />
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-2 text-xs text-stone-500">
      <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-stone-300 border-t-sky-600" />
      {label ?? "Loading…"}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div className="m-1 rounded-sm border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-800">
      {msg}
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="xs"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? "Copied" : label}
    </Button>
  );
}

export function CodeBlock({ code, className = "" }: { code: string; className?: string }) {
  return (
    <pre
      className={`overflow-auto rounded-sm bg-stone-900 px-2 py-1.5 font-mono text-[11.5px] leading-[1.45] text-stone-100 ${className}`}
    >
      {code.split("\n").map((line, i) => (
        <div key={i} className={line.trimStart().startsWith("#") ? "text-stone-400" : undefined}>
          {line || " "}
        </div>
      ))}
    </pre>
  );
}

/** Close a floating element on outside click or Escape. */
export function useDismiss<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const t = setTimeout(() => document.addEventListener("mousedown", onDown));
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  return ref;
}

/** A button that toggles a dropdown panel anchored below it. */
export function Popover({
  trigger,
  children,
  align = "left",
  open: controlled,
  onOpenChange,
  width,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "left" | "right";
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  width?: number;
}) {
  const [inner, setInner] = useState(false);
  const open = controlled ?? inner;
  const setOpen = (o: boolean) => {
    setInner(o);
    onOpenChange?.(o);
  };
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div className="relative inline-block" ref={ref}>
      {trigger({ open, toggle: () => setOpen(!open) })}
      {open && (
        <div
          className={`absolute top-full z-40 mt-0.5 rounded-sm border border-stone-300 bg-white shadow-lg ${align === "right" ? "right-0" : "left-0"}`}
          style={width ? { width } : undefined}
        >
          {typeof children === "function" ? children(() => setOpen(false)) : children}
        </div>
      )}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-stone-900/30 pt-[4vh]">
      <div
        className={`flex max-h-[92vh] flex-col rounded-sm border border-stone-300 bg-white shadow-2xl ${wide ? "w-[min(1200px,96vw)]" : "w-[min(640px,96vw)]"}`}
      >
        <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-2 py-1">
          <h2 className="text-sm font-semibold text-stone-800">{title}</h2>
          <Button variant="ghost" size="xs" onClick={onClose}>
            ✕
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-stone-600">
      <span className="shrink-0">{label}</span>
      {children}
    </label>
  );
}

export const inputCls =
  "rounded-sm border border-stone-300 bg-white px-1 py-0.5 text-xs text-stone-800 outline-none focus:border-sky-600";

export function Select({
  value,
  onChange,
  options,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  className?: string;
}) {
  return (
    <select
      className={`${inputCls} ${className}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => {
        const v = typeof o === "string" ? o : o.value;
        const l = typeof o === "string" ? o : o.label;
        return (
          <option key={v} value={v}>
            {l}
          </option>
        );
      })}
    </select>
  );
}


//
// Tooltip
//

export interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

/** A lightweight cursor-following tooltip rendered in a portal. */
export function Tooltip({ tip }: { tip: TipState | null }) {
  if (!tip) return null;
  const left = Math.min(tip.x + 12, window.innerWidth - 260);
  const top = tip.y + 14 > window.innerHeight - 80 ? tip.y - 60 : tip.y + 14;
  return createPortal(
    <div
      className="pointer-events-none fixed z-[60] max-w-[250px] rounded-sm border border-stone-700 bg-stone-800 px-1.5 py-1 text-[11px] leading-snug text-stone-50 shadow"
      style={{ left, top }}
    >
      {tip.content}
    </div>,
    document.body,
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: ReactNode }[];
}) {
  return (
    <div className="flex items-end gap-0.5">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          onClick={() => onChange(it.value)}
          className={`rounded-t-sm border border-b-0 px-2 py-0.5 text-xs ${
            value === it.value
              ? "border-stone-300 bg-white font-medium text-stone-900"
              : "border-transparent text-stone-500 hover:text-stone-800"
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
