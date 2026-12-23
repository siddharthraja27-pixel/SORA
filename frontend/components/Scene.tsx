"use client";
import { ContactShadows } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Component, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { dotTexture, random, still } from "@/lib/three";

export type Activity = "walk" | "run" | "cycle" | "sport";
export type SceneState = { activity: Activity; level: number | null; category: number | null; pm25: number | null };
type Motion = "stand" | "indoors" | "stroll" | "walk" | "run" | "cycle" | "sport";

// Sky colour and daylight per CPCB category: cleaner days are bluer and brighter.
const SKY = ["#e4f3f8", "#eaf2ec", "#f0eddf", "#eae2d8", "#d9d0cd", "#c8bec2"];
const LIGHT = [2.3, 2.1, 1.8, 1.55, 1.25, 1.05];
const SKIN = "#fbfbf9";

/** The figure acts out the engine's recommendation level. It is an illustration, not a health model. */
export function motionFor({ activity, level }: SceneState): Motion {
  if (level == null) return "stand";
  if (level >= 3) return "indoors";
  if (level === 2) return activity === "cycle" ? "cycle" : "stroll";
  return activity;
}

const SPEED: Record<Motion, number> = { stand: 0, indoors: 0, stroll: 2.6, walk: 4.4, run: 8.4, cycle: 5, sport: 4 };
const TRAVEL: Record<Motion, number> = { stand: 0, indoors: 0, stroll: 0.45, walk: 0.85, run: 2.4, cycle: 3, sport: 0 };

function Limb({ length, radius }: { length: number; radius: number }) {
  return (
    <mesh position={[0, -length / 2, 0]} castShadow>
      <capsuleGeometry args={[radius, length - radius, 6, 14]} />
      <meshStandardMaterial color={SKIN} roughness={0.65} />
    </mesh>
  );
}

const L = { thigh: 0.5, shin: 0.5, upper: 0.36, fore: 0.34, torso: 0.56 };

/** Two-bone reach in the side plane. Angles are measured from straight down, positive forwards. */
function reach(from: [number, number], to: [number, number], a: number, b: number, bend: 1 | -1) {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const d = Math.min(Math.hypot(dx, dy), a + b - 0.001);
  const first = Math.atan2(dx, -dy) + bend * Math.acos(THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const second = -bend * (Math.PI - Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)));
  return [first, second];
}

function Figure({ motion, level }: { motion: Motion; level: number | null }) {
  const refs = useRef<Record<string, THREE.Object3D | null>>({});
  const bind = (name: string) => (node: THREE.Object3D | null) => { refs.current[name] = node; };
  const phase = useRef(1);
  useFrame((state, dt) => {
    const r = refs.current;
    if (!r.pelvis) return;
    if (!still()) phase.current += Math.min(dt, 0.05) * SPEED[motion] * (motion === "cycle" && level === 2 ? 0.55 : 1);
    const p = phase.current, breathe = still() ? 0 : Math.sin(state.clock.elapsedTime * 1.6) * 0.008;
    let y = 1.02, x = 0, lean = 0, head = 0;
    const legs: [number, number][] = [[0, 0], [0, 0]], arms: [number, number][] = [[0.05, 0.12], [-0.05, 0.12]];
    if (motion === "cycle") {
      x = -0.22; y = 1.08; lean = level === 2 ? -0.45 : -0.62;
      [0, 1].forEach((i) => {
        const a = -p + i * Math.PI;
        const [hip, knee] = reach([x, y], [Math.cos(a) * 0.17, 0.44 + Math.sin(a) * 0.17], L.thigh, L.shin, 1);
        legs[i] = [hip, knee];
      });
      const shoulder: [number, number] = [x + Math.sin(-lean) * 0.5, y + Math.cos(lean) * 0.5];
      const [upper, elbow] = reach(shoulder, [0.5, 1.12], L.upper, L.fore, -1);
      arms[0] = arms[1] = [upper - lean, elbow];
    } else if (motion === "sport") {
      const kick = Math.max(0, Math.sin(p));
      y = 1.02 + Math.abs(Math.sin(p)) * 0.03;
      legs[0] = [kick * 1.0, -kick * 1.1];
      legs[1] = [-0.06, -0.08];
      arms[0] = [-0.4 - kick * 0.4, 0.7]; arms[1] = [0.35 + kick * 0.4, 0.8];
      lean = -0.04; head = -0.18;
      r.ball?.position.set(0.55, 0.62 + Math.abs(Math.cos(p / 2 + 0.8)) * 0.55, 0.12);
    } else if (motion === "walk" || motion === "run" || motion === "stroll") {
      const run = motion === "run", slow = motion === "stroll";
      const swing = run ? 0.85 : slow ? 0.28 : 0.46, bend = run ? 1.7 : slow ? 0.5 : 0.85;
      [0, 1].forEach((i) => {
        const q = p + i * Math.PI;
        legs[i] = [Math.sin(q) * swing + (run ? 0.15 : 0), -Math.max(0, Math.cos(q)) * bend - 0.06];
        arms[i] = [-Math.sin(q) * swing * (run ? 1.1 : 0.75), run ? 1.6 : 0.2];
      });
      y = 1.0 + Math.abs(Math.cos(p)) * (run ? 0.09 : 0.035);
      lean = run ? -0.24 : slow ? -0.07 : -0.05;
      head = slow ? -0.2 : 0;
    }
    r.pelvis.position.set(x, y + breathe, 0);
    r.torso!.rotation.z = lean;
    r.head!.rotation.z = head;
    [0, 1].forEach((i) => {
      r[`hip${i}`]!.rotation.z = legs[i][0];
      r[`knee${i}`]!.rotation.z = legs[i][1];
      r[`shoulder${i}`]!.rotation.z = arms[i][0];
      r[`elbow${i}`]!.rotation.z = arms[i][1];
    });
  });

  return (
    <group>
      <group ref={bind("pelvis")}>
        <mesh castShadow><sphereGeometry args={[0.14, 20, 16]} /><meshStandardMaterial color={SKIN} roughness={0.65} /></mesh>
        {[0, 1].map((i) => (
          <group key={i} ref={bind(`hip${i}`)} position={[0, -0.02, i ? -0.11 : 0.11]}>
            <Limb length={L.thigh} radius={0.085} />
            <group ref={bind(`knee${i}`)} position={[0, -L.thigh, 0]}>
              <Limb length={L.shin} radius={0.065} />
              <mesh position={[0.07, -L.shin, 0]} castShadow><boxGeometry args={[0.22, 0.07, 0.11]} /><meshStandardMaterial color="#e3e8e8" /></mesh>
            </group>
          </group>
        ))}
        <group ref={bind("torso")}>
          <mesh position={[0, L.torso / 2 + 0.04, 0]} castShadow><capsuleGeometry args={[0.15, L.torso - 0.22, 8, 20]} /><meshStandardMaterial color={SKIN} roughness={0.65} /></mesh>
          <group ref={bind("head")} position={[0, L.torso + 0.05, 0]}>
            <mesh position={[0.02, 0.2, 0]} castShadow><sphereGeometry args={[0.15, 28, 24]} /><meshStandardMaterial color={SKIN} roughness={0.6} /></mesh>
          </group>
          {[0, 1].map((i) => (
            <group key={i} ref={bind(`shoulder${i}`)} position={[0, L.torso - 0.06, i ? -0.22 : 0.22]}>
              <Limb length={L.upper} radius={0.058} />
              <group ref={bind(`elbow${i}`)} position={[0, -L.upper, 0]}><Limb length={L.fore} radius={0.048} /></group>
            </group>
          ))}
        </group>
      </group>
      {motion === "sport" && <mesh ref={bind("ball")} castShadow><sphereGeometry args={[0.13, 24, 20]} /><meshStandardMaterial color="#0b6e75" roughness={0.5} /></mesh>}
    </group>
  );
}

function Bicycle({ level }: { level: number | null }) {
  const wheels = useRef<(THREE.Group | null)[]>([]);
  const crank = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (still()) return;
    const spin = Math.min(dt, 0.05) * (level === 2 ? 0.55 : 1) * SPEED.cycle;
    wheels.current.forEach((w) => { if (w) w.rotation.z -= spin * 1.4; });
    if (crank.current) crank.current.rotation.z -= spin;
  });
  const frame: [[number, number], [number, number]][] = [
    [[-0.66, 0.44], [0, 0.44]], [[0, 0.44], [-0.24, 1.0]], [[-0.24, 0.96], [-0.66, 0.44]],
    [[0, 0.44], [0.46, 0.96]], [[-0.22, 0.93], [0.46, 0.96]], [[0.66, 0.44], [0.46, 1.12]],
  ];
  return (
    <group>
      {[-0.66, 0.66].map((x, i) => (
        <group key={x} position={[x, 0.44, 0]} ref={(n) => { wheels.current[i] = n; }}>
          <mesh castShadow><torusGeometry args={[0.41, 0.028, 10, 56]} /><meshStandardMaterial color="#48606a" /></mesh>
          {[0, 1, 2].map((s) => <mesh key={s} rotation={[0, 0, (s * Math.PI) / 3]}><boxGeometry args={[0.8, 0.008, 0.008]} /><meshStandardMaterial color="#8fa3aa" /></mesh>)}
        </group>
      ))}
      {frame.map(([a, b], i) => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        return (
          <mesh key={i} position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]} rotation={[0, 0, Math.atan2(dy, dx) - Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.025, 0.025, Math.hypot(dx, dy), 10]} /><meshStandardMaterial color="#0b6e75" />
          </mesh>
        );
      })}
      <group ref={crank} position={[0, 0.44, 0]}><mesh><boxGeometry args={[0.34, 0.025, 0.2]} /><meshStandardMaterial color="#48606a" /></mesh></group>
      <mesh position={[-0.25, 1.02, 0]}><boxGeometry args={[0.2, 0.04, 0.09]} /><meshStandardMaterial color="#48606a" /></mesh>
      <mesh position={[0.48, 1.13, 0]}><boxGeometry args={[0.04, 0.04, 0.52]} /><meshStandardMaterial color="#48606a" /></mesh>
    </group>
  );
}

/** Trees and stones slide past so the figure reads as moving forwards while staying framed. */
function Landscape({ speed }: { speed: number }) {
  const items = useMemo(() => {
    const r = random(41);
    return Array.from({ length: 26 }, (_, i) => ({
      x: -13 + i + r() * 0.6, z: i % 4 === 0 ? 1.6 + r() * 1.2 : -1.7 - r() * 4, s: 0.55 + r() * 0.7,
      kind: i % 4 === 0 ? "stone" : i % 3 === 0 ? "cone" : "tree",
    }));
  }, []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    if (still() || !speed) return;
    refs.current.forEach((g) => { if (g) { g.position.x -= Math.min(dt, 0.05) * speed; if (g.position.x < -13) g.position.x += 26; } });
  });
  return (
    <>
      {items.map((t, i) => (
        <group key={i} ref={(n) => { refs.current[i] = n; }} position={[t.x, 0, t.z]} scale={t.s}>
          {t.kind === "stone" ? (
            <mesh position={[0, 0.07, 0]} scale={[1.4, 0.6, 1]} castShadow><dodecahedronGeometry args={[0.16]} /><meshStandardMaterial color="#cfd9da" flatShading /></mesh>
          ) : (
            <>
              <mesh position={[0, 0.45, 0]} castShadow><cylinderGeometry args={[0.035, 0.05, 0.9, 8]} /><meshStandardMaterial color="#b9c6c8" /></mesh>
              <mesh position={[0, t.kind === "cone" ? 1.45 : 1.3, 0]} castShadow>
                {t.kind === "cone" ? <coneGeometry args={[0.45, 1.5, 24]} /> : <sphereGeometry args={[0.55, 24, 20]} />}
                <meshStandardMaterial color="#e9efee" roughness={0.9} />
              </mesh>
            </>
          )}
        </group>
      ))}
    </>
  );
}

function Skyline() {
  const blocks = useMemo(() => {
    const r = random(97);
    return Array.from({ length: 18 }, (_, i) => ({ x: -17 + i * 2 + r(), z: -9 - r() * 7, h: 1.2 + r() * 3.4, w: 0.8 + r() * 0.9 }));
  }, []);
  return (
    <>{blocks.map((b, i) => (
      <mesh key={i} position={[b.x, b.h / 2, b.z]}><boxGeometry args={[b.w, b.h, b.w]} /><meshStandardMaterial color="#aebfc4" /></mesh>
    ))}</>
  );
}

/** One speck per microgram of PM2.5, up to 600. Kept outside the shelter when the figure is indoors. */
function Specks({ count, indoors }: { count: number; indoors: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const texture = useMemo(dotTexture, []);
  const positions = useMemo(() => {
    const r = random(7), out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      let x = 0, y = 0, z = 0;
      do { x = (r() - 0.5) * 11; y = 0.1 + r() * 3.6; z = (r() - 0.5) * 5; }
      while (indoors && Math.abs(x) < 1.35 && Math.abs(z) < 1.1 && y < 2.75);
      out.set([x, y, z], i * 3);
    }
    return out;
  }, [count, indoors]);
  useFrame((state) => {
    if (ref.current && !still()) {
      ref.current.position.x = Math.sin(state.clock.elapsedTime * 0.12) * 0.25;
      ref.current.position.y = Math.sin(state.clock.elapsedTime * 0.3) * 0.06;
    }
  });
  return (
    <points ref={ref} key={`${count}${indoors}`}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
      <pointsMaterial map={texture} color="#76655f" size={0.035} transparent opacity={0.8} alphaTest={0.3} />
    </points>
  );
}

function Shelter() {
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(2.4, 2.5, 1.9)), []);
  return (
    <group>
      <lineSegments geometry={edges} position={[0, 1.26, 0]}><lineBasicMaterial color="#48606a" /></lineSegments>
      <mesh position={[0, 1.26, -0.95]}><planeGeometry args={[2.4, 2.5]} /><meshStandardMaterial color="#ffffff" transparent opacity={0.55} /></mesh>
      <mesh position={[0, 2.54, 0]} castShadow><boxGeometry args={[2.55, 0.08, 2.05]} /><meshStandardMaterial color="#f4f6f5" /></mesh>
      <mesh position={[0, 0.02, 0]} receiveShadow><boxGeometry args={[2.4, 0.04, 1.9]} /><meshStandardMaterial color="#f7f7f4" /></mesh>
    </group>
  );
}

function Rig({ motion, turn }: { motion: Motion; turn: React.RefObject<number> }) {
  const goal = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, dt) => {
    const distance = motion === "indoors" ? 6.6 : motion === "cycle" || motion === "run" ? 6.4 : 5.6;
    // Narrow screens stand further back so the whole figure stays in frame.
    const d = distance * Math.max(1, 1.05 / (state.size.width / state.size.height));
    const angle = 0.42 + turn.current!;
    goal.set(Math.sin(angle) * d, motion === "indoors" ? 2.3 : 1.95, Math.cos(angle) * d);
    state.camera.position.lerp(goal, still() ? 1 : 1 - Math.pow(0.02, dt));
    state.camera.lookAt(0, 1.12, 0);
  });
  return null;
}

class Fallback extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p className="flex h-full items-center justify-center p-8 text-center text-muted">The 3D view can&apos;t run in this browser. Everything it shows is written beside it.</p>
      : this.props.children;
  }
}

export default function Scene(props: SceneState) {
  const motion = motionFor(props);
  const c = props.category ?? 1;
  const sky = SKY[c];
  const pm = props.pm25 ?? 0;
  const turn = useRef(0);
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <div className="h-full w-full cursor-grab touch-pan-y active:cursor-grabbing" role="img"
      aria-label={`Illustration: a white figure ${motion === "indoors" ? "standing indoors" : motion === "stand" ? "standing still" : motion === "stroll" ? "walking slowly" : motion} in a landscape with ${Math.round(pm)} specks of fine particles`}
      style={{ background: `linear-gradient(to bottom, ${sky}, #f6f8f8 75%)` }}
      onPointerDown={(e) => setDrag(e.clientX - turn.current * 300)}
      onPointerMove={(e) => { if (drag != null) turn.current = THREE.MathUtils.clamp((e.clientX - drag) / 300, -0.9, 0.9); }}
      onPointerUp={() => setDrag(null)} onPointerLeave={() => setDrag(null)}>
      <Fallback>
        <Canvas shadows camera={{ position: [2.4, 2, 5.4], fov: 36 }} dpr={[1, 2]} gl={{ alpha: true }}>
          <fog attach="fog" args={[sky, 6, 36 - Math.min(pm, 300) * 0.082]} />
          <hemisphereLight args={["#ffffff", "#9fb0b4", LIGHT[c]]} />
          <directionalLight position={[3, 6, 4]} intensity={LIGHT[c] * 0.7} castShadow shadow-mapSize={[1024, 1024]} />
          <mesh position={[5.5, 5.2, -14]}><sphereGeometry args={[0.9, 32, 24]} /><meshBasicMaterial color={c < 3 ? "#ffe7ae" : "#e4b9a0"} transparent opacity={1 - c * 0.13} fog={false} /></mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[40, 72]} /><meshStandardMaterial color="#e6ecec" /></mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} receiveShadow><planeGeometry args={[60, 1.5]} /><meshStandardMaterial color="#f4f5f3" /></mesh>
          <Skyline />
          <Landscape speed={TRAVEL[motion]} />
          {motion === "indoors" && <Shelter />}
          {motion === "cycle" && <Bicycle level={props.level} />}
          <Figure motion={motion} level={props.level} />
          <Specks count={Math.min(600, Math.round(pm))} indoors={motion === "indoors"} />
          <ContactShadows position={[0, 0.045, 0]} opacity={0.35} scale={6} blur={2.2} far={2.5} />
          <Rig motion={motion} turn={turn} />
        </Canvas>
      </Fallback>
    </div>
  );
}
