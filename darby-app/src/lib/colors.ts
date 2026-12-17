import { hcl } from "d3-color";
import { interpolateViridis } from "d3-scale-chromatic";
import type { Kind } from "../api/types";

/** ggplot2's default discrete hue palette (as used by the original minimap). */
export function hues(n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const h = 15 + (360 * i) / n;
    out.push(hcl(h, 100, 65).formatHex());
  }
  return out;
}

export const sequential = (t: number) => interpolateViridis(0.05 + 0.9 * t);

export const KIND_COLOR: Record<Kind, string> = {
  continuous: "bg-sky-100 text-sky-800",
  discrete: "bg-cyan-100 text-cyan-800",
  id: "bg-stone-200 text-stone-700",
  categorical: "bg-amber-100 text-amber-800",
  text: "bg-orange-100 text-orange-800",
  logical: "bg-violet-100 text-violet-800",
  date: "bg-emerald-100 text-emerald-800",
  datetime: "bg-emerald-100 text-emerald-800",
  labelled: "bg-rose-100 text-rose-800",
  other: "bg-stone-100 text-stone-600",
};

// Plot ink colours
export const INK = {
  bar: "#5b7fa6",
  barHover: "#2f557f",
  clump: "#c2410c",
  muted: "#a8a29e",
  na: "#d6d3d1",
  axis: "#a8a29e",
  text: "#57534e",
};
