import { Rgb } from '../types/lumiflow';

/**
 * Exact TypeScript port of LumiFlow core/src/zones.rs & core/src/drivers/bridge.rs.
 * Ring order (clockwise as seen from front, starting bottom-left):
 *   left (bottom -> top), top (left -> right), right (top -> bottom), bottom (right -> left).
 */

export type Rect = [number, number, number, number]; // [x0, y0, x1, y1] in 0..1

export function scaleLayout(
  proportions: [number, number, number, number],
  totalLeds: number
): [number, number, number, number] {
  const n = Math.max(4, Math.round(totalLeds));
  const total = proportions.reduce((a, b) => a + b, 0);
  if (total === 0) return [0, n, 0, 0];

  const exact = proportions.map((v) => (v * n) / total);
  const counts = exact.map((e) => Math.floor(e));
  const order = [0, 1, 2, 3].sort(
    (a, b) => exact[b] - counts[b] - (exact[a] - counts[a])
  );
  let missing = n - counts.reduce((a, b) => a + b, 0);
  for (const idx of order) {
    if (missing <= 0) break;
    counts[idx] += 1;
    missing -= 1;
  }
  return [counts[0], counts[1], counts[2], counts[3]];
}

export function fitLayout(
  layout: [number, number, number, number],
  total: number
): [number, number, number, number] {
  const out: [number, number, number, number] = [...layout];
  let extra = Math.max(0, out.reduce((a, b) => a + b, 0) - total);
  for (let i = 3; i >= 0 && extra > 0; i--) {
    const cut = Math.min(extra, out[i]);
    out[i] -= cut;
    extra -= cut;
  }
  return out;
}

export function zoneRects(
  layout: [number, number, number, number],
  depth: number
): Rect[] {
  const d = Math.min(0.5, Math.max(0.01, depth));
  const [nl, nt, nr, nb] = layout;
  const f = (j: number, n: number) => j / n;
  const out: Rect[] = [];

  for (let j = 0; j < nl; j++) out.push([0, 1 - f(j + 1, nl), d, 1 - f(j, nl)]);
  for (let j = 0; j < nt; j++) out.push([f(j, nt), 0, f(j + 1, nt), d]);
  for (let j = 0; j < nr; j++) out.push([1 - d, f(j, nr), 1, f(j + 1, nr)]);
  for (let j = 0; j < nb; j++) out.push([1 - f(j + 1, nb), 1 - d, 1 - f(j, nb), 1]);

  return out;
}

export function arrange<T>(
  items: T[],
  layout: [number, number, number, number],
  corner: number,
  reverse: boolean,
  rotate: number
): T[] {
  const n = items.length;
  if (n === 0) return [];
  const [l, t, r, b] = layout;
  const shift = (
    reverse ? [0, b + r + t, b + r, b] : [0, l, l + t, l + t + r]
  )[((corner % 4) + 4) % 4];

  const arr = items.slice();
  if (reverse) arr.reverse();
  const k = (((shift + rotate) % n) + n) % n;
  return arr.slice(k).concat(arr.slice(0, k));
}

/**
 * Sample average RGB color along a fractional arc [from, to] of the clockwise screen ring.
 * Matches bridge_main.cpp / protocol.md entertainment area segment mapping.
 */
export function sampleRingSegment(ring: Rgb[], from: number, to: number): Rgb {
  const n = ring.length;
  if (n === 0) return [0, 0, 0];

  const span = to >= from ? to - from : 1 - from + to;
  const steps = Math.max(1, Math.round(span * n));
  let r = 0;
  let g = 0;
  let b = 0;

  for (let s = 0; s < steps; s++) {
    const frac = (from + ((s + 0.5) / steps) * span) % 1;
    const idx = Math.floor(((frac + 1) % 1) * n) % n;
    const c = ring[idx];
    r += c[0];
    g += c[1];
    b += c[2];
  }

  return [
    Math.round(r / steps),
    Math.round(g / steps),
    Math.round(b / steps),
  ];
}

/**
 * Automatically maps a lamp's 2D room position (x, y in 0..100, screen at 50, 36)
 * into clockwise LumiFlow ring fractions [from, to] split across its `segments`.
 *
 * Ring reference (proportions [3,5,3,4]):
 *   Left edge:   0.00 -> 0.20 (center ~0.10)
 *   Top edge:    0.20 -> 0.53 (center ~0.365)
 *   Right edge:  0.53 -> 0.73 (center ~0.63)
 *   Bottom edge: 0.73 -> 1.00 (center ~0.865)
 */
export function computeAutoRingArc(
  x: number,
  y: number,
  segments: number
): [number, number][] {
  const cx = 50;
  const cy = 36;
  const dx = x - cx;
  const dy = y - cy;

  // Angle from bottom-left clockwise:
  // atan2(dy, dx): left = PI, top = -PI/2, right = 0, bottom = +PI/2
  const angle = Math.atan2(dy, dx); // -PI..PI
  // Shift so left (-PI) maps to ~0.10, top (-PI/2) -> ~0.36, right (0) -> ~0.63, bottom (PI/2) -> ~0.86
  let norm = (angle + Math.PI) / (2 * Math.PI); // 0 at left, 0.25 at top, 0.5 at right, 0.75 at bottom
  // Offset by +0.10 so bottom-left corner is 0.0
  norm = (norm + 0.11) % 1;

  // Wider arc for further-away / multi-segment fixtures
  const dist = Math.min(1, Math.hypot(dx, dy) / 55);
  const segCount = Math.max(1, Math.min(8, Math.round(segments)));
  const totalSpan = Math.min(0.45, 0.12 + segCount * 0.045 + dist * 0.08);
  const start = (norm - totalSpan / 2 + 1) % 1;
  const segSpan = totalSpan / segCount;

  const out: [number, number][] = [];
  for (let i = 0; i < segCount; i++) {
    const a = Number(((start + i * segSpan) % 1).toFixed(2));
    const b = Number(((start + (i + 1) * segSpan) % 1).toFixed(2));
    out.push([a, b]);
  }
  return out;
}

/**
 * Computes recommended distance-based calm factor (far lamps look smoother like Hue).
 */
export function computeDistanceHint(x: number, y: number): {
  distNorm: number;
  zoneLabelFr: string;
  zoneLabelEn: string;
} {
  const dx = x - 50;
  const dy = y - 36;
  const distNorm = Math.min(1, Math.hypot(dx, dy) / 55);

  if (Math.abs(dx) > Math.abs(dy) * 1.15) {
    return dx < 0
      ? { distNorm, zoneLabelFr: 'Bord gauche', zoneLabelEn: 'Left edge' }
      : { distNorm, zoneLabelFr: 'Bord droit', zoneLabelEn: 'Right edge' };
  }
  return dy < 0
    ? { distNorm, zoneLabelFr: 'Bord supérieur', zoneLabelEn: 'Top edge' }
    : { distNorm, zoneLabelFr: 'Arrière / Bas', zoneLabelEn: 'Rear / Bottom' };
}
