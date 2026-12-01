import type { ExperimentConfig, PolicyDef, PolicyId, SimParams } from './types';

/**
 * Defaults for a mid-size Taiwanese production line. Every value is an assumption
 * the UI or CLI can override; README lists the source or reasoning for each.
 * Only the healthy factory (100% staffing, legal overtime) is calibrated, against
 * common benchmarks: annual turnover 15–25%, under 20 h overtime per month.
 */
export const DEFAULT_PARAMS: SimParams = {
  weeks: 156,
  fullStaff: 50,
  standardHours: 40,
  demandNoise: 0.04,

  monthlySalary: 36_000,
  unitPrice: 600,
  latePenalty: 60,
  scrapCost: 150,
  fixedCostPerWeek: 550_000,
  recruitCost: 36_000,

  tier1Hours: 10,

  traineeStartSkill: 0.3,
  trainingWeeks: 13,
  mentorHours: 6,
  hireDelayMin: 4,
  hireDelayMax: 8,

  stressBase: 1.5,
  stressWithin: 1,
  stressBeyond: 2.5,
  payReliefWithin: 0.75,
  payReliefBeyond: 0.25,
  stressPerMentee: 1.5,
  stressDecay: 0.15,
  toleranceMean: 8,
  toleranceStd: 3,
  toleranceMin: 2,
  toleranceMax: 16,

  quitBase: 0.0035,
  quitStress: 0.04,
  quitMidpoint: 60,
  quitSteepness: 8,

  defectBase: 0.02,
  defectPerStress: 0.08,
  defectPerNovice: 0.1,

  lateTolerance: 0.05,
  churnRate: 0.05,
  customerRecovery: 0.002,
  customerFloor: 0.3,
};

/** Legal weekly overtime cap: 46 h/month spread over 52/12 weeks. */
const LEGAL_CAP = (46 * 12) / 52;

export const POLICIES: Record<PolicyId, PolicyDef> = {
  legal: {
    name: '依法加班',
    description: '前 2 h/日 1.34 倍、再 2 h 1.67 倍，每月上限 46 小時',
    capHours: LEGAL_CAP,
    tier1Mult: 1.34,
    tier2Mult: 1.67,
    relief: 1,
  },
  unpaid: {
    name: '責任制（不給加班費）',
    description: '加班不給錢、沒有上限（每週最多 25 小時）',
    capHours: 25,
    tier1Mult: 0,
    tier2Mult: 0,
    relief: 0,
  },
  bonus: {
    name: '依法＋加班獎金',
    description: '一律 2 倍加班費，仍守每月 46 小時上限',
    capHours: LEGAL_CAP,
    tier1Mult: 2,
    tier2Mult: 2,
    relief: 1.5,
  },
};

export const POLICY_IDS = Object.keys(POLICIES) as PolicyId[];

export type PresetId = 'buffer' | 'healthy' | 'lean' | 'lean_bonus' | 'lean_unpaid' | 'sweatshop';

interface PresetDef {
  name: string;
  description: string;
  staffing: number;
  policy: PolicyId;
}

export const PRESETS: Record<PresetId, PresetDef> = {
  buffer: { name: '寬裕編制', description: '110% 人力，依法加班', staffing: 1.1, policy: 'legal' },
  healthy: { name: '健康編制', description: '100% 人力，依法加班', staffing: 1, policy: 'legal' },
  lean: { name: '精實省錢', description: '85% 人力，依法加班', staffing: 0.85, policy: 'legal' },
  lean_bonus: { name: '精實＋加班獎金', description: '85% 人力，2 倍加班費', staffing: 0.85, policy: 'bonus' },
  lean_unpaid: { name: '精實＋責任制', description: '85% 人力，不給加班費', staffing: 0.85, policy: 'unpaid' },
  sweatshop: { name: '血汗工廠', description: '75% 人力，責任制不給加班費', staffing: 0.75, policy: 'unpaid' },
};

export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

export function makeConfig(id: PresetId, overrides: Partial<SimParams> = {}): ExperimentConfig {
  return { id, ...PRESETS[id], params: { ...DEFAULT_PARAMS, ...overrides } };
}

export const SWEEP_STAFFING = [0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2] as const;

export function makeSweepConfig(staffing: number, policy: PolicyId, overrides: Partial<SimParams> = {}): ExperimentConfig {
  const pct = Math.round(staffing * 100);
  return {
    id: `sweep_${policy}_${pct}`,
    name: `${pct}% · ${POLICIES[policy].name}`,
    description: `${pct}% 人力，${POLICIES[policy].name}`,
    staffing,
    policy,
    params: { ...DEFAULT_PARAMS, ...overrides },
  };
}

export const seatCount = (c: ExperimentConfig) => Math.round(c.params.fullStaff * c.staffing);
