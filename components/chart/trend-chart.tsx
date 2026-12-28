"use client";

import { useEffect, useRef, useState } from "react";

export interface Series {
  label: string;
  values: number[];
  color: 1 | 2;
}

interface Props {
  /** What the chart shows, for people who cannot see it. */
  label: string;
  kind: "line" | "bar";
  /** Short text under each point, and its full name in the tooltip. */
  points: { short: string; name: string }[];
  series: Series[];
  /** Exact amount in the tooltip. */
  format: (n: number) => string;
  /** Short amount along the axis. */
  tick: (n: number) => string;
  height?: number;
}

const TOP = 12;
const RIGHT = 12;
const BOTTOM = 30;
const STEPS = 4;
const BAR = 24;
const GAP = 2;
const LETTER = 6.6;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round axis values that cover the data and always include zero. */
function ticksFor(values: number[]) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const rough = (high - low || 1) / STEPS;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  const from = Math.floor(low / step);
  const to = Math.max(Math.ceil(high / step), from + 1);
  return Array.from({ length: to - from + 1 }, (_, i) => (from + i) * step);
}

/** Column with a rounded data end and a square foot on the zero line. */
function column(x: number, zero: number, end: number, width: number) {
  const r = Math.min(4, width / 2, Math.abs(zero - end));
  const back = end <= zero ? r : -r;
  return `M${x},${zero}V${end + back}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end + back}V${zero}Z`;
}

/** Amounts over time as lines or columns, with a tooltip for pointer and arrow keys. */
export function TrendChart({ label, kind, points, series, format, tick, height = 256 }: Props) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);

  const ticks = ticksFor(series.flatMap((s) => s.values));
  const left = Math.ceil(Math.max(...ticks.map((t) => tick(t).length)) * LETTER) + 12;
  const plot = Math.max(width - left - RIGHT, 1);
  const band = plot / points.length;
  const floor = height - BOTTOM;
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const y = (v: number) => floor - ((v - low) / (high - low)) * (floor - TOP);
  const x = (i: number) => left + band * (i + 0.5);
  const every = Math.ceil((Math.max(...points.map((p) => p.short.length)) * LETTER + 10) / band);
  const bar = Math.max(Math.min(BAR, (band * 0.72 - GAP * (series.length - 1)) / series.length), 2);

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const from = e.currentTarget.getBoundingClientRect().left;
    setAt(Math.min(points.length - 1, Math.max(0, Math.floor((e.clientX - from - left) / band))));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = points.length - 1;
    const to = e.key === "ArrowRight" ? (at === null ? 0 : Math.min(at + 1, last)) : e.key === "ArrowLeft" ? (at === null ? last : Math.max(at - 1, 0)) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (to === null) { if (e.key === "Escape") setAt(null); return; }
    e.preventDefault();
    setAt(to);
  };

  return (
    <>
      {series.length > 1 && (
        <ul className="legend">
          {series.map((s) => <li key={s.label}><span className="legend-key" data-kind={kind} style={{ background: `var(--series-${s.color})` }} />{s.label}</li>)}
        </ul>
      )}
      <div ref={box} className="chart" style={{ height }} role="group" tabIndex={0} aria-label={`${label}. Press the left or right arrow to read the figures.`} onKeyDown={onKeyDown} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}>
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {at !== null && kind === "bar" && <rect className="chart-band" x={left + band * at} y={TOP} width={band} height={floor - TOP} />}
            {ticks.map((t) => (
              <g key={t}>
                <line className={t === 0 ? "chart-zero" : "chart-grid"} x1={left} x2={width - RIGHT} y1={Math.round(y(t)) + 0.5} y2={Math.round(y(t)) + 0.5} />
                <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end">{tick(t)}</text>
              </g>
            ))}
            {points.map((p, i) => i % every === 0 && <text key={i} x={x(i)} y={height - 9} textAnchor="middle">{p.short}</text>)}
            {at !== null && kind === "line" && <line className="chart-at" x1={x(at)} x2={x(at)} y1={TOP} y2={floor} />}
            {kind === "bar"
              ? series.map((s, n) => s.values.map((v, i) => v !== 0 && <path key={`${n}-${i}`} d={column(x(i) - (bar * series.length + GAP * (series.length - 1)) / 2 + n * (bar + GAP), y(0), y(v), bar)} fill={`var(--series-${s.color})`} />))
              : [...series].reverse().map((s) => (
                <g key={s.label}>
                  <polyline points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={`var(--series-${s.color})`} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  <circle className="chart-dot" cx={x(at ?? points.length - 1)} cy={y(s.values[at ?? points.length - 1])} r={5} fill={`var(--series-${s.color})`} />
                </g>
              ))}
          </svg>
        )}
        {at !== null && width > 0 && (
          <div className="chart-tip" role="status" style={x(at) > width / 2 ? { right: width - x(at) + 14 } : { left: x(at) + 14 }}>
            <p>{points[at].name}</p>
            {series.map((s) => (
              <p key={s.label}>{series.length > 1 && <span className="legend-key" data-kind={kind} style={{ background: `var(--series-${s.color})` }} />}<strong>{format(s.values[at])}</strong><span>{s.label}</span></p>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
