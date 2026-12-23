import * as THREE from "three";

export function dotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
  return new THREE.CanvasTexture(c);
}

/** Seeded so the same day always draws the same picture. */
export function random(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

export const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
