import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { SeatView, WeekSnapshot } from '../sim/index';

/** Playback clock shared by every view: `t` is a fractional week index into snapshots. */
export interface PlaybackClock {
  t: number;
}

// ---------- Layout (pure view constants) ----------
const COLS = 10;
const CELL = 1.3;
const LINE_X0 = -14;
const LINE_Z0 = -5;
const MAX_SEATS = 60;
const deskPos = (i: number): [number, number] => [LINE_X0 + (i % COLS) * CELL, LINE_Z0 + Math.floor(i / COLS) * CELL * 1.2];
const LINE_W = (COLS - 1) * CELL + 1.6;
const LINE_D = 5 * CELL * 1.2 + 1.6;
const LINE_CX = LINE_X0 + ((COLS - 1) * CELL) / 2;
const LINE_CZ = LINE_Z0 + (5 * CELL * 1.2) / 2;

const TRAIN_X0 = 2.6;
const TRAIN_Z0 = -5.2;
const trainPos = (i: number): [number, number] => [TRAIN_X0 + (i % 6) * 1.05, TRAIN_Z0 + Math.floor((i % 30) / 6) * 0.9];
const TRAIN_CX = TRAIN_X0 + 2.6;
const TRAIN_CZ = TRAIN_Z0 + 1.8;
const DOOR: [number, number] = [5.2, 4.6];

const BODY_Y = 0.55;
const CALM = new THREE.Color('#5b8def');
const TENSE = new THREE.Color('#f2a600');
const BROKEN = new THREE.Color('#dc3c3d');
const TRAINEE = new THREE.Color('#f1f5f9');
const SKILL_LOW = new THREE.Color('#475569');
const SKILL_HIGH = new THREE.Color('#f1f5f9');

function stressColor(stress: number, out: THREE.Color) {
  const s = Math.min(1, Math.max(0, stress / 100));
  // Calm stays blue; HSL keeps the ramp saturated (RGB mixing of blue and amber turns grey).
  if (s < 0.3) out.copy(CALM);
  else if (s < 0.6) out.copy(CALM).lerpHSL(TENSE, (s - 0.3) / 0.3);
  else out.copy(TENSE).lerpHSL(BROKEN, (s - 0.6) / 0.4);
  return out;
}

/** Where a seat's occupant stands, and how big it is (0 = not there). */
function place(v: SeatView, traineeSlot: number): [number, number, number] {
  if (v.state === 'VACANT') return [DOOR[0], DOOR[1], 0];
  if (v.state === 'QUIT') return [DOOR[0], DOOR[1], 1];
  if (v.state === 'TRAINEE') return [...trainPos(traineeSlot), 1];
  return [...deskPos(v.seat), 1];
}

const ease = (x: number) => x * x * (3 - 2 * x);

interface Props {
  snapshots: readonly WeekSnapshot[];
  clock: MutableRefObject<PlaybackClock>;
  label?: string;
}

/** Trainee index per seat for a snapshot, so trainees fill the training room in order. */
function traineeSlots(s: WeekSnapshot): number[] {
  let k = 0;
  return s.seats.map((v) => (v.state === 'TRAINEE' ? k++ : 0));
}

function People({ snapshots, clock }: Pick<Props, 'snapshots' | 'clock'>) {
  const n = snapshots[0].seats.length;
  const bodies = useRef<THREE.InstancedMesh>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  const slots = useMemo(() => snapshots.map(traineeSlots), [snapshots]);

  useFrame(({ clock: c }) => {
    const b = bodies.current;
    const s = bars.current;
    if (!b || !s) return;
    const time = c.elapsedTime;
    const last = snapshots.length - 1;
    const t = Math.min(Math.max(clock.current.t, 0), last);
    const i0 = Math.floor(t);
    const i1 = Math.min(i0 + 1, last);
    const f = ease(t - i0);
    const A = snapshots[i0].seats;
    const B = snapshots[i1].seats;
    for (let i = 0; i < n; i++) {
      const a = A[i];
      const z = B[i];
      // A new person enters from the door; never slide one person into another.
      const samePerson = a.personId === z.personId;
      const [ax, az, as] = samePerson || a.state === 'QUIT' ? place(a, slots[i0][i]) : [DOOR[0], DOOR[1], 0];
      const [bx, bz, bs] = place(z, slots[i1][i]);
      const x = ax + (bx - ax) * f;
      const zz = az + (bz - az) * f;
      const cur = f < 0.5 ? a : z;
      const fadeOut = cur.state === 'QUIT' ? 1 - Math.max(0, (f - 0.5) * 2) : 1;
      const scale = (as + (bs - as) * f) * fadeOut;
      const working = cur.state === 'EXPERT' || cur.state === 'MENTOR';
      const bob = working ? Math.abs(Math.sin(time * (6 + cur.overtime * 0.6) + i * 1.7)) * 0.12 : 0;
      tmp.position.set(x, BODY_Y + bob, zz);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(Math.max(0.0001, scale * (cur.state === 'TRAINEE' ? 0.8 : 1)));
      tmp.updateMatrix();
      b.setMatrixAt(i, tmp.matrix);

      if (cur.state === 'TRAINEE') col.copy(TRAINEE);
      else stressColor(a.stress + (z.stress - a.stress) * f, col);
      if (cur.state === 'QUIT') col.multiplyScalar(0.5 + 0.5 * Math.abs(Math.sin(time * 6)));
      b.setColorAt(i, col);

      // Head bar: skill for trainees, stress for everyone else.
      const trainee = cur.state === 'TRAINEE';
      const level = trainee ? cur.skill : cur.stress / 100;
      const w = Math.max(0.02, Math.min(1, level));
      tmp.position.set(x - (1 - w) * 0.3, 1.35 + bob, zz);
      tmp.scale.set(w * (scale > 0.05 ? 1 : 0.0001), 1, 1);
      tmp.updateMatrix();
      s.setMatrixAt(i, tmp.matrix);
      if (trainee) col.copy(SKILL_LOW).lerp(SKILL_HIGH, cur.skill);
      else stressColor(cur.stress, col);
      s.setColorAt(i, col);
    }
    b.instanceMatrix.needsUpdate = true;
    s.instanceMatrix.needsUpdate = true;
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
    if (s.instanceColor) s.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={bodies} args={[undefined, undefined, n]} castShadow>
        <capsuleGeometry args={[0.3, 0.38, 6, 14]} />
        <meshStandardMaterial roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={bars} args={[undefined, undefined, n]}>
        <boxGeometry args={[0.6, 0.07, 0.07]} />
        <meshBasicMaterial />
      </instancedMesh>
    </>
  );
}

/** Desks; a desk whose seat is empty glows red. */
function Desks({ snapshots, clock }: Pick<Props, 'snapshots' | 'clock'>) {
  const n = snapshots[0].seats.length;
  const ref = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const filled = useMemo(() => new THREE.Color('#56607a'), []);
  const empty = useMemo(() => new THREE.Color('#b91c1c'), []);
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const s = snapshots[Math.min(snapshots.length - 1, Math.round(clock.current.t))];
    for (let i = 0; i < n; i++) {
      const [x, z] = deskPos(i);
      tmp.position.set(x, 0.05, z + 0.45);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      const st = s.seats[i].state;
      m.setColorAt(i, st === 'VACANT' || st === 'QUIT' || st === 'TRAINEE' ? empty : filled);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} receiveShadow>
      <boxGeometry args={[0.9, 0.1, 0.35]} />
      <meshStandardMaterial />
    </instancedMesh>
  );
}

function Zones() {
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[LINE_CX, 0, LINE_CZ]} receiveShadow>
        <planeGeometry args={[LINE_W, LINE_D]} />
        <meshStandardMaterial color="#2a3142" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[TRAIN_CX, 0.001, TRAIN_CZ]} receiveShadow>
        <planeGeometry args={[7, 5]} />
        <meshStandardMaterial color="#134e48" />
      </mesh>
      <mesh position={[DOOR[0], 1.1, DOOR[1] + 0.6]}>
        <boxGeometry args={[1.6, 2.2, 0.15]} />
        <meshStandardMaterial color="#7f1d1d" emissive="#7f1d1d" emissiveIntensity={0.4} />
      </mesh>
      <Html position={[LINE_CX, 0, LINE_Z0 + LINE_D - 0.2]} center>
        <span className="rounded bg-black/50 px-2 py-0.5 text-xs whitespace-nowrap text-slate-200">產線工位（紅色＝空缺或新人還沒上線）</span>
      </Html>
      <Html position={[TRAIN_CX, 0, TRAIN_Z0 - 1]} center>
        <span className="rounded bg-black/50 px-2 py-0.5 text-xs whitespace-nowrap text-emerald-200">新人訓練區</span>
      </Html>
      <Html position={[DOOR[0], 2.6, DOOR[1] + 0.6]} center>
        <span className="rounded bg-black/50 px-2 py-0.5 text-xs whitespace-nowrap text-red-200">離職門口</span>
      </Html>
    </>
  );
}

const SCENE_CENTER = new THREE.Vector3(-2.5, 0, 0);

function CameraFit() {
  const { camera, size } = useThree();
  const aspect = size.width / Math.max(1, size.height);
  useEffect(() => {
    const d = Math.max(24, 33 / aspect);
    camera.position.set(SCENE_CENTER.x, d * 0.72, d * 0.7);
    camera.lookAt(SCENE_CENTER);
  }, [camera, aspect]);
  return null;
}

export default function Scene3D(props: Props) {
  if (props.snapshots[0].seats.length > MAX_SEATS) throw new Error(`Scene3D supports up to ${MAX_SEATS} seats`);
  return (
    <div className="relative h-full w-full overflow-hidden">
      <Canvas shadows="percentage" camera={{ position: [-2.5, 20, 20], fov: 45 }} dpr={[1, 2]}>
        <color attach="background" args={['#12151c']} />
        <hemisphereLight args={['#dbe7ff', '#1a1d26', 0.9]} />
        <directionalLight position={[8, 18, 10]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]}>
          <orthographicCamera attach="shadow-camera" args={[-20, 20, 14, -14, 1, 60]} />
        </directionalLight>
        <Zones />
        <Desks snapshots={props.snapshots} clock={props.clock} />
        <People snapshots={props.snapshots} clock={props.clock} />
        <CameraFit />
        <OrbitControls target={SCENE_CENTER} maxPolarAngle={Math.PI / 2.1} />
      </Canvas>
      {props.label && (
        <div className="pointer-events-none absolute top-2 left-2 rounded bg-black/60 px-2 py-1 text-sm font-medium">{props.label}</div>
      )}
    </div>
  );
}
