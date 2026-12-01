/**
 * Evaluates SPEC §5 targets for a parameter set. Usage:
 *   npx tsx scripts/check-targets.ts --runs=1000 --params='{"staminaDrain":6}'
 * Prints every metric the targets test checks, plus the worst margin (>0 = all pass).
 */
import { runAllPresets, runSweep } from '../src/sim/index';
import type { SimParams } from '../src/sim/types';

export function evaluate(runs: number, overrides: Partial<SimParams>, seed?: number) {
  const ps = Object.fromEntries(runAllPresets(runs, seed, overrides).map((s) => [s.id, s]));
  const sw = runSweep(runs, seed, overrides);
  const sr = (id: string) => ps[id].survivalRate;
  const at = (r: number) => sw.find((p) => Math.abs(p.ratio - r) < 1e-9)!.survivalRate;
  const peak = Math.max(at(0.2), at(0.3));
  const best = Math.max(...sw.map((p) => p.survivalRate));
  const others = Object.keys(ps).filter((k) => k !== 'rescue_bonus');
  // Each margin > 0 means that constraint passes.
  const m: Record<string, number> = {
    rescue_lo: sr('rescue_bonus') - 0.8,
    rescue_hi: 0.95 - sr('rescue_bonus'),
    rescue_top: Math.min(...others.map((k) => sr('rescue_bonus') - sr(k))) - 1e-9,
    rescue_out: Math.min(...others.map((k) => (ps.rescue_bonus.meanTotalOutput - ps[k].meanTotalOutput) / 1e4)),
    base_lo: sr('baseline') - 0.65,
    base_hi: 0.8 - sr('baseline'),
    base_second: Math.min(...['fire_slackers', 'all_grind', 'true_slackers', 'surveillance'].map((k) => sr('baseline') - sr(k))) - 1e-9,
    tea_lo: ps.baseline.meanCalmRestingShare - 0.195,
    tea_hi: 0.3 - ps.baseline.meanCalmRestingShare,
    grind_lo: sr('all_grind') - 0.1,
    grind_hi: 0.3 - sr('all_grind'),
    surv_lo: sr('surveillance') - 0.1,
    surv_hi: 0.3 - sr('surveillance'),
    fire: 0.05 - sr('fire_slackers'),
    slack: 0.05 - sr('true_slackers'),
    peak_at: peak - best + 1e-9,
    u0: peak - 0.1 - at(0),
    u50: peak - 0.1 - at(0.5),
    u60: peak - 0.1 - at(0.6),
  };
  const worst = Object.entries(m).reduce((a, b) => (b[1] < a[1] ? b : a));
  return { ps, sw, m, worst };
}

if (process.argv[1]?.endsWith('check-targets.ts')) {
  const args = new Map(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return [a.slice(2, i), a.slice(i + 1)] as const; }));
  const runs = Number(args.get('runs') ?? 1000);
  const overrides = JSON.parse(args.get('params') ?? '{}');
  const { ps, sw, m, worst } = evaluate(runs, overrides);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  for (const s of Object.values(ps)) console.log(`${s.id.padEnd(14)} survive ${pct(s.survivalRate).padStart(6)}  output ${s.meanTotalOutput.toFixed(0).padStart(6)}  tea ${pct(s.meanCalmRestingShare)}`);
  console.log('sweep ' + sw.map((p) => `${Math.round(p.ratio * 100)}%:${pct(p.survivalRate)}`).join('  '));
  const fails = Object.entries(m).filter(([, v]) => v <= 0);
  console.log(`failing: ${fails.length ? fails.map(([k, v]) => `${k}(${(v * 100).toFixed(1)})`).join(' ') : 'none'}   worst=${worst[0]} ${(worst[1] * 100).toFixed(1)}pt`);
}
