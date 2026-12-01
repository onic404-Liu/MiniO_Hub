import { POLICIES, seatCount } from './config';
import { deriveSeed, gaussian, mulberry32, type Rng } from './rng';
import type { ExperimentConfig, RunResult, SeatView, WeekMoney, WeekSnapshot, Worker } from './types';

/** Demand noise. Same draws every preset, so all factories face the same order book. */
const ENV_STREAM = 1;
/** Personal traits (tolerance, initial tenure/stress). */
const PEOPLE_STREAM = 2;
/** Quit and hiring-delay draws. */
const EVENT_STREAM = 3;

interface Vacancy {
  seat: number;
  arrivesWeek: number;
}

type Seat = { kind: 'worker'; w: Worker } | { kind: 'vacant'; v: Vacancy };

export class Simulation {
  readonly config: ExperimentConfig;
  readonly seed: number;
  readonly seatCount: number;
  week = 0;
  backlog = 0;
  customerFactor = 1;
  cumProfit = 0;
  cumRevenue = 0;
  cumQuits = 0;

  private seats: Seat[];
  private envRng: Rng;
  private peopleRng: Rng;
  private eventRng: Rng;
  private nextPersonId = 0;
  private totals = { demand: 0, onTime: 0, produced: 0, defects: 0, otHours: 0, personWeeks: 0, traineeWeeks: 0 };

  constructor(config: ExperimentConfig, seed: number) {
    this.config = config;
    this.seed = seed >>> 0;
    this.seatCount = seatCount(config);
    this.envRng = mulberry32(deriveSeed(this.seed, ENV_STREAM));
    this.peopleRng = mulberry32(deriveSeed(this.seed, PEOPLE_STREAM));
    this.eventRng = mulberry32(deriveSeed(this.seed, EVENT_STREAM));
    this.seats = [];
    for (let s = 0; s < this.seatCount; s++) {
      const w = this.newWorker(s);
      w.tenureWeeks = Math.floor(13 + this.peopleRng() * 247);
      w.stress = 5 + this.peopleRng() * 15;
      this.seats.push({ kind: 'worker', w });
    }
  }

  get done(): boolean {
    return this.week >= this.config.params.weeks;
  }

  private get baseDemand(): number {
    const p = this.config.params;
    return p.fullStaff * p.standardHours * (1 - p.defectBase);
  }

  private newWorker(seat: number): Worker {
    const p = this.config.params;
    const t = p.toleranceMean + p.toleranceStd * gaussian(this.peopleRng);
    return {
      personId: this.nextPersonId++,
      seat,
      tenureWeeks: 0,
      stress: 10,
      tolerance: Math.min(p.toleranceMax, Math.max(p.toleranceMin, t)),
      mentees: 0,
    };
  }

  skill(w: Worker): number {
    const p = this.config.params;
    if (w.tenureWeeks >= p.trainingWeeks) return 1;
    return p.traineeStartSkill + ((1 - p.traineeStartSkill) * w.tenureWeeks) / p.trainingWeeks;
  }

  step(snapshot: true): WeekSnapshot;
  step(snapshot?: false): null;
  step(snapshot = false): WeekSnapshot | null {
    if (this.done) throw new Error('simulation already finished');
    const p = this.config.params;
    const policy = POLICIES[this.config.policy];
    this.week += 1;

    // 1. Orders arrive.
    const demand = this.baseDemand * this.customerFactor * Math.max(0, 1 + p.demandNoise * gaussian(this.envRng));
    const carried = this.backlog;
    const workload = carried + demand;

    // 2. New hires report for work.
    let hires = 0;
    for (let s = 0; s < this.seats.length; s++) {
      const seat = this.seats[s];
      if (seat.kind === 'vacant' && seat.v.arrivesWeek <= this.week) {
        this.seats[s] = { kind: 'worker', w: this.newWorker(s) };
        hires += 1;
      }
    }
    const workers = this.seats.flatMap((s) => (s.kind === 'worker' ? [s.w] : []));

    // 3. Each trainee is mentored by the least-loaded expert, who loses hours to it.
    const skills = new Map(workers.map((w) => [w, this.skill(w)]));
    const lostHours = new Map<Worker, number>(workers.map((w) => [w, 0]));
    for (const w of workers) w.mentees = 0;
    const experts = workers.filter((w) => skills.get(w)! >= 1);
    for (const t of workers) {
      if (skills.get(t)! >= 1 || experts.length === 0) continue;
      const m = experts.reduce((a, b) => (b.mentees < a.mentees || (b.mentees === a.mentees && b.stress < a.stress) ? b : a));
      m.mentees += 1;
      const remaining = 1 - t.tenureWeeks / p.trainingWeeks;
      lostHours.set(m, lostHours.get(m)! + p.mentorHours * remaining);
    }

    // 4. Production: plan enough units to cover expected defects; standard hours first,
    //    then everyone does the same overtime, up to the policy cap.
    const baseHours = (w: Worker) => Math.max(0, p.standardHours - lostHours.get(w)!);
    const defectRate = (w: Worker) =>
      Math.min(0.9, p.defectBase + (p.defectPerStress * w.stress) / 100 + p.defectPerNovice * (1 - skills.get(w)!));
    const stdCapacity = workers.reduce((sum, w) => sum + skills.get(w)! * baseHours(w), 0);
    const stdDefects = workers.reduce((sum, w) => sum + skills.get(w)! * baseHours(w) * defectRate(w), 0);
    const target = stdCapacity > 0 ? workload / (1 - stdDefects / stdCapacity) : workload;
    const rate = workers.reduce((sum, w) => sum + skills.get(w)!, 0);
    let utilisation = 1;
    let overtime = 0;
    if (target <= stdCapacity) utilisation = stdCapacity > 0 ? target / stdCapacity : 0;
    else if (rate > 0) overtime = Math.min(policy.capHours, (target - stdCapacity) / rate);

    let produced = 0;
    let defects = 0;
    for (const w of workers) {
      const units = skills.get(w)! * (baseHours(w) * utilisation + overtime);
      produced += units;
      defects += units * defectRate(w);
    }
    const good = produced - defects;
    this.backlog = Math.max(0, workload - good);
    const onTime = Math.min(demand, Math.max(0, good - carried));

    // 5. Money.
    const hourly = p.monthlySalary / 240;
    const otPayEach =
      hourly * (Math.min(overtime, p.tier1Hours) * policy.tier1Mult + Math.max(0, overtime - p.tier1Hours) * policy.tier2Mult);
    const money: WeekMoney = {
      revenue: good * p.unitPrice,
      salary: workers.length * ((p.monthlySalary * 12) / 52),
      overtimePay: workers.length * otPayEach,
      recruiting: hires * p.recruitCost,
      scrap: defects * p.scrapCost,
      latePenalty: this.backlog * p.latePenalty,
      fixed: p.fixedCostPerWeek,
      profit: 0,
    };
    money.profit =
      money.revenue - money.salary - money.overtimePay - money.recruiting - money.scrap - money.latePenalty - money.fixed;
    this.cumProfit += money.profit;
    this.cumRevenue += money.revenue;

    // 6. Customers leave when deliveries are late, and trickle back when they are not.
    const lateShare = this.backlog / this.baseDemand;
    if (lateShare > p.lateTolerance) this.customerFactor -= p.churnRate * (lateShare - p.lateTolerance);
    else this.customerFactor += p.customerRecovery;
    this.customerFactor = Math.min(1, Math.max(p.customerFloor, this.customerFactor));

    // 7. Stress: overtime within the personal tolerance is mostly soothed by pay; beyond it, barely.
    for (const w of workers) {
      const within = Math.min(overtime, w.tolerance);
      const beyond = Math.max(0, overtime - w.tolerance);
      const gain =
        p.stressBase +
        within * p.stressWithin * Math.max(0, 1 - p.payReliefWithin * policy.relief) +
        beyond * p.stressBeyond * Math.max(0, 1 - p.payReliefBeyond * policy.relief) +
        w.mentees * p.stressPerMentee;
      w.stress = Math.min(100, Math.max(0, w.stress * (1 - p.stressDecay) + gain));
    }

    // 8. Quits. Two event draws per seat every week, so the stream stays aligned.
    const quitters: Worker[] = [];
    let trainees = 0;
    for (let s = 0; s < this.seats.length; s++) {
      const rQuit = this.eventRng();
      const rDelay = this.eventRng();
      const seat = this.seats[s];
      if (seat.kind !== 'worker') continue;
      const w = seat.w;
      if (skills.get(w)! < 1) trainees += 1;
      const pQuit = p.quitBase + p.quitStress / (1 + Math.exp(-(w.stress - p.quitMidpoint) / p.quitSteepness));
      if (rQuit < pQuit) {
        quitters.push(w);
        const delay = p.hireDelayMin + Math.floor(rDelay * (p.hireDelayMax - p.hireDelayMin + 1));
        this.seats[s] = { kind: 'vacant', v: { seat: s, arrivesWeek: this.week + delay } };
      } else {
        w.tenureWeeks += 1;
      }
    }
    this.cumQuits += quitters.length;

    const t = this.totals;
    t.demand += demand;
    t.onTime += onTime;
    t.produced += produced;
    t.defects += defects;
    t.otHours += overtime * workers.length;
    t.personWeeks += workers.length;
    t.traineeWeeks += trainees;

    if (!snapshot) return null;
    const seats: SeatView[] = this.seats.map((seat, s) => {
      const quitter = quitters.find((q) => q.seat === s);
      if (quitter) return view(quitter, 'QUIT', skills.get(quitter)!, overtime);
      if (seat.kind === 'vacant') return Object.freeze({ seat: s, personId: null, state: 'VACANT', stress: 0, skill: 0, overtime: 0 });
      const w = seat.w;
      const sk = skills.get(w) ?? 0;
      const state = sk < 1 ? 'TRAINEE' : w.mentees > 0 ? 'MENTOR' : 'EXPERT';
      return view(w, state, sk, overtime);
    });
    const stressSum = workers.reduce((a, w) => a + w.stress, 0);
    return Object.freeze({
      week: this.week,
      demand,
      produced,
      good,
      defects,
      backlog: this.backlog,
      customerFactor: this.customerFactor,
      overtimeHours: overtime,
      money: Object.freeze(money),
      cumProfit: this.cumProfit,
      headcount: workers.length - quitters.length,
      trainees,
      vacancies: this.seats.filter((s) => s.kind === 'vacant').length,
      quits: quitters.length,
      hires,
      cumQuits: this.cumQuits,
      avgStress: workers.length ? stressSum / workers.length : 0,
      seats: Object.freeze(seats),
    });
  }

  /** Week-0 view, before any tick. */
  initialSnapshot(): WeekSnapshot {
    const seats = this.seats.map((seat) => {
      if (seat.kind === 'vacant') throw new Error('unreachable: all seats start filled');
      return view(seat.w, 'EXPERT', 1, 0);
    });
    const zero: WeekMoney = { revenue: 0, salary: 0, overtimePay: 0, recruiting: 0, scrap: 0, latePenalty: 0, fixed: 0, profit: 0 };
    return Object.freeze({
      week: 0,
      demand: 0,
      produced: 0,
      good: 0,
      defects: 0,
      backlog: 0,
      customerFactor: 1,
      overtimeHours: 0,
      money: Object.freeze(zero),
      cumProfit: 0,
      headcount: seats.length,
      trainees: 0,
      vacancies: 0,
      quits: 0,
      hires: 0,
      cumQuits: 0,
      avgStress: seats.reduce((a, s) => a + s.stress, 0) / Math.max(1, seats.length),
      seats: Object.freeze(seats),
    });
  }

  result(): RunResult {
    const t = this.totals;
    const years = this.week / 52;
    return {
      seed: this.seed,
      cumProfit: this.cumProfit,
      cumRevenue: this.cumRevenue,
      quits: this.cumQuits,
      annualTurnover: this.cumQuits / years / this.seatCount,
      monthlyOvertime: t.personWeeks ? (t.otHours / t.personWeeks) * (52 / 12) : 0,
      defectRate: t.produced ? t.defects / t.produced : 0,
      onTimeRate: t.demand ? t.onTime / t.demand : 1,
      finalCustomerFactor: this.customerFactor,
      traineeShare: t.personWeeks ? t.traineeWeeks / t.personWeeks : 0,
    };
  }
}

function view(w: Worker, state: SeatView['state'], skill: number, overtime: number): SeatView {
  return Object.freeze({ seat: w.seat, personId: w.personId, state, stress: w.stress, skill, overtime });
}

export function runOnce(config: ExperimentConfig, seed: number): RunResult {
  const sim = new Simulation(config, seed);
  while (!sim.done) sim.step();
  return sim.result();
}

export function runWithSnapshots(config: ExperimentConfig, seed: number) {
  const sim = new Simulation(config, seed);
  const snapshots: WeekSnapshot[] = [sim.initialSnapshot()];
  while (!sim.done) snapshots.push(sim.step(true));
  return { result: sim.result(), snapshots };
}
