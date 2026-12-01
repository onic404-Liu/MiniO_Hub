import { runAllPresets, runSweep, type McSummary } from '../src/sim/index';
import { POLICIES } from '../src/sim/config';

const args = new Map(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=');
    return i < 0 ? ([a.slice(2), 'true'] as const) : ([a.slice(2, i), a.slice(i + 1)] as const);
  }),
);
const runs = Number(args.get('runs') ?? 500);
const seed = Number(args.get('seed') ?? 20240520);
const overrides = JSON.parse(args.get('params') ?? '{}');
const pct = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(7);
const m = (x: number) => `${(x / 1e6).toFixed(1)}M`.padStart(8);
const row = (s: McSummary) =>
  `${pct(s.annualTurnover)} ${s.monthlyOvertime.toFixed(1).padStart(6)}h ${pct(s.defectRate)} ${pct(s.onTimeRate)} ${pct(
    s.finalCustomerFactor,
  )} ${pct(s.traineeShare)} ${m(s.meanProfit)} ${m(s.p10Profit)} ${pct(s.lossRate)}`;
const head = '  年離職率  月加班  不良率  準時率  客戶留存  新人占比  3年獲利   P10獲利  虧損機率';

const t0 = performance.now();
console.log(`\n== 具名情境 × ${runs} 次 × 156 週（seed=${seed}） ==`);
console.log('情境'.padEnd(16) + head);
for (const s of runAllPresets(runs, seed, overrides)) console.log(`${s.name.padEnd(12, '　')} ${row(s)}`);

if (args.get('sweep') !== 'false') {
  const sweep = runSweep(runs, seed, overrides);
  for (const pol of Object.keys(POLICIES) as (keyof typeof POLICIES)[]) {
    const pts = sweep.filter((s) => s.policy === pol);
    const best = pts.reduce((a, b) => (b.meanProfit > a.meanProfit ? b : a));
    console.log(`\n== 編制掃描：${POLICIES[pol].name}（最佳 ${Math.round(best.staffing * 100)}%） ==`);
    console.log('編制 ' + head);
    for (const s of pts) console.log(`${`${Math.round(s.staffing * 100)}%`.padStart(4)} ${row(s)}${s === best ? '  ◀' : ''}`);
  }
}
console.log(`\n(${((performance.now() - t0) / 1000).toFixed(1)} s)`);
