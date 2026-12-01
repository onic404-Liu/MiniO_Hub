import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeConfig, runWithSnapshots, type PresetId } from '../sim/index';
import ControlPanel, { type Speed } from './ControlPanel';
import McPanel from './McPanel';
import type { PlaybackClock } from './Scene3D';
import SplitView, { type ViewRun } from './SplitView';

function useRun(id: PresetId, seed: number): ViewRun {
  return useMemo(() => {
    const config = makeConfig(id);
    return { config, snapshots: runWithSnapshots(config, seed).snapshots };
  }, [id, seed]);
}

export default function App() {
  const [split, setSplit] = useState(true);
  const [presetA, setPresetA] = useState<PresetId>('healthy');
  const [presetB, setPresetB] = useState<PresetId>('lean_unpaid');
  const [seed, setSeed] = useState(42);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(5);
  const [week, setWeek] = useState(0);
  const clock = useRef<PlaybackClock>({ t: 0 });

  const runA = useRun(presetA, seed);
  const runB = useRun(presetB, seed);
  const runs = split ? [runA, runB] : [runA];
  const maxIndex = Math.max(...runs.map((r) => r.snapshots.length - 1));
  const maxRef = useRef(maxIndex);
  maxRef.current = maxIndex;

  // One shared clock drives every view (same seed → same order book).
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      clock.current.t = Math.min(maxRef.current, clock.current.t + dt * speed);
      setWeek(Math.round(clock.current.t));
      if (clock.current.t >= maxRef.current) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed]);

  const jump = useCallback((t: number) => {
    clock.current.t = Math.max(0, Math.min(maxRef.current, t));
    setWeek(Math.round(clock.current.t));
  }, []);

  const reset = useCallback(() => {
    setPlaying(false);
    jump(0);
  }, [jump]);

  useEffect(reset, [seed, presetA, presetB, split, reset]);

  const step = () => {
    setPlaying(false);
    jump(Math.round(clock.current.t) + 1);
  };

  const nextQuit = () => {
    const from = Math.round(clock.current.t) + 1;
    const ks = runs.map((r) => r.snapshots.findIndex((s, i) => i >= from && s.quits > 0)).filter((k) => k >= 0);
    jump(ks.length ? Math.min(...ks) : maxIndex);
  };

  return (
    <div className="flex h-full flex-col overflow-x-hidden">
      <header className="flex flex-wrap items-baseline gap-x-3 bg-slate-950 px-4 pt-3 pb-2">
        <h1 className="text-lg font-bold">🏭 過勞工廠模擬器</h1>
        <p className="text-xs text-slate-400">人力編制 × 加班壓力 × 離職與新人訓練 · 50 人產線 · 3 年財務</p>
      </header>
      <ControlPanel
        split={split}
        onSplit={setSplit}
        presetA={presetA}
        presetB={presetB}
        onPresetA={setPresetA}
        onPresetB={setPresetB}
        seed={seed}
        onSeed={setSeed}
        playing={playing}
        onPlay={setPlaying}
        speed={speed}
        onSpeed={setSpeed}
        onStep={step}
        onNextQuit={nextQuit}
        onReset={reset}
        week={week}
        maxWeek={maxIndex}
      />
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-h-[80vh] min-w-0 lg:min-h-0">
          <SplitView runs={runs} clock={clock} week={week} />
        </div>
        <McPanel seed={seed} />
      </main>
    </div>
  );
}
