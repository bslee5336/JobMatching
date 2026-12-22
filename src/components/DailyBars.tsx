"use client";

import { useState } from "react";
import { niceMax } from "@/lib/domain/traffic";

type Point = { day: string; n: number };
const W = 640;
const H = 180;
const PAD = { l: 34, r: 6, t: 10, b: 22 };

/** 날짜별 막대 한 계열 (0에서 시작). 막대에 올리거나 키보드로 옮기면 값이 보이고, 같은 값의 표가 함께 있다 */
export function DailyBars({ title, points, labels }: { title: string; points: Point[]; labels: { table: string; day: string; count: string; total: string } }) {
  const [on, setOn] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...points.map((p) => p.n)));
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const slot = iw / points.length;
  const bar = Math.max(1.5, Math.min(24, slot - 2));
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const total = points.reduce((a, p) => a + p.n, 0);
  const every = Math.max(1, Math.ceil(points.length / 6));
  const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  const cur = on === null ? null : points[on];
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-slate-600 tabular-nums">{cur ? `${cur.day} · ${cur.n}` : `${labels.total} ${total}`}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`${title}: ${labels.total} ${total}`} onMouseLeave={() => setOn(null)}>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (max / 4) * i;
          return (
            <g key={i}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className={i === 0 ? "stroke-slate-300" : "stroke-slate-100"} strokeWidth={1} />
              <text x={PAD.l - 6} y={y(v) + 3.5} textAnchor="end" className="fill-slate-500 text-[10px]">
                {v}
              </text>
            </g>
          );
        })}
        {points.map((p, i) => {
          const x = PAD.l + slot * i + (slot - bar) / 2;
          const h = (p.n / max) * ih;
          const r = Math.min(4, bar / 2, h);
          return (
            <g key={p.day} onMouseEnter={() => setOn(i)}>
              {/* 막대보다 넓은 자리 전체가 반응한다 */}
              <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={ih} fill="transparent" />
              {h > 0 && <path d={`M${x},${PAD.t + ih} V${y(p.n) + r} Q${x},${y(p.n)} ${x + r},${y(p.n)} H${x + bar - r} Q${x + bar},${y(p.n)} ${x + bar},${y(p.n) + r} V${PAD.t + ih} Z`} className={on === i ? "fill-brand-800" : "fill-brand-500"} />}
              {i % every === 0 && (
                <text x={PAD.l + slot * i + slot / 2} y={H - 6} textAnchor="middle" className="fill-slate-500 text-[10px]">
                  {short(p.day)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <details className="mt-2 text-xs text-slate-600">
        <summary className="cursor-pointer">{labels.table}</summary>
        <table className="mt-2 w-full max-w-xs tabular-nums">
          <thead className="text-left text-slate-500">
            <tr>
              <th className="py-1 font-medium">{labels.day}</th>
              <th className="py-1 text-right font-medium">{labels.count}</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.day} className="border-t">
                <td className="py-1">{p.day}</td>
                <td className="py-1 text-right">{p.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
