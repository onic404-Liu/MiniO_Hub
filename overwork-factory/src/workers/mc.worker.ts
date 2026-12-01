/// <reference lib="webworker" />
import { makeConfig, makeSweepConfig, monteCarlo, POLICY_IDS, PRESET_IDS, SWEEP_STAFFING } from '../sim/index';
import type { McSummary } from '../sim/index';

export type McRequest = { runs: number; seed: number };
export type McMessage =
  | { type: 'preset'; summary: McSummary; done: number; total: number }
  | { type: 'sweep'; summary: McSummary; done: number; total: number }
  | { type: 'finished'; ms: number };

const post = (m: McMessage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = (e: MessageEvent<McRequest>) => {
  const { runs, seed } = e.data;
  const t0 = performance.now();
  const total = PRESET_IDS.length + POLICY_IDS.length * SWEEP_STAFFING.length;
  let done = 0;
  for (const id of PRESET_IDS) post({ type: 'preset', summary: monteCarlo(makeConfig(id), runs, seed), done: ++done, total });
  for (const pol of POLICY_IDS)
    for (const s of SWEEP_STAFFING)
      post({ type: 'sweep', summary: monteCarlo(makeSweepConfig(s, pol), runs, seed), done: ++done, total });
  post({ type: 'finished', ms: performance.now() - t0 });
};
