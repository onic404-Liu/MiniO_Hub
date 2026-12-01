import { makeConfig, makeSweepConfig, POLICY_IDS, PRESET_IDS, SWEEP_STAFFING, type PresetId } from './config';
import { runOnce } from './engine';
import type { ExperimentConfig, PolicyId, RunResult, SimParams } from './types';

export interface McSummary {
  id: string;
  name: string;
  staffing: number;
  policy: PolicyId;
  runs: number;
  meanProfit: number;
  p10Profit: number;
  p90Profit: number;
  /** Share of runs that lost money over the whole horizon. */
  lossRate: number;
  meanRevenue: number;
  annualTurnover: number;
  monthlyOvertime: number;
  defectRate: number;
  onTimeRate: number;
  finalCustomerFactor: number;
  traineeShare: number;
}

/** Seed for run i — shared across configs so every factory sees the same order book. */
export function runSeed(baseSeed: number, i: number): number {
  return (baseSeed + Math.imul(i, 0x9e3779b1)) >>> 0;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

export function monteCarlo(config: ExperimentConfig, runs: number, baseSeed = 20240520): McSummary {
  const rs: RunResult[] = [];
  for (let i = 0; i < runs; i++) rs.push(runOnce(config, runSeed(baseSeed, i)));
  const profits = rs.map((r) => r.cumProfit).sort((a, b) => a - b);
  const avg = (f: (r: RunResult) => number) => mean(rs.map(f));
  return {
    id: config.id,
    name: config.name,
    staffing: config.staffing,
    policy: config.policy,
    runs,
    meanProfit: mean(profits),
    p10Profit: quantile(profits, 0.1),
    p90Profit: quantile(profits, 0.9),
    lossRate: profits.filter((x) => x < 0).length / runs,
    meanRevenue: avg((r) => r.cumRevenue),
    annualTurnover: avg((r) => r.annualTurnover),
    monthlyOvertime: avg((r) => r.monthlyOvertime),
    defectRate: avg((r) => r.defectRate),
    onTimeRate: avg((r) => r.onTimeRate),
    finalCustomerFactor: avg((r) => r.finalCustomerFactor),
    traineeShare: avg((r) => r.traineeShare),
  };
}

export function runAllPresets(
  runs: number,
  baseSeed?: number,
  overrides: Partial<SimParams> = {},
  ids: readonly PresetId[] = PRESET_IDS,
): McSummary[] {
  return ids.map((id) => monteCarlo(makeConfig(id, overrides), runs, baseSeed));
}

export function runSweep(
  runs: number,
  baseSeed?: number,
  overrides: Partial<SimParams> = {},
  policies: readonly PolicyId[] = POLICY_IDS,
  staffing: readonly number[] = SWEEP_STAFFING,
): McSummary[] {
  return policies.flatMap((pol) => staffing.map((s) => monteCarlo(makeSweepConfig(s, pol, overrides), runs, baseSeed)));
}
