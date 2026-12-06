import { LumiLamp, EntertainmentArea, LumiFlowSettings, PresetId, Rgb } from '../types/lumiflow';

export const PRESET_VALUES: Record<PresetId, { smooth: number; attack: number }> = {
  responsive: { smooth: 1.0, attack: 1.0 },
  balanced: { smooth: 0.7, attack: 0.9 },
  soft: { smooth: 0.35, attack: 0.6 },
};

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/**
 * Port of LumiFlow core/src/colors.rs color look adjustments:
 * black floor -> saturation boost -> warmth Kelvin shift -> gamma -> brightness.
 */
export function adjustColor(
  rgb: Rgb,
  opts: Pick<LumiFlowSettings, 'brightness' | 'saturation' | 'warmth' | 'gamma' | 'blackFloor'>
): Rgb {
  let [r, g, b] = rgb;
  const maxC = Math.max(r, g, b);
  if (maxC <= opts.blackFloor) return [0, 0, 0];

  // Normalize above black floor
  const scale = 255 / Math.max(1, 255 - opts.blackFloor);
  r = Math.max(0, (r - opts.blackFloor) * scale);
  g = Math.max(0, (g - opts.blackFloor) * scale);
  b = Math.max(0, (b - opts.blackFloor) * scale);

  // Saturation around luma
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  r = luma + (r - luma) * opts.saturation;
  g = luma + (g - luma) * opts.saturation;
  b = luma + (b - luma) * opts.saturation;

  // Warmth (-1 cool blue .. +1 warm amber)
  if (opts.warmth !== 0) {
    const w = opts.warmth;
    r *= 1 + Math.max(0, w) * 0.22 - Math.max(0, -w) * 0.14;
    g *= 1 + Math.max(0, w) * 0.05;
    b *= 1 - Math.max(0, w) * 0.28 + Math.max(0, -w) * 0.24;
  }

  // Gamma + Brightness
  const bri = opts.brightness / 100;
  const invGamma = 1 / Math.max(0.5, opts.gamma);
  const apply = (c: number) => {
    const n = Math.max(0, Math.min(1, c / 255));
    return clamp255(Math.pow(n, invGamma) * 255 * bri);
  };

  return [apply(r), apply(g), apply(b)];
}

export function smoothToward(prev: Rgb, target: Rgb, smooth: number, attack: number): Rgb {
  const prevLuma = prev[0] + prev[1] + prev[2];
  const nextLuma = target[0] + target[1] + target[2];
  const alpha = nextLuma > prevLuma ? attack : smooth;
  const a = Math.max(0.05, Math.min(1, alpha));
  return [
    clamp255(prev[0] + (target[0] - prev[0]) * a),
    clamp255(prev[1] + (target[1] - prev[1]) * a),
    clamp255(prev[2] + (target[2] - prev[2]) * a),
  ];
}

export function hsvToRgb(h: number, s: number, v: number): Rgb {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [clamp255((r + m) * 255), clamp255((g + m) * 255), clamp255((b + m) * 255)];
}

/**
 * Generates LumiFlow's rainbow calibration pattern: first LED white, then red -> violet.
 */
export function buildRainbowTest(count: number, phaseDeg = 0): Rgb[] {
  const out: Rgb[] = [];
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      out.push([255, 255, 255]);
    } else {
      const hue = ((i / Math.max(1, count)) * 300 + phaseDeg) % 360;
      out.push(hsvToRgb(hue, 1, 1));
    }
  }
  return out;
}

/**
 * Generates LumiFlow's sides calibration pattern:
 * left red, top green, right blue, bottom yellow, dark -> bright along travel direction.
 */
export function buildEdgesTest(layout: [number, number, number, number]): Rgb[] {
  const base: Rgb[] = [
    [255, 52, 68], // left red
    [48, 224, 122], // top green
    [64, 140, 255], // right blue
    [255, 206, 56], // bottom yellow
  ];
  const out: Rgb[] = [];
  layout.forEach((n, side) => {
    const [br, bg, bb] = base[side];
    for (let j = 0; j < n; j++) {
      const t = n <= 1 ? 1 : 0.22 + (0.78 * j) / (n - 1);
      out.push([clamp255(br * t), clamp255(bg * t), clamp255(bb * t)]);
    }
  });
  return out;
}

export function rgbCss(c: Rgb, alpha = 1): string {
  return alpha >= 1
    ? `rgb(${c[0]}, ${c[1]}, ${c[2]})`
    : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
}

export function rgbToHex(c: Rgb): string {
  return (
    '#' +
    c
      .map((v) => clamp255(v).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [102, 156, 255];
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Exports exact `lumiflow/bridge/<id>/entertainment` JSON payload conforming to protocol.md.
 */
export function buildBridgeEntertainmentPayload(
  activeAreaId: string,
  areas: EntertainmentArea[],
  lamps: LumiLamp[]
) {
  const payloadAreas: Record<
    string,
    {
      name: string;
      lamps: Array<{
        lamp: number;
        intensity: number;
        smooth: number;
        segments: [number, number][];
      }>;
    }
  > = {};

  for (const area of areas) {
    const areaLamps = lamps
      .filter((l) => area.lampIds.includes(l.uid) && l.enabled)
      .map((l) => ({
        lamp: l.id,
        intensity: Number(l.intensity.toFixed(2)),
        smooth: Number(l.smooth.toFixed(2)),
        segments: l.ringSegments,
      }));

    payloadAreas[area.id] = {
      name: area.name,
      lamps: areaLamps,
    };
  }

  return {
    active: activeAreaId,
    areas: payloadAreas,
  };
}
