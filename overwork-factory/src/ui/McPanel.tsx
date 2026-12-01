import { useEffect, useRef, useState } from 'react';
import { POLICIES, POLICY_IDS, PRESET_IDS, PRESETS, SWEEP_STAFFING, type McSummary, type PolicyId, type PresetId } from '../sim/index';
import type { McMessage, McRequest } from '../workers/mc.worker';
import { money } from './SplitView';

/** Categorical slots 1–3 of the validated palette (dark steps), fixed per policy. */
export const POLICY_COLOR: Record<PolicyId, string> = { legal: '#338ced', unpaid: '#e76624', bonus: '#00a888' };
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

interface ChartProps {
  title: string;
  points: McSummary[];
  value: (s: McSummary) => number;
  fmt: (v: number) => string;
  /** Mark each policy's maximum (profit) — omit for metrics where "best" is not the max. */
  markBest?: boolean;
}

function SweepChart({ title, points, value, fmt, markBest }: ChartProps) {
  if (points.length === 0)
    return (
      <div>
        <h3 className="mb-1 text-sm font-semibold text-slate-200">{title}</h3>
        <p className="rounded border border-dashed border-slate-700 px-3 py-6 text-center text-xs text-slate-500">按上方按鈕跑蒙地卡羅後顯示</p>
      </div>
    );
  const W = 340, H = 180, L = 40, R = 56, T = 10, B = 24;
  const xs = SWEEP_STAFFING;
  const x = (s: number) => L + ((s - xs[0]) / (xs[xs.length - 1] - xs[0])) * (W - L - R);
  const vals = points.map(value);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(...vals, 1e-9);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const ticks = lo < 0 ? [lo, 0, hi] : [0, hi / 2, hi];
  const [hover, setHover] = useState<number | null>(null);
  const series = POLICY_IDS.map((pol) => ({ pol, pts: points.filter((p) => p.policy === pol).sort((a, b) => a.staffing - b.staffing) }));
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-slate-200">{title}</h3>
      <div className="mb-1 flex flex-wrap gap-x-3 text-[11px] text-slate-300">
        {POLICY_IDS.map((pol) => (
          <span key={pol} className="flex items-center gap-1">
            <span className="inline-block h-0.5 w-3" style={{ background: POLICY_COLOR[pol] }} />
            {POLICIES[pol].name}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={title}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const near = xs.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a));
          setHover(near);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#334155" strokeWidth={1} />
            <text x={L - 5} y={y(v) + 3} textAnchor="end" fontSize={9} fill="#94a3b8">{fmt(v)}</text>
          </g>
        ))}
        {lo < 0 && <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#94a3b8" strokeWidth={1} />}
        {(() => {
          // Direct end labels, skipped where they would collide (the legend still names every line).
          const placed: number[] = [];
          return series.map(({ pol, pts }) => {
            if (pts.length !== xs.length) return null;
            const ly = y(value(pts[pts.length - 1])) + 3;
            if (placed.some((q) => Math.abs(q - ly) < 11)) return null;
            placed.push(ly);
            return <text key={pol} x={W - R + 4} y={ly} fontSize={9} fill="#cbd5e1">{POLICIES[pol].name.slice(0, 4)}</text>;
          });
        })()}
        {xs.filter((_, i) => i % 2 === 0).map((s) => (
          <text key={s} x={x(s)} y={H - 8} textAnchor="middle" fontSize={9} fill="#94a3b8">{Math.round(s * 100)}%</text>
        ))}
        {series.map(({ pol, pts }) => {
          if (pts.length < 2) return null;
          const best = pts.reduce((a, b) => (value(b) > value(a) ? b : a));
          return (
            <g key={pol}>
              <polyline fill="none" stroke={POLICY_COLOR[pol]} strokeWidth={2} strokeLinejoin="round" points={pts.map((p) => `${x(p.staffing)},${y(value(p))}`).join(' ')} />
              {markBest && <circle cx={x(best.staffing)} cy={y(value(best))} r={4.5} fill={POLICY_COLOR[pol]} stroke="#0f172a" strokeWidth={2} />}
            </g>
          );
        })}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#64748b" strokeDasharray="3 3" />
            {series.map(({ pol, pts }) => {
              const p = pts.find((q) => q.staffing === hover);
              return p ? <circle key={pol} cx={x(hover)} cy={y(value(p))} r={4} fill={POLICY_COLOR[pol]} stroke="#0f172a" strokeWidth={2} /> : null;
            })}
            <rect x={x(hover) > W / 2 ? x(hover) - 128 : x(hover) + 6} y={T} width={122} height={14 + series.length * 12} rx={4} fill="#0f172a" stroke="#475569" />
            <text x={(x(hover) > W / 2 ? x(hover) - 128 : x(hover) + 6) + 6} y={T + 11} fontSize={9} fill="#cbd5e1">編制 {Math.round(hover * 100)}%</text>
            {series.map(({ pol, pts }, i) => {
              const p = pts.find((q) => q.staffing === hover);
              const tx = (x(hover) > W / 2 ? x(hover) - 128 : x(hover) + 6) + 6;
              return (
                <g key={pol}>
                  <rect x={tx} y={T + 16 + i * 12} width={6} height={6} rx={1} fill={POLICY_COLOR[pol]} />
                  <text x={tx + 10} y={T + 22 + i * 12} fontSize={9} fill="#f8fafc">{POLICIES[pol].name.slice(0, 6)} {p ? fmt(value(p)) : '—'}</text>
                </g>
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}

function PresetTable({ data }: { data: Partial<Record<PresetId, McSummary>> }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold text-slate-200">具名情境（3 年平均）</h3>
      <table className="w-full text-[11px] tabular-nums">
        <thead className="text-slate-400">
          <tr>
            <th className="text-left font-normal">情境</th>
            <th className="text-right font-normal">獲利</th>
            <th className="text-right font-normal">虧損機率</th>
            <th className="text-right font-normal">年離職</th>
            <th className="text-right font-normal">月加班</th>
          </tr>
        </thead>
        <tbody>
          {PRESET_IDS.map((id) => {
            const s = data[id];
            return (
              <tr key={id} className="border-t border-slate-800" title={PRESETS[id].description}>
                <td className="py-0.5 text-slate-300">{PRESETS[id].name}</td>
                <td className={`text-right ${s && s.meanProfit < 0 ? 'text-red-300' : 'text-slate-100'}`}>{s ? money(s.meanProfit) : '—'}</td>
                <td className="text-right text-slate-100">{s ? pct(s.lossRate) : '—'}</td>
                <td className="text-right text-slate-100">{s ? pct(s.annualTurnover) : '—'}</td>
                <td className="text-right text-slate-100">{s ? `${s.monthlyOvertime.toFixed(0)}h` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function McPanel({ seed }: { seed: number }) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [presets, setPresets] = useState<Partial<Record<PresetId, McSummary>>>({});
  const [sweep, setSweep] = useState<McSummary[]>([]);
  const [ms, setMs] = useState<number | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const run = () => {
    worker.current?.terminate();
    const w = new Worker(new URL('../workers/mc.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    setPresets({});
    setSweep([]);
    setMs(null);
    setProgress(0);
    setRunning(true);
    w.onmessage = (e: MessageEvent<McMessage>) => {
      const m = e.data;
      if (m.type === 'preset') {
        setPresets((p) => ({ ...p, [m.summary.id]: m.summary }));
        setProgress(m.done / m.total);
      } else if (m.type === 'sweep') {
        setSweep((s) => [...s, m.summary]);
        setProgress(m.done / m.total);
      } else {
        setMs(m.ms);
        setRunning(false);
        w.terminate();
      }
    };
    w.postMessage({ runs: 500, seed } satisfies McRequest);
  };

  const best = POLICY_IDS.map((pol) => {
    const pts = sweep.filter((s) => s.policy === pol);
    return pts.length === SWEEP_STAFFING.length ? pts.reduce((a, b) => (b.meanProfit > a.meanProfit ? b : a)) : null;
  });

  return (
    <aside className="flex flex-col gap-5 overflow-y-auto border-l border-slate-700 bg-slate-900 p-4">
      <div>
        <button className="w-full rounded-md bg-sky-600 px-3 py-2 text-sm font-semibold hover:bg-sky-500 disabled:opacity-50" onClick={run} disabled={running}>
          {running ? `蒙地卡羅運算中… ${Math.round(progress * 100)}%` : '🎲 跑 500 次蒙地卡羅'}
        </button>
        <p className="mt-1 text-[11px] text-slate-500">
          Web Worker 執行：6 個情境＋11 種編制 × 3 種加班政策，各 500 次 × 156 週。Seed {seed}
          {ms !== null && `，耗時 ${(ms / 1000).toFixed(1)} 秒`}
        </p>
      </div>
      {best.every(Boolean) && (
        <div className="rounded-md border border-slate-700 bg-slate-950 p-3 text-xs leading-relaxed text-slate-300">
          {best.map((b) => (
            <p key={b!.policy}>
              <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: POLICY_COLOR[b!.policy] }} />
              {POLICIES[b!.policy].name}：最佳編制 <b className="text-white">{Math.round(b!.staffing * 100)}%</b>，3 年獲利 <b className="text-white">{money(b!.meanProfit)}</b>
            </p>
          ))}
        </div>
      )}
      <SweepChart title="編制 vs 3 年累計獲利（平均）" points={sweep} value={(s) => s.meanProfit} fmt={money} markBest />
      <SweepChart title="編制 vs 年離職率" points={sweep} value={(s) => s.annualTurnover} fmt={pct} />
      <PresetTable data={presets} />
      <div className="text-[11px] leading-relaxed text-slate-400">
        <p className="mb-1 font-semibold text-slate-300">圖例</p>
        <p>人的顏色＝壓力：<span style={{ color: '#5b8def' }}>藍（30 以下）</span> → <span style={{ color: '#f2a600' }}>黃</span> → <span style={{ color: '#dc3c3d' }}>紅（快撐不住）</span>，頭頂細條同為壓力。</p>
        <p><span className="text-slate-100">白色小人</span>＝訓練中新人，頭頂細條＝熟練度。</p>
        <p>紅色工位＝空缺或新人還沒上線；走到紅門＝離職。100% 編制＝熟手正常工時剛好做得完（50 人）。</p>
      </div>
    </aside>
  );
}
