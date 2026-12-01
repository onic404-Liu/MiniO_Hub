/**
 * Only the healthy factory (100% staffing, legal overtime) is calibrated, against
 * common benchmarks. Every other scenario's outcome is left to emerge from the model.
 */
import { describe, expect, it } from 'vitest';
import { makeConfig, monteCarlo } from '../src/sim/index';

describe('healthy factory matches real-world benchmarks (500 runs × 156 weeks)', () => {
  const s = monteCarlo(makeConfig('healthy'), 500);
  it('annual turnover is 15–25%', () => {
    expect(s.annualTurnover).toBeGreaterThanOrEqual(0.15);
    expect(s.annualTurnover).toBeLessThanOrEqual(0.25);
  });
  it('overtime stays under 20 h per month', () => expect(s.monthlyOvertime).toBeLessThan(20));
  it('delivers on time and keeps its customers', () => {
    expect(s.onTimeRate).toBeGreaterThan(0.98);
    expect(s.finalCustomerFactor).toBeGreaterThan(0.98);
  });
});
