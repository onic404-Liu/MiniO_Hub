import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMS,
  makeConfig,
  makeSweepConfig,
  POLICIES,
  PRESET_IDS,
  runOnce,
  runWithSnapshots,
  seatCount,
  Simulation,
} from '../src/sim/index';

describe('engine', () => {
  it('same seed → identical results for every preset', () => {
    for (const id of PRESET_IDS) expect(runOnce(makeConfig(id), 7)).toEqual(runOnce(makeConfig(id), 7));
  });

  it('factories that keep their customers face the identical order book', () => {
    const a = runWithSnapshots(makeConfig('healthy'), 11).snapshots;
    const b = runWithSnapshots(makeConfig('buffer'), 11).snapshots;
    expect(a.every((s) => s.customerFactor === 1)).toBe(true);
    expect(a.map((s) => s.demand)).toEqual(b.map((s) => s.demand));
  });

  it('does not use Math.random inside the engine', () => {
    const dir = join(__dirname, '../src/sim');
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), 'utf8')).not.toMatch(/Math\.random/);
  });

  it('seats follow the staffing ratio of 50 full-time staff', () => {
    expect(seatCount(makeConfig('healthy'))).toBe(50);
    expect(seatCount(makeConfig('buffer'))).toBe(55);
    expect(seatCount(makeConfig('lean'))).toBe(43);
    expect(seatCount(makeSweepConfig(0.7, 'legal'))).toBe(35);
  });

  it('legal overtime never exceeds 46 h/month; unpaid overtime costs nothing', () => {
    const cap = (46 * 12) / 52;
    for (let seed = 0; seed < 20; seed++) {
      for (const s of runWithSnapshots(makeSweepConfig(0.7, 'legal'), seed).snapshots) expect(s.overtimeHours).toBeLessThanOrEqual(cap + 1e-9);
      for (const s of runWithSnapshots(makeConfig('sweatshop'), seed).snapshots) {
        expect(s.overtimeHours).toBeLessThanOrEqual(POLICIES.unpaid.capHours + 1e-9);
        expect(s.money.overtimePay).toBe(0);
      }
    }
  });

  it('a new hire ramps from 30% to full skill over 13 weeks', () => {
    const sim = new Simulation(makeConfig('healthy'), 1);
    const w = { personId: 0, seat: 0, stress: 0, tolerance: 8, mentees: 0, tenureWeeks: 0 };
    expect(sim.skill(w)).toBeCloseTo(DEFAULT_PARAMS.traineeStartSkill);
    expect(sim.skill({ ...w, tenureWeeks: 6 })).toBeGreaterThan(0.6);
    expect(sim.skill({ ...w, tenureWeeks: 6 })).toBeLessThan(1);
    expect(sim.skill({ ...w, tenureWeeks: 13 })).toBe(1);
  });

  it('a vacated seat is refilled by a new person 4–8 weeks later', () => {
    let checked = 0;
    for (let seed = 0; seed < 5; seed++) {
      const snaps = runWithSnapshots(makeConfig('lean'), seed).snapshots;
      for (let i = 1; i < snaps.length; i++) {
        for (const seat of snaps[i].seats) {
          if (seat.state !== 'QUIT') continue;
          const k = snaps.findIndex((s, j) => j > i && s.seats[seat.seat].state !== 'VACANT');
          if (k < 0) continue;
          expect(k - i).toBeGreaterThanOrEqual(DEFAULT_PARAMS.hireDelayMin);
          expect(k - i).toBeLessThanOrEqual(DEFAULT_PARAMS.hireDelayMax);
          expect(snaps[k].seats[seat.seat].personId).not.toBe(seat.personId);
          expect(['TRAINEE', 'QUIT']).toContain(snaps[k].seats[seat.seat].state);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('every seat is a person or a vacancy, and money adds up', () => {
    for (const s of runWithSnapshots(makeConfig('sweatshop'), 3).snapshots.slice(1)) {
      expect(s.headcount + s.vacancies).toBe(s.seats.length);
      const m = s.money;
      expect(m.revenue - m.salary - m.overtimePay - m.recruiting - m.scrap - m.latePenalty - m.fixed).toBeCloseTo(m.profit, 6);
    }
  });

  it('snapshots are frozen', () => {
    const s = runWithSnapshots(makeConfig('healthy'), 1).snapshots[5];
    expect(Object.isFrozen(s)).toBe(true);
    expect(Object.isFrozen(s.seats)).toBe(true);
    expect(Object.isFrozen(s.seats[0])).toBe(true);
  });
});
