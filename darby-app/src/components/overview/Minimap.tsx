import { useMemo, useState } from "react";
import { useMinimap } from "../../api/hooks";
import type { MinimapSegment, MinimapVar } from "../../api/types";
import { hues, sequential, INK } from "../../lib/colors";
import { fmtInt, fmtPct } from "../../lib/format";
import { useWidth } from "../../lib/hooks";
import { useDispatch } from "../../state/app-state";
import { ErrorBox, Spinner, Tooltip, type TipState } from "../ui/ui";

const HEADER_H = 96;
const MAP_H = 460;

/**
 * A top-down view of every variable at once: each column stacks the
 * variable's values with heights proportional to their counts. Binned
 * numerics use a sequential palette with spikes highlighted in orange; NAs
 * are hatched at the bottom.
 */
export function MinimapView({ id, version }: { id: string; version: string | number }) {
  const q = useMinimap(id, version);
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const [tip, setTip] = useState<TipState | null>(null);
  const dispatch = useDispatch();

  const layout = useMemo(() => {
    if (!q.data) return null;
    const vars = q.data.vars;
    const colW = Math.max(16, Math.min(64, Math.floor((width - 8) / Math.max(vars.length, 1))));
    return { vars, colW, total: q.data.n };
  }, [q.data, width]);

  if (q.isPending) return <Spinner label="Tabulating every variable…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (!layout) return null;
  const { vars, colW, total } = layout;
  const svgW = vars.length * colW + 4;

  return (
    <div ref={ref} className="overflow-x-auto p-1">
      <svg width={svgW} height={HEADER_H + MAP_H + 4} className="block select-none">
        <defs>
          <pattern id="mm-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" fill="#f5f5f4" />
            <line x1="0" y1="0" x2="0" y2="4" stroke="#a8a29e" strokeWidth="1.5" />
          </pattern>
        </defs>
        {vars.map((v, i) => (
          <g key={v.name} transform={`translate(${i * colW + 2},0)`}>
            <g
              className="cursor-pointer"
              onClick={() => dispatch({ type: "variable", id, variable: v.name })}
            >
              <rect width={colW} height={HEADER_H} fill="transparent" />
              <text
                transform={`translate(${colW / 2 + 3},${HEADER_H - 4}) rotate(-60)`}
                fontSize={11}
                fontFamily="ui-monospace, monospace"
                fill="#292524"
                className="hover:fill-sky-700"
              >
                {v.name.length > 16 ? v.name.slice(0, 15) + "…" : v.name}
              </text>
            </g>
            <VarColumn
              v={v}
              x={0}
              y={HEADER_H}
              w={colW}
              h={MAP_H}
              total={total}
              onTip={setTip}
              onClick={() => dispatch({ type: "variable", id, variable: v.name })}
            />
          </g>
        ))}
      </svg>
      <div className="flex gap-3 px-1 pt-1 text-[11px] text-stone-500">
        <span>Each column is one variable; segment height ∝ count. Hover for values, click for details.</span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-3" style={{ background: sequential(0.5) }} /> binned
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-3" style={{ background: INK.clump }} /> spike
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-3 bg-stone-300" /> other values
        </span>
        <span className="flex items-center gap-1">
          <svg width="12" height="8">
            <rect width="12" height="8" fill="url(#mm-hatch)" />
          </svg>
          NA
        </span>
      </div>
      <Tooltip tip={tip} />
    </div>
  );
}

function VarColumn({
  v,
  x,
  y,
  w,
  h,
  total,
  onTip,
  onClick,
}: {
  v: MinimapVar;
  x: number;
  y: number;
  w: number;
  h: number;
  total: number;
  onTip: (t: TipState | null) => void;
  onClick: () => void;
}) {
  const valueSegs = v.segments.filter((s) => s.t === "v").length;
  const palette = useMemo(() => hues(Math.max(valueSegs, 1)), [valueSegs]);
  const sum = v.segments.reduce((a, s) => a + s.n, 0) || 1;
  // precompute each segment's offset and its index among value segments
  const tops: number[] = [];
  const valueIdx: number[] = [];
  v.segments.reduce(
    (acc, s) => {
      tops.push(acc.y);
      valueIdx.push(acc.vi);
      return { y: acc.y + (s.n / sum) * h, vi: acc.vi + (s.t === "v" ? 1 : 0) };
    },
    { y, vi: 0 },
  );
  const fill = (s: MinimapSegment, i: number) => {
    switch (s.t) {
      case "v":
        return palette[valueIdx[i] % palette.length];
      case "b":
        return sequential(s.q ?? 0.5);
      case "c":
        return INK.clump;
      case "o":
        return "#d6d3d1";
      case "na":
        return "url(#mm-hatch)";
    }
  };
  return (
    <g onClick={onClick} className="cursor-pointer">
      {v.segments.map((s, i) => {
        const sh = (s.n / sum) * h;
        return (
          <rect
            key={i}
            x={x}
            y={tops[i]}
            width={w - 1}
            height={Math.max(sh, 0.3)}
            fill={fill(s, i)}
            stroke={s.t === "c" ? "#7c2d12" : sh > 3 ? "#fff" : "none"}
            strokeWidth={s.t === "c" ? 0.8 : 0.5}
            onMouseMove={(e) =>
              onTip({
                x: e.clientX,
                y: e.clientY,
                content: (
                  <>
                    <div className="font-mono font-semibold">{v.name}</div>
                    <div className="font-mono">
                      {s.t === "c" ? "spike: " : ""}
                      {s.label}
                    </div>
                    <div>
                      n = {fmtInt(s.n)} ({fmtPct(s.n / total)})
                    </div>
                    <div className="text-stone-400">{fmtInt(v.n_distinct)} distinct values</div>
                  </>
                ),
              })
            }
            onMouseLeave={() => onTip(null)}
          />
        );
      })}
    </g>
  );
}
