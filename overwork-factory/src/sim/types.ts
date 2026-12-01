/** Overtime pay policies. See POLICIES in config.ts. */
export type PolicyId = 'legal' | 'unpaid' | 'bonus';

export interface PolicyDef {
  name: string;
  description: string;
  /** Max overtime hours per person per week. */
  capHours: number;
  /** Pay multiplier for the first `tier1Hours` overtime hours, then `tier2Mult`. 0 = unpaid. */
  tier1Mult: number;
  tier2Mult: number;
  /** How much the pay soothes stress (0 = none, 1 = legal pay, >1 = generous). */
  relief: number;
}

export interface SimParams {
  weeks: number;
  /** Headcount that exactly covers demand with fully trained staff in 40-hour weeks. */
  fullStaff: number;
  standardHours: number;
  /** Weekly demand noise (std as a fraction of base demand). */
  demandNoise: number;

  // --- Money (NT$) ---
  monthlySalary: number;
  /** Contribution per good unit (price minus materials). */
  unitPrice: number;
  /** Penalty per late unit per week it stays late. */
  latePenalty: number;
  /** Material lost per defective unit (it is also reworked). */
  scrapCost: number;
  /** Rent, equipment, management — paid regardless of headcount. */
  fixedCostPerWeek: number;
  recruitCost: number;

  // --- Labour law ---
  /** Overtime hours per week paid at tier1 rate (2 h/day × 5 days). */
  tier1Hours: number;

  // --- Skill & training ---
  traineeStartSkill: number;
  trainingWeeks: number;
  /** Mentor hours lost per trainee per week, scaled down as the trainee improves. */
  mentorHours: number;
  hireDelayMin: number;
  hireDelayMax: number;

  // --- Stress (0–100) ---
  /** Life stress every week, regardless of work. */
  stressBase: number;
  /** Stress per overtime hour within / beyond the person's tolerance, before pay relief. */
  stressWithin: number;
  stressBeyond: number;
  /** Share of stress that pay offsets (× policy relief) within / beyond tolerance. */
  payReliefWithin: number;
  payReliefBeyond: number;
  stressPerMentee: number;
  /** Share of current stress that fades each week. */
  stressDecay: number;
  /** Personal overtime tolerance (h/week) ~ N(mean, std), clamped to [min, max]. */
  toleranceMean: number;
  toleranceStd: number;
  toleranceMin: number;
  toleranceMax: number;

  // --- Quitting ---
  /** Weekly quit probability unrelated to work (moving, family, career). */
  quitBase: number;
  /** Extra weekly quit probability at maximum stress, logistic in stress. */
  quitStress: number;
  quitMidpoint: number;
  quitSteepness: number;

  // --- Quality ---
  defectBase: number;
  defectPerStress: number;
  defectPerNovice: number;

  // --- Customers ---
  /** Late units above this share of base demand start losing customers. */
  lateTolerance: number;
  churnRate: number;
  customerRecovery: number;
  customerFloor: number;
}

export interface ExperimentConfig {
  id: string;
  name: string;
  description: string;
  /** Seats as a share of fullStaff (1 = 100%). */
  staffing: number;
  policy: PolicyId;
  params: SimParams;
}

/** A person in a seat. */
export interface Worker {
  personId: number;
  seat: number;
  tenureWeeks: number;
  stress: number;
  tolerance: number;
  mentees: number;
}

export type SeatState = 'EXPERT' | 'MENTOR' | 'TRAINEE' | 'VACANT' | 'QUIT';

export interface SeatView {
  seat: number;
  /** null when the seat is vacant. */
  personId: number | null;
  state: SeatState;
  stress: number;
  skill: number;
  overtime: number;
}

export interface WeekMoney {
  revenue: number;
  salary: number;
  overtimePay: number;
  recruiting: number;
  scrap: number;
  latePenalty: number;
  fixed: number;
  profit: number;
}

export interface WeekSnapshot {
  week: number;
  demand: number;
  produced: number;
  good: number;
  defects: number;
  /** Units ordered but not delivered (all late). */
  backlog: number;
  customerFactor: number;
  overtimeHours: number;
  money: WeekMoney;
  cumProfit: number;
  headcount: number;
  trainees: number;
  vacancies: number;
  quits: number;
  hires: number;
  cumQuits: number;
  avgStress: number;
  seats: readonly SeatView[];
}

export interface RunResult {
  seed: number;
  cumProfit: number;
  cumRevenue: number;
  quits: number;
  /** Quits per year ÷ seats. */
  annualTurnover: number;
  /** Mean overtime per person per month. */
  monthlyOvertime: number;
  defectRate: number;
  /** Units delivered on time ÷ units demanded. */
  onTimeRate: number;
  finalCustomerFactor: number;
  /** Share of person-weeks spent as a trainee. */
  traineeShare: number;
}
