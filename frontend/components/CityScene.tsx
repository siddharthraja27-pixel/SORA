"use client";
import { Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { colorOf, fmt, Station } from "@/lib/api";
import { dotTexture, random, still } from "@/lib/three";

export type Column = { station: Station; value: number | null; category: number | null; x: number; z: number };
const HEIGHT = 2.6, RADIUS = 0.55;

function Particles({ count, color, seed }: { count: number; color: string; seed: number }) {
  const ref = useRef<THREE.Points>(null);
  const texture = useMemo(dotTexture, []);
  const positions = useMemo(() => {
    const r = random(seed), out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = r() * Math.PI * 2, radius = Math.sqrt(r()) * RADIUS;
      out.set([Math.cos(angle) * radius, r() * HEIGHT, Math.sin(angle) * radius], i * 3);
    }
    return out;
  }, [count, seed]);
  useFrame((_, dt) => { if (ref.current && !still()) ref.current.rotation.y += dt * 0.15; });
  return (
    <points ref={ref} key={count}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
      <pointsMaterial map={texture} color={color} size={0.085} transparent alphaTest={0.5} />
    </points>
  );
}

const ring = (r: number) => Array.from({ length: 97 }, (_, i) => new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2) * r, 0, Math.sin((i / 96) * Math.PI * 2) * r));

export default function CityScene({ columns, dotsPerUnit, unit, rings, selected, onSelect }: {
  columns: Column[]; dotsPerUnit: number; unit: string; rings: { radius: number; km: number }[]; selected: number; onSelect: (id: number) => void;
}) {
  return (
    <Canvas camera={{ position: [0, 8, 12], fov: 42 }} dpr={[1, 2]}>
      {rings.map((r) => (
        <group key={r.km}>
          <Line points={ring(r.radius)} color="#a9bdc3" lineWidth={1} />
          <Html position={[0, 0, r.radius]} center className="pointer-events-none whitespace-nowrap text-[10px] text-muted">{r.km} km</Html>
        </group>
      ))}
      <Html position={[0, 0, -(rings.at(-1)?.radius ?? 6) - 0.9]} center className="pointer-events-none text-xs font-bold text-muted">N</Html>
      {columns.map((c) => {
        const on = c.station.id === selected;
        return (
          <group key={c.station.id} position={[c.x, 0, c.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} onClick={() => onSelect(c.station.id)}>
              <circleGeometry args={[RADIUS, 48]} /><meshBasicMaterial color={colorOf(c.category)} transparent opacity={0.3} />
            </mesh>
            <mesh position={[0, HEIGHT / 2, 0]} onClick={(e) => { e.stopPropagation(); onSelect(c.station.id); }}
              onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={() => (document.body.style.cursor = "")}>
              <cylinderGeometry args={[RADIUS, RADIUS, HEIGHT, 48, 1, true]} />
              <meshBasicMaterial color={on ? "#0b6e75" : "#8aa3ab"} transparent opacity={on ? 0.16 : 0.06} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            {c.value != null && <Particles count={Math.round(c.value * dotsPerUnit)} color={colorOf(c.category)} seed={c.station.id} />}
            <Html position={[0, HEIGHT + 0.45, 0]} center zIndexRange={[10, 0]}>
              <button onClick={() => onSelect(c.station.id)} className={`glass whitespace-nowrap rounded-lg px-2 py-1 text-xs ${on ? "ring-2 ring-teal" : ""}`}>
                <strong className="block">{c.station.name}</strong>
                <span className="num">{c.value == null ? "No reading" : `${fmt(c.value)} ${unit}`}</span>
              </button>
            </Html>
          </group>
        );
      })}
      <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.05} minDistance={4} maxDistance={30} target={[0, 1, 0]} />
    </Canvas>
  );
}
