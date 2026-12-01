import { useState, type MutableRefObject } from 'react';
import { POLICIES, type ExperimentConfig, type WeekSnapshot } from '../sim/index';
import Scene3D, { type PlaybackClock } from './Scene3D';

export interface ViewRun {
  config: ExperimentConfig;
  snapshots: readonly WeekSnapshot[];
}

export const money = (x: number) => `${x < 0 ? '−' : ''}${(Math.abs(x) / 1e6).toFixed(1)}M`;

/** Cumulative profit to date. Both views share one y-scale so they compare honestly. */
function ProfitLine({ run, week, lo, hi }: { run: ViewRun; week: number; lo: number; hi: number }) {
  const W = 320, H = 70, L = 34, R = 6, T = 6, B = 14;
  const n = run.snapshots.length - 1;
  const x = (i: number) => L + (i / n) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const upto = run.snapshots.slice(0, Math.min(week, n) + 1);
  const [hover, setHover] = useState<number | null>(null);
  const hs = hover === null ? null : run.snapshots[Math.min(hover, n)];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label="累計獲利曲線"
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width) * W;
        setHover(Math.max(0, Math.min(n, Math.round(((px - L) / (W - L - R)) * n))));
      }}
      onMouseLeave={() => setHover(null)}
    >
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#64748b" strokeWidth={1} />
      <text x={L - 4} y={y(0) + 3} textAnchor="end" fontSize={8} fill="#94a3b8">0</text>
      <text x={L - 4} y={y(hi) + 6} textAnchor="end" fontSize={8} fill="#94a3b8">{money(hi)}</text>
      {lo < 0 && <text x={L - 4} y={y(lo)} textAnchor="end" fontSize={8} fill="#94a3b8">{money(lo)}</text>}
      {[1, 2, 3].map((yr) => (
        <text key={yr} x={x(yr * 52)} y={H - 3} textAnchor="middle" fontSize={8} fill="#94a3b8">{yr} 年</text>
      ))}
      <polyline fill="none" stroke="#338ced" strokeWidth={2} strokeLinejoin="round" points={upto.map((s, i) => `${x(i)},${y(s.cumProfit)}`).join(' ')} />
      {hs && (
        <g pointerEvents="none">
          <line x1={x(hs.week)} x2={x(hs.week)} y1={T} y2={H - B} stroke="#94a3b8" strokeDasharray="2 2" />
          <circle cx={x(hs.week)} cy={y(hs.cumProfit)} r={4} fill="#338ced" stroke="#0f172a" strokeWidth={2} />
          <rect x={Math.min(x(hs.week) + 6, W - 118)} y={T} width={112} height={26} rx={3} fill="#0f172a" stroke="#475569" />
          <text x={Math.min(x(hs.week) + 11, W - 113)} y={T + 11} fontSize={8} fill="#cbd5e1">第 {hs.week} 週 · 累計離職 {hs.cumQuits}</text>
          <text x={Math.min(x(hs.week) + 11, W - 113)} y={T + 22} fontSize={9} fill="#f8fafc" fontWeight={600}>累計獲利 {money(hs.cumProfit)}</text>
        </g>
      )}
    </svg>
  );
}

function Hud({ run, week, lo, hi }: { run: ViewRun; week: number; lo: number; hi: number }) {
  const s = run.snapshots[Math.min(week, run.snapshots.length - 1)];
  const defect = s.produced ? s.defects / s.produced : 0;
  const late = s.backlog > s.demand * run.config.params.lateTolerance;
  return (
    <div className="border-t border-slate-700 bg-slate-900/90 px-3 py-2 text-xs tabular-nums">
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-4">
        <div>累計獲利 <b className={s.cumProfit < 0 ? 'text-red-300' : 'text-white'}>{money(s.cumProfit)}</b></div>
        <div>本週損益 <b className={s.money.profit < 0 ? 'text-red-300' : 'text-white'}>{money(s.money.profit)}</b></div>
        <div>每人加班 <b className={s.overtimeHours > 10.6 ? 'text-red-300' : 'text-white'}>{s.overtimeHours.toFixed(1)} h/週</b></div>
        <div>平均壓力 <b>{s.avgStress.toFixed(0)}</b></div>
        <div>在職 <b>{s.headcount}</b> / {s.seats.length}・空缺 <b className="text-red-300">{s.vacancies}</b></div>
        <div>訓練中新人 <b className="text-emerald-300">{s.trainees}</b></div>
        <div>累計離職 <b className="text-red-300">{s.cumQuits}</b> 人</div>
        <div>不良率 <b>{(defect * 100).toFixed(1)}%</b></div>
        <div>客戶留存 <b className={s.customerFactor < 0.95 ? 'text-red-300' : 'text-white'}>{(s.customerFactor * 100).toFixed(0)}%</b></div>
        <div className="col-span-1 sm:col-span-3">
          {late ? <b className="text-amber-300">⚠ 遲交 {s.backlog.toFixed(0)} 件</b> : <span className="text-slate-400">準時出貨</span>}
        </div>
      </div>
      <ProfitLine run={run} week={week} lo={lo} hi={hi} />
    </div>
  );
}

interface Props {
  runs: ViewRun[];
  clock: MutableRefObject<PlaybackClock>;
  week: number;
}

export default function SplitView({ runs, clock, week }: Props) {
  const all = runs.flatMap((r) => r.snapshots.map((s) => s.cumProfit));
  const lo = Math.min(0, ...all);
  const hi = Math.max(1, ...all);
  return (
    <div className={`grid h-full min-h-0 min-w-0 gap-px bg-slate-700 ${runs.length > 1 ? 'grid-rows-2 lg:grid-cols-2 lg:grid-rows-1' : ''}`}>
      {runs.map((run, k) => (
        <div key={k} className="flex min-h-0 min-w-0 flex-col bg-slate-950">
          <div className="min-h-0 flex-1">
            <Scene3D
              snapshots={run.snapshots}
              clock={clock}
              label={`${runs.length > 1 ? (k === 0 ? 'A · ' : 'B · ') : ''}${run.config.name}（${Math.round(run.config.staffing * 100)}%，${POLICIES[run.config.policy].name}）`}
            />
          </div>
          <Hud run={run} week={week} lo={lo} hi={hi} />
        </div>
      ))}
    </div>
  );
}
