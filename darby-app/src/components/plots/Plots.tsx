import { useState } from "react";
import { scaleBand, scaleLinear, scaleSymlog, scaleUtc } from "d3-scale";
import type { BoxStats, PlotSpec } from "../../api/types";
import { INK } from "../../lib/colors";
import { fmtCompact, fmtInt, fmtNum, fmtPct } from "../../lib/format";
import { Tooltip, type TipState } from "../ui/ui";

type Size = "spark" | "detail";

interface PlotProps {
  spec: PlotSpec;
  width: number;
  height: number;
  size: Size;
  onSelect?: (sel: PlotSelection) => void;
  logY?: boolean;
}

/** A click on a plot mark: a single value or a numeric/time range. */
export type PlotSelection =
  | { kind: "value"; value: string }
  | { kind: "range"; lo: number | string; hi: number | string };

export function Plot(props: PlotProps) {
  const { spec } = props;
  switch (spec.type) {
    case "hist":
      return <Histogram {...props} spec={spec} />;
    case "bars":
      return props.size === "spark" ? (
        <SparkBars {...props} spec={spec} />
      ) : (
        <HBars {...props} spec={spec} />
      );
    case "time":
      return <TimeCounts {...props} spec={spec} />;
    default:
      return <div className="text-[10px] text-stone-400">–</div>;
  }
}

function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);
  return {
    tip,
    show: (e: React.MouseEvent, content: React.ReactNode) =>
      setTip({ x: e.clientX, y: e.clientY, content }),
    hide: () => setTip(null),
  };
}

const M_DETAIL = { top: 8, right: 12, bottom: 22, left: 44 };
const M_SPARK = { top: 1, right: 1, bottom: 1, left: 1 };


//
// Histogram
//

function Histogram({
  spec,
  width,
  height,
  size,
  onSelect,
  logY,
}: PlotProps & { spec: Extract<PlotSpec, { type: "hist" }> }) {
  const { tip, show, hide } = useTip();
  const m = size === "spark" ? M_SPARK : M_DETAIL;
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  const bins = spec.bins;
  if (!bins.length) return null;
  const x0 = bins[0].x0;
  const x1 = bins[bins.length - 1].x1;
  const x = scaleLinear()
    .domain(x0 === x1 ? [x0 - 0.5, x1 + 0.5] : [x0, x1])
    .range([0, iw]);
  const maxN = Math.max(...bins.map((b) => b.n), 1);
  const y = (logY ? scaleSymlog().constant(1) : scaleLinear()).domain([0, maxN]).range([ih, 0]).nice();
  const total = spec.n || 1;
  const clumpMax = Math.max(...spec.clumps.map((c) => c.n), 1);

  return (
    <>
      <svg width={width} height={height} className="block overflow-visible">
        <g transform={`translate(${m.left},${m.top})`}>
          {size === "detail" && <YAxis y={y} width={iw} log={logY} />}
          {bins.map((b, i) => {
            const bx = x(b.x0);
            const bw = Math.max(x(b.x1) - x(b.x0) - (iw / bins.length > 4 ? 1 : 0), 0.5);
            return (
              <rect
                key={i}
                x={bx}
                y={y(b.n)}
                width={bw}
                height={Math.max(ih - y(b.n), b.n > 0 ? 0.5 : 0)}
                fill={INK.bar}
                className={onSelect ? "cursor-pointer hover:fill-[#2f557f]" : "hover:fill-[#2f557f]"}
                onMouseMove={(e) =>
                  show(
                    e,
                    <>
                      <div className="font-mono">
                        [{fmtNum(b.x0)}, {fmtNum(b.x1)})
                      </div>
                      <div>
                        n = {fmtInt(b.n)} ({fmtPct(b.n / total)})
                      </div>
                    </>,
                  )
                }
                onMouseLeave={hide}
                onClick={() => onSelect?.({ kind: "range", lo: b.x0, hi: b.x1 })}
              />
            );
          })}
          {/* invisible full-height hit areas make thin spark bins hoverable */}
          {size === "spark" &&
            bins.map((b, i) => (
              <rect
                key={`h${i}`}
                x={x(b.x0)}
                y={0}
                width={Math.max(x(b.x1) - x(b.x0), 1)}
                height={ih}
                fill="transparent"
                onMouseMove={(e) =>
                  show(
                    e,
                    <>
                      <div className="font-mono">
                        [{fmtNum(b.x0)}, {fmtNum(b.x1)})
                      </div>
                      <div>
                        n = {fmtInt(b.n)} ({fmtPct(b.n / total)})
                      </div>
                    </>,
                  )
                }
                onMouseLeave={hide}
              />
            ))}
          {spec.clumps.map((c, i) => {
            const cx = x(c.x);
            const h = size === "spark" ? 4 : 6 + 10 * (c.n / clumpMax);
            return (
              <g
                key={`c${i}`}
                onMouseMove={(e) =>
                  show(
                    e,
                    <>
                      <div className="text-orange-300">Spike at {fmtNum(c.x)}</div>
                      <div>
                        n = {fmtInt(c.n)} ({fmtPct(c.n / total)})
                      </div>
                    </>,
                  )
                }
                onMouseLeave={hide}
                onClick={() => onSelect?.({ kind: "value", value: String(c.x) })}
                className={onSelect ? "cursor-pointer" : undefined}
              >
                <line x1={cx} x2={cx} y1={0} y2={h} stroke={INK.clump} strokeWidth={size === "spark" ? 1.5 : 2} />
                <circle cx={cx} cy={0} r={size === "spark" ? 1.5 : 3} fill={INK.clump} />
              </g>
            );
          })}
          {size === "detail" && <XAxisLinear x={x} height={ih} label={spec.x_label} />}
        </g>
      </svg>
      <Tooltip tip={tip} />
    </>
  );
}


//
// Bar plots
//

function SparkBars({
  spec,
  width,
  height,
}: PlotProps & { spec: Extract<PlotSpec, { type: "bars" }> }) {
  const { tip, show, hide } = useTip();
  const items = [...spec.bars];
  const total = spec.n || 1;
  const hasOther = spec.other_k > 0;
  const n = items.length + (hasOther ? 1 : 0);
  const x = scaleBand<number>()
    .domain([...Array(n).keys()])
    .range([0, width])
    .paddingInner(n > 20 ? 0.05 : 0.15);
  const maxN = Math.max(...items.map((b) => b.n), hasOther ? spec.other_n : 0, 1);
  const y = scaleLinear().domain([0, maxN]).range([height - 1, 1]);
  return (
    <>
      <svg width={width} height={height} className="block">
        {items.map((b, i) => (
          <rect
            key={i}
            x={x(i)}
            y={y(b.n)}
            width={x.bandwidth()}
            height={Math.max(height - 1 - y(b.n), 0.5)}
            fill={INK.bar}
            className="hover:fill-[#2f557f]"
            onMouseMove={(e) =>
              show(
                e,
                <>
                  <div className="font-mono">{b.label}</div>
                  <div>
                    n = {fmtInt(b.n)} ({fmtPct(b.n / total)})
                  </div>
                </>,
              )
            }
            onMouseLeave={hide}
          />
        ))}
        {hasOther && (
          <rect
            x={x(n - 1)}
            y={y(spec.other_n)}
            width={x.bandwidth()}
            height={Math.max(height - 1 - y(spec.other_n), 0.5)}
            fill={INK.muted}
            onMouseMove={(e) =>
              show(
                e,
                <>
                  <div>{fmtInt(spec.other_k)} other values</div>
                  <div>
                    n = {fmtInt(spec.other_n)} ({fmtPct(spec.other_n / total)})
                  </div>
                </>,
              )
            }
            onMouseLeave={hide}
          />
        )}
      </svg>
      <Tooltip tip={tip} />
    </>
  );
}

function HBars({
  spec,
  width,
  onSelect,
}: PlotProps & { spec: Extract<PlotSpec, { type: "bars" }> }) {
  const total = spec.n || 1;
  const rows = [...spec.bars];
  const maxN = Math.max(...rows.map((b) => b.n), spec.other_k ? spec.other_n : 0, 1);
  const labelW = Math.min(
    220,
    Math.max(40, ...rows.map((r) => Math.min(r.label.length, 34) * 6.4 + 8)),
  );
  const barW = Math.max(width - labelW - 110, 60);
  const row = (label: string, n: number, muted: boolean, key: string, value?: string) => (
    <div
      key={key}
      className={`group flex h-[17px] items-center text-[11px] ${value !== undefined && onSelect ? "cursor-pointer hover:bg-sky-50" : ""}`}
      onClick={() => value !== undefined && onSelect?.({ kind: "value", value })}
      title={value !== undefined && onSelect ? "Click to view these rows" : undefined}
    >
      <div className="truncate pr-1.5 text-right font-mono text-stone-700" style={{ width: labelW }} title={label}>
        {label}
      </div>
      <div style={{ width: barW }} className="relative h-[12px]">
        <div
          className={`h-full ${muted ? "bg-stone-300" : "bg-[#5b7fa6] group-hover:bg-[#2f557f]"}`}
          style={{ width: `${(100 * n) / maxN}%`, minWidth: n > 0 ? 1 : 0 }}
        />
      </div>
      <div className="w-[56px] pl-1.5 text-right font-mono tabular-nums text-stone-700">{fmtInt(n)}</div>
      <div className="w-[46px] text-right font-mono tabular-nums text-stone-500">{fmtPct(n / total)}</div>
    </div>
  );
  return (
    <div style={{ width }}>
      {rows.map((b, i) => row(b.label, b.n, false, String(i), b.label))}
      {spec.other_k > 0 && row(`(${fmtInt(spec.other_k)} others)`, spec.other_n, true, "other")}
      {spec.n_missing > 0 && row("NA", spec.n_missing, true, "na")}
    </div>
  );
}


//
// Time
//

function parseT(t: string): Date {
  return new Date(t.length === 10 ? `${t}T00:00:00Z` : `${t}Z`);
}

const UNIT_MS: Record<string, number> = {
  hour: 3600e3,
  day: 86400e3,
  week: 7 * 86400e3,
  month: 30.44 * 86400e3,
  quarter: 91.3 * 86400e3,
  year: 365.25 * 86400e3,
};

function TimeCounts({
  spec,
  width,
  height,
  size,
  onSelect,
}: PlotProps & { spec: Extract<PlotSpec, { type: "time" }> }) {
  const { tip, show, hide } = useTip();
  const m = size === "spark" ? M_SPARK : M_DETAIL;
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  const pts = spec.bins.map((b) => ({ t: parseT(b.t), n: b.n, raw: b.t }));
  if (!pts.length) return null;
  const step = UNIT_MS[spec.unit] ?? 86400e3;
  const x = scaleUtc()
    .domain([pts[0].t, new Date(pts[pts.length - 1].t.getTime() + step)])
    .range([0, iw]);
  const maxN = Math.max(...pts.map((p) => p.n), 1);
  const y = scaleLinear().domain([0, maxN]).range([ih, 0]).nice();
  const total = spec.n || 1;
  const bw = Math.max(x(new Date(pts[0].t.getTime() + step)) - x(pts[0].t), 0.5);
  return (
    <>
      <svg width={width} height={height} className="block overflow-visible">
        <g transform={`translate(${m.left},${m.top})`}>
          {size === "detail" && <YAxis y={y} width={iw} />}
          {pts.map((p, i) => (
            <rect
              key={i}
              x={x(p.t)}
              y={y(p.n)}
              width={Math.max(bw - (bw > 4 ? 1 : 0), 0.5)}
              height={Math.max(ih - y(p.n), 0.5)}
              fill={INK.bar}
              className={`hover:fill-[#2f557f] ${onSelect ? "cursor-pointer" : ""}`}
              onMouseMove={(e) =>
                show(
                  e,
                  <>
                    <div className="font-mono">
                      {spec.unit} of {p.raw.replace("T", " ")}
                    </div>
                    <div>
                      n = {fmtInt(p.n)} ({fmtPct(p.n / total)})
                    </div>
                  </>,
                )
              }
              onMouseLeave={hide}
              onClick={() => {
                const end = new Date(p.t.getTime() + step);
                const iso = (d: Date) =>
                  spec.unit === "hour"
                    ? d.toISOString().slice(0, 19).replace("T", " ")
                    : d.toISOString().slice(0, 10);
                onSelect?.({ kind: "range", lo: iso(p.t), hi: iso(end) });
              }}
            />
          ))}
          {size === "detail" && (
            <g transform={`translate(0,${ih})`}>
              <line x1={0} x2={iw} stroke={INK.axis} />
              {x.ticks(Math.max(2, Math.floor(iw / 90))).map((t, i) => (
                <g key={i} transform={`translate(${x(t)},0)`}>
                  <line y2={4} stroke={INK.axis} />
                  <text y={15} textAnchor="middle" fontSize={10} fill={INK.text}>
                    {x.tickFormat()(t)}
                  </text>
                </g>
              ))}
            </g>
          )}
        </g>
      </svg>
      <Tooltip tip={tip} />
    </>
  );
}


//
// ECDF & Box plots
//

export function Ecdf({
  points,
  width,
  height,
}: {
  points: { x: number; p: number }[];
  width: number;
  height: number;
}) {
  const { tip, show, hide } = useTip();
  const m = M_DETAIL;
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  const xs = points.map((p) => p.x);
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const x = scaleLinear()
    .domain(lo === hi ? [lo - 1, hi + 1] : [lo, hi])
    .range([0, iw]);
  const y = scaleLinear().domain([0, 1]).range([ih, 0]);
  let d = "";
  points.forEach((p, i) => {
    const px = x(p.x);
    const py = y(p.p);
    d += i === 0 ? `M${px},${py}` : `H${px}V${py}`;
  });
  return (
    <>
      <svg
        width={width}
        height={height}
        className="block"
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const xv = x.invert(e.clientX - r.left - m.left);
          let best = points[0];
          for (const p of points) if (p.x <= xv) best = p;
          show(
            e,
            <div className="font-mono">
              P(X ≤ {fmtNum(best.x)}) = {fmtPct(best.p)}
            </div>,
          );
        }}
        onMouseLeave={hide}
      >
        <g transform={`translate(${m.left},${m.top})`}>
          {[0.25, 0.5, 0.75].map((q) => (
            <line key={q} x1={0} x2={iw} y1={y(q)} y2={y(q)} stroke="#e7e5e4" />
          ))}
          <path d={d} fill="none" stroke={INK.barHover} strokeWidth={1.5} />
          <g>
            {[0, 0.25, 0.5, 0.75, 1].map((q) => (
              <text key={q} x={-4} y={y(q) + 3} textAnchor="end" fontSize={10} fill={INK.text}>
                {q * 100}%
              </text>
            ))}
          </g>
          <XAxisLinear x={x} height={ih} />
        </g>
      </svg>
      <Tooltip tip={tip} />
    </>
  );
}

export function BoxStrip({ box, width }: { box: BoxStats; width: number }) {
  const m = M_DETAIL;
  const iw = width - m.left - m.right;
  const x = scaleLinear()
    .domain(box.min === box.max ? [box.min - 1, box.max + 1] : [box.min, box.max])
    .range([0, iw]);
  const h = 30;
  return (
    <svg width={width} height={h + 20} className="block">
      <g transform={`translate(${m.left},6)`}>
        <line x1={x(box.lo)} x2={x(box.q1)} y1={h / 2} y2={h / 2} stroke={INK.text} />
        <line x1={x(box.q3)} x2={x(box.hi)} y1={h / 2} y2={h / 2} stroke={INK.text} />
        <line x1={x(box.lo)} x2={x(box.lo)} y1={h / 4} y2={(3 * h) / 4} stroke={INK.text} />
        <line x1={x(box.hi)} x2={x(box.hi)} y1={h / 4} y2={(3 * h) / 4} stroke={INK.text} />
        <rect
          x={x(box.q1)}
          y={4}
          width={Math.max(x(box.q3) - x(box.q1), 1)}
          height={h - 8}
          fill="#dbe7f3"
          stroke={INK.barHover}
        />
        <line x1={x(box.median)} x2={x(box.median)} y1={4} y2={h - 4} stroke={INK.barHover} strokeWidth={2} />
        <path
          d={`M${x(box.mean)},${h / 2 - 4}l4,4l-4,4l-4,-4z`}
          fill={INK.clump}
        >
          <title>mean {fmtNum(box.mean)}</title>
        </path>
        {box.min < box.lo && <circle cx={x(box.min)} cy={h / 2} r={2} fill="none" stroke={INK.text} />}
        {box.max > box.hi && <circle cx={x(box.max)} cy={h / 2} r={2} fill="none" stroke={INK.text} />}
        <XAxisLinear x={x} height={h} />
      </g>
    </svg>
  );
}


//
// Axes
//

function YAxis({
  y,
  width,
  log,
}: {
  y: ReturnType<typeof scaleLinear<number, number>> | ReturnType<typeof scaleSymlog<number, number>>;
  width: number;
  log?: boolean;
}) {
  const max = y.domain()[1];
  const ticks = log
    ? [0, 1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7].filter((t) => t <= max)
    : y.ticks(3);
  return (
    <g>
      {ticks.map((t) => (
        <g key={t} transform={`translate(0,${y(t)})`}>
          <line x1={0} x2={width} stroke="#f0eeec" />
          <text x={-4} y={3} textAnchor="end" fontSize={10} fill={INK.text}>
            {fmtCompact(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

function XAxisLinear({
  x,
  height,
  label,
}: {
  x: ReturnType<typeof scaleLinear<number, number>>;
  height: number;
  label?: string;
}) {
  const [a, b] = x.range();
  const ticks = x.ticks(Math.max(2, Math.floor((b - a) / 70)));
  return (
    <g transform={`translate(0,${height})`}>
      <line x1={a} x2={b} stroke={INK.axis} />
      {ticks.map((t) => (
        <g key={t} transform={`translate(${x(t)},0)`}>
          <line y2={4} stroke={INK.axis} />
          <text y={15} textAnchor="middle" fontSize={10} fill={INK.text}>
            {fmtCompact(t)}
          </text>
        </g>
      ))}
      {label && (
        <text x={b} y={-3} textAnchor="end" fontSize={10} fill={INK.muted}>
          {label}
        </text>
      )}
    </g>
  );
}
