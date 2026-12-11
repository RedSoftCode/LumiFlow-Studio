import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  LumiLamp,
  LumiFlowSettings,
  Rgb,
  SceneSourceId,
  SyncMode,
} from '../types/lumiflow';
import {
  fitLayout,
  sampleRingSegment,
  scaleLayout,
  zoneRects,
} from './zones';
import {
  adjustColor,
  buildEdgesTest,
  buildRainbowTest,
  smoothToward,
} from './colorMath';

export interface EdgeGlow {
  left: Rgb;
  top: Rgb;
  right: Rgb;
  bottom: Rgb;
}

export interface EngineOutput {
  ringColors: Rgb[];
  lampColors: Record<string, Rgb[]>;
  edgeGlow: EdgeGlow;
  effectiveLayout: [number, number, number, number];
  measuredFps: number;
  screenStreamActive: boolean;
  screenError: string | null;
  startScreenCapture: () => Promise<void>;
  stopScreenCapture: () => void;
  attachPreviewCanvas: (canvas: HTMLCanvasElement | null) => void;
  attachRingCanvas: (canvas: HTMLCanvasElement | null) => void;
}

const SAMPLE_W = 80;
const SAMPLE_H = 45;

function drawProceduralScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  source: SceneSourceId
) {
  ctx.fillStyle = '#070911';
  ctx.fillRect(0, 0, w, h);

  if (source === 'aurora') {
    const g1 = ctx.createRadialGradient(
      w * (0.25 + 0.2 * Math.sin(t * 0.55)),
      h * (0.3 + 0.18 * Math.cos(t * 0.42)),
      2,
      w * 0.35,
      h * 0.4,
      w * 0.72
    );
    g1.addColorStop(0, '#36f5b7');
    g1.addColorStop(0.45, '#3b7bff');
    g1.addColorStop(1, 'rgba(12, 16, 36, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(
      w * (0.75 + 0.16 * Math.cos(t * 0.48)),
      h * (0.65 + 0.2 * Math.sin(t * 0.62)),
      2,
      w * 0.7,
      h * 0.6,
      w * 0.65
    );
    g2.addColorStop(0, '#a86bff');
    g2.addColorStop(0.5, '#ff5aa5');
    g2.addColorStop(1, 'rgba(12, 16, 36, 0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  } else if (source === 'cinema') {
    const sky = ctx.createLinearGradient(0, 0, w, h);
    const shift = Math.sin(t * 0.35) * 0.15;
    sky.addColorStop(0, '#1c3b8c');
    sky.addColorStop(0.42 + shift, '#8e4585');
    sky.addColorStop(0.72, '#f97b4b');
    sky.addColorStop(1, '#ffcf6b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const sun = ctx.createRadialGradient(
      w * (0.5 + 0.25 * Math.sin(t * 0.28)),
      h * (0.58 + 0.1 * Math.cos(t * 0.32)),
      1,
      w * 0.5,
      h * 0.6,
      w * 0.48
    );
    sun.addColorStop(0, 'rgba(255, 228, 148, 0.95)');
    sun.addColorStop(0.45, 'rgba(255, 118, 84, 0.55)');
    sun.addColorStop(1, 'rgba(20, 24, 52, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  } else if (source === 'gaming') {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0a1228');
    bg.addColorStop(1, '#1a0c2e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'screen';
    const orbs = [
      { x: 0.15 + 0.7 * ((t * 0.42) % 1), y: 0.22 + 0.55 * Math.sin(t * 1.9), c: '#00d2ff', r: 0.34 },
      { x: 0.85 - 0.7 * ((t * 0.35 + 0.3) % 1), y: 0.72 + 0.2 * Math.cos(t * 2.2), c: '#ff3b7f', r: 0.38 },
      { x: 0.5 + 0.42 * Math.cos(t * 1.4), y: 0.5 + 0.38 * Math.sin(t * 1.7), c: '#7a5cff', r: 0.32 },
      { x: 0.2 + 0.6 * Math.abs(Math.sin(t * 1.1)), y: 0.85, c: '#ffb830', r: 0.26 },
    ];
    for (const o of orbs) {
      const grad = ctx.createRadialGradient(w * o.x, h * o.y, 1, w * o.x, h * o.y, w * o.r);
      grad.addColorStop(0, o.c);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalCompositeOperation = 'source-over';
  } else {
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#2a1110');
    base.addColorStop(0.55, '#8a2b14');
    base.addColorStop(1, '#ff9138');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      const fx = w * (0.18 + i * 0.22 + 0.04 * Math.sin(t * (2.2 + i)));
      const fy = h * (0.72 - 0.16 * Math.abs(Math.sin(t * (1.7 + i * 0.4))));
      const rad = w * (0.24 + 0.05 * Math.sin(t * 3.1 + i));
      const g = ctx.createRadialGradient(fx, fy, 1, fx, fy, rad);
      g.addColorStop(0, i % 2 === 0 ? '#ffd26f' : '#ff6f3c');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

function paintRingCanvas(
  canvas: HTMLCanvasElement,
  ring: Rgb[],
  layout: [number, number, number, number],
  running: boolean
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const [nl, nt, nr, nb] = layout;
  const X0 = W * 0.12;
  const Y0 = H * 0.1592;
  const SW = W * 0.76;
  const SH = H * 0.6815;
  const THICK = 11;
  const GAP = 12;
  const INSET = 10;

  const rects: Array<[number, number, number, number, Rgb]> = [];
  let idx = 0;

  // Left edge (bottom -> top)
  const leftSpan = SH - INSET * 2;
  for (let j = 0; j < nl; j++) {
    const seg = leftSpan / Math.max(1, nl);
    const pad = seg > 7 ? 2.5 : 1;
    const h = Math.max(2, seg - pad);
    const y = Y0 + SH - INSET - (j + 1) * seg + pad * 0.5;
    rects.push([X0 - GAP - THICK, y, THICK, h, ring[idx++] || [28, 36, 56]]);
  }
  // Top edge (left -> right)
  const topSpan = SW - INSET * 2;
  for (let j = 0; j < nt; j++) {
    const seg = topSpan / Math.max(1, nt);
    const pad = seg > 7 ? 2.5 : 1;
    const w = Math.max(2, seg - pad);
    const x = X0 + INSET + j * seg + pad * 0.5;
    rects.push([x, Y0 - GAP - THICK, w, THICK, ring[idx++] || [28, 36, 56]]);
  }
  // Right edge (top -> bottom)
  const rightSpan = SH - INSET * 2;
  for (let j = 0; j < nr; j++) {
    const seg = rightSpan / Math.max(1, nr);
    const pad = seg > 7 ? 2.5 : 1;
    const h = Math.max(2, seg - pad);
    const y = Y0 + INSET + j * seg + pad * 0.5;
    rects.push([X0 + SW + GAP, y, THICK, h, ring[idx++] || [28, 36, 56]]);
  }
  // Bottom edge (right -> left)
  const bottomSpan = SW - INSET * 2;
  for (let j = 0; j < nb; j++) {
    const seg = bottomSpan / Math.max(1, nb);
    const pad = seg > 7 ? 2.5 : 1;
    const w = Math.max(2, seg - pad);
    const x = X0 + SW - INSET - (j + 1) * seg + pad * 0.5;
    rects.push([x, Y0 + SH + GAP, w, THICK, ring[idx++] || [28, 36, 56]]);
  }

  // Soft radial-gradient ambient light halo (WebKitGTK/Safari safe — no ctx.filter)
  if (running && rects.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const stride = Math.max(1, Math.floor(rects.length / 28));
    const haloRadius = W * 0.11;
    for (let i = 0; i < rects.length; i += stride) {
      const [x, y, w, h, c] = rects[i];
      const maxCh = Math.max(c[0], c[1], c[2]);
      if (maxCh < 12) continue;
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const alpha = Math.min(0.42, (maxCh / 255) * 0.36);
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, haloRadius);
      grad.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${alpha})`);
      grad.addColorStop(0.45, `rgba(${c[0]},${c[1]},${c[2]},${alpha * 0.42})`);
      grad.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Crisp individual LED bars
  ctx.save();
  ctx.globalAlpha = running ? 0.96 : 0.28;
  for (let i = 0; i < rects.length; i++) {
    const [x, y, w, h, c] = rects[i];
    ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, 4.5);
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.fill();
  }
  ctx.restore();
}

function ringDelta(a: Rgb[], b: Rgb[]): number {
  if (a.length !== b.length) return 999;
  let maxDiff = 0;
  for (let i = 0; i < a.length; i += 2) {
    const d =
      Math.abs(a[i][0] - b[i][0]) +
      Math.abs(a[i][1] - b[i][1]) +
      Math.abs(a[i][2] - b[i][2]);
    if (d > maxDiff) maxDiff = d;
  }
  return maxDiff;
}

export function useLumiFlowEngine(
  running: boolean,
  mode: SyncMode,
  source: SceneSourceId,
  settings: LumiFlowSettings,
  lamps: LumiLamp[],
  onSourceChange?: (s: SceneSourceId) => void,
  desktopRingColors?: Rgb[] | null,
  desktopFps?: number | null
): EngineOutput {
  const effectiveLayout: [number, number, number, number] = useMemo(() => {
    const total = Math.max(1, Math.min(settings.leds, 1000));
    if (settings.layoutMode === 'manual') {
      const fitted = fitLayout(settings.layout, total);
      if (fitted[0] + fitted[1] + fitted[2] + fitted[3] > 0) {
        return fitted;
      }
    }
    return scaleLayout([3, 5, 3, 4], total);
  }, [settings.layoutMode, settings.leds, settings.layout]);

  const precomputedZones = useMemo(() => {
    const rects = zoneRects(effectiveLayout, settings.depth);
    return rects.map(([x0, y0, x1, y1]) => {
      const ix0 = Math.max(0, Math.floor(x0 * SAMPLE_W));
      const iy0 = Math.max(0, Math.floor(y0 * SAMPLE_H));
      const ix1 = Math.min(SAMPLE_W, Math.max(ix0 + 1, Math.ceil(x1 * SAMPLE_W)));
      const iy1 = Math.min(SAMPLE_H, Math.max(iy0 + 1, Math.ceil(y1 * SAMPLE_H)));
      return [ix0, iy0, ix1, iy1] as const;
    });
  }, [effectiveLayout, settings.depth]);

  const ringCount = effectiveLayout[0] + effectiveLayout[1] + effectiveLayout[2] + effectiveLayout[3];

  const [ringColors, setRingColors] = useState<Rgb[]>(() =>
    Array.from({ length: ringCount }, () => [20, 28, 48] as Rgb)
  );
  const [lampColors, setLampColors] = useState<Record<string, Rgb[]>>({});
  const [edgeGlow, setEdgeGlow] = useState<EdgeGlow>({
    left: [90, 118, 255],
    top: [110, 152, 255],
    right: [160, 110, 255],
    bottom: [76, 134, 255],
  });
  const [measuredFps, setMeasuredFps] = useState<number>(60);
  const [screenStreamActive, setScreenStreamActive] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);

  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevRingRef = useRef<Rgb[]>([]);
  const lastReactRingRef = useRef<Rgb[]>([]);
  const prevLampRef = useRef<Record<string, Rgb[]>>({});

  const settingsRef = useRef(settings);
  const lampsRef = useRef(lamps);
  const modeRef = useRef(mode);
  const sourceRef = useRef(source);
  const runningRef = useRef(running);
  const layoutRef = useRef(effectiveLayout);
  const zonesRef = useRef(precomputedZones);
  const desktopRingRef = useRef<Rgb[] | null>(desktopRingColors ?? null);
  const desktopFpsRef = useRef<number | null>(desktopFps ?? null);

  settingsRef.current = settings;
  lampsRef.current = lamps;
  modeRef.current = mode;
  sourceRef.current = source;
  runningRef.current = running;
  layoutRef.current = effectiveLayout;
  zonesRef.current = precomputedZones;
  desktopRingRef.current = desktopRingColors ?? null;
  desktopFpsRef.current = desktopFps ?? null;

  const attachPreviewCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    previewCanvasRef.current = canvas;
  }, []);

  const attachRingCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    ringCanvasRef.current = canvas;
    if (canvas && prevRingRef.current.length > 0) {
      paintRingCanvas(canvas, prevRingRef.current, layoutRef.current, runningRef.current);
    }
  }, []);

  const stopScreenCapture = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScreenStreamActive(false);
    if (sourceRef.current === 'screen' && onSourceChange) {
      onSourceChange('aurora');
    }
  }, [onSourceChange]);

  const startScreenCapture = useCallback(async () => {
    setScreenError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setScreenError(
        'La capture d’écran navigateur n’est pas disponible dans cet environnement.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 60 } },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      streamRef.current = stream;
      videoRef.current = video;
      setScreenStreamActive(true);
      onSourceChange?.('screen');

      const [track] = stream.getVideoTracks();
      if (track) {
        track.onended = () => {
          stopScreenCapture();
        };
      }
    } catch {
      setScreenError(
        'Capture annulée ou bloquée par les permissions du navigateur.'
      );
    }
  }, [onSourceChange, stopScreenCapture]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!offscreenRef.current) {
      const c = document.createElement('canvas');
      c.width = SAMPLE_W;
      c.height = SAMPLE_H;
      offscreenRef.current = c;
    }

    let rafId = 0;
    let lastTick = performance.now();
    let lastUiCommit = lastTick;
    let lastGlowCommit = lastTick;
    const startTime = lastTick;
    let frames = 0;
    let fpsClock = lastTick;
    let hidden = document.hidden;

    const onVisibility = () => {
      hidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibility);

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (hidden) return;

      const minInterval = runningRef.current ? 32 : 140;
      if (now - lastTick < minInterval) return;
      lastTick = now;

      frames++;
      if (now - fpsClock >= 1000) {
        const realFps = desktopFpsRef.current;
        if (typeof realFps === 'number' && realFps >= 0) {
          setMeasuredFps(runningRef.current ? Math.round(realFps) : 0);
        } else {
          setMeasuredFps(runningRef.current ? Math.min(60, Math.round(frames * 2)) : 0);
        }
        frames = 0;
        fpsClock = now;
      }

      const curSettings = settingsRef.current;
      const curLayout = layoutRef.current;
      const curZones = zonesRef.current;
      const curLamps = lampsRef.current;
      const curMode = modeRef.current;
      const curSource = sourceRef.current;
      const isRunning = runningRef.current;
      const n = curLayout[0] + curLayout[1] + curLayout[2] + curLayout[3];
      const t = (now - startTime) / 1000;

      const off = offscreenRef.current!;
      const ctx = off.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const hasLiveVideo =
        curSource === 'screen' &&
        videoRef.current &&
        videoRef.current.readyState >= 2;

      if (isRunning && curMode === 'sync') {
        if (hasLiveVideo && videoRef.current) {
          ctx.drawImage(videoRef.current, 0, 0, SAMPLE_W, SAMPLE_H);
        } else {
          drawProceduralScene(ctx, SAMPLE_W, SAMPLE_H, t, curSource === 'screen' ? 'aurora' : curSource);
        }

        const pv = previewCanvasRef.current;
        if (pv) {
          const pvCtx = pv.getContext('2d');
          if (pvCtx) {
            if (hasLiveVideo && videoRef.current) {
              pvCtx.drawImage(videoRef.current, 0, 0, pv.width, pv.height);
            } else {
              drawProceduralScene(pvCtx, pv.width, pv.height, t, curSource === 'screen' ? 'aurora' : curSource);
            }
          }
        }
      }

      let targetRing: Rgb[] = [];
      const extRing = desktopRingRef.current;

      if (!isRunning) {
        targetRing = Array.from({ length: n }, () => [14, 18, 30] as Rgb);
      } else if (extRing && extRing.length > 0 && curMode === 'sync') {
        targetRing = Array.from({ length: n }, (_, i) => {
          const srcIdx = Math.min(extRing.length - 1, Math.floor((i * extRing.length) / Math.max(1, n)));
          return extRing[srcIdx];
        });
      } else if (curMode === 'rainbow') {
        targetRing = buildRainbowTest(n, (t * 48) % 360);
      } else if (curMode === 'edges') {
        targetRing = buildEdgesTest(curLayout);
      } else if (curMode === 'ambient') {
        const c1 = curSettings.ambientColor;
        const c2 = curSettings.ambientSecondary;
        const bri = curSettings.brightness / 100;
        for (let i = 0; i < n; i++) {
          const wave = 0.5 + 0.5 * Math.sin((i / Math.max(1, n)) * Math.PI * 2 + t * 0.45);
          targetRing.push([
            Math.round((c1[0] * (1 - wave) + c2[0] * wave) * bri),
            Math.round((c1[1] * (1 - wave) + c2[1] * wave) * bri),
            Math.round((c1[2] * (1 - wave) + c2[2] * wave) * bri),
          ]);
        }
      } else {
        const imgData = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
        const sampled: Rgb[] = new Array(curZones.length);
        for (let zi = 0; zi < curZones.length; zi++) {
          const [ix0, iy0, ix1, iy1] = curZones[zi];
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let cnt = 0;
          for (let y = iy0; y < iy1; y++) {
            let p = (y * SAMPLE_W + ix0) * 4;
            for (let x = ix0; x < ix1; x++) {
              sr += imgData[p];
              sg += imgData[p + 1];
              sb += imgData[p + 2];
              p += 4;
              cnt++;
            }
          }
          sampled[zi] =
            cnt === 0
              ? [0, 0, 0]
              : adjustColor([sr / cnt, sg / cnt, sb / cnt], curSettings);
        }

        if (curSettings.singleColor && sampled.length > 0) {
          let sr = 0, sg = 0, sb = 0;
          for (let i = 0; i < sampled.length; i++) {
            sr += sampled[i][0];
            sg += sampled[i][1];
            sb += sampled[i][2];
          }
          const avg: Rgb = [
            Math.round(sr / sampled.length),
            Math.round(sg / sampled.length),
            Math.round(sb / sampled.length),
          ];
          targetRing = sampled.map(() => avg);
        } else {
          targetRing = sampled;
        }
      }

      const prev = prevRingRef.current;
      const smoothedRing: Rgb[] = targetRing.map((c, idx) => {
        if (!prev[idx] || curMode === 'rainbow' || curMode === 'edges') return c;
        return smoothToward(prev[idx], c, curSettings.smooth * 0.45, curSettings.attack * 0.55);
      });
      prevRingRef.current = smoothedRing;

      if (ringCanvasRef.current) {
        paintRingCanvas(ringCanvasRef.current, smoothedRing, curLayout, isRunning);
      }

      const nextLampColors: Record<string, Rgb[]> = {};
      const nowMs = Date.now();
      let anyIdentifying = false;
      for (const lamp of curLamps) {
        const prevSegs = prevLampRef.current[lamp.uid] || [];
        const isIdentifying = !!(lamp.identifyingUntil && lamp.identifyingUntil > nowMs);
        if (isIdentifying) anyIdentifying = true;
        const blinkOn = isIdentifying && Math.floor(nowMs / 180) % 2 === 0;

        const segs: Rgb[] = lamp.ringSegments.map(([from, to], sIdx) => {
          if (isIdentifying) return blinkOn ? [255, 255, 255] : [30, 50, 95];
          if (!lamp.enabled || !lamp.online) return [18, 22, 34];
          if (lamp.haOverride) return lamp.haColor;
          if (!isRunning) return [20, 25, 38];

          const raw = sampleRingSegment(smoothedRing, from, to);
          const scaled: Rgb = [
            Math.round(raw[0] * lamp.intensity),
            Math.round(raw[1] * lamp.intensity),
            Math.round(raw[2] * lamp.intensity),
          ];
          const prevC = prevSegs[sIdx];
          if (!prevC) return scaled;
          const alpha = Math.max(0.08, 1 - lamp.smooth * 0.85);
          return smoothToward(prevC, scaled, alpha, Math.min(1, alpha * 1.15));
        });

        nextLampColors[lamp.uid] = segs;
      }
      prevLampRef.current = nextLampColors;

      const delta = ringDelta(smoothedRing, lastReactRingRef.current);
      if (anyIdentifying || (now - lastUiCommit >= 80 && delta >= 3)) {
        lastUiCommit = now;
        lastReactRingRef.current = smoothedRing;
        setRingColors(smoothedRing);
        setLampColors(nextLampColors);
      }

      if (now - lastGlowCommit >= 200) {
        lastGlowCommit = now;
        const [nl, nt, nr, nb] = curLayout;
        const avgSlice = (start: number, len: number): Rgb => {
          if (len <= 0 || smoothedRing.length === 0) return [72, 118, 255];
          let r = 0, g = 0, b = 0;
          const end = Math.min(smoothedRing.length, start + len);
          for (let i = start; i < end; i++) {
            r += smoothedRing[i][0];
            g += smoothedRing[i][1];
            b += smoothedRing[i][2];
          }
          return [Math.round(r / len), Math.round(g / len), Math.round(b / len)];
        };

        setEdgeGlow({
          left: avgSlice(0, nl),
          top: avgSlice(nl, nt),
          right: avgSlice(nl + nt, nr),
          bottom: avgSlice(nl + nt + nr, nb),
        });
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return {
    ringColors,
    lampColors,
    edgeGlow,
    effectiveLayout,
    measuredFps,
    screenStreamActive,
    screenError,
    startScreenCapture,
    stopScreenCapture,
    attachPreviewCanvas,
    attachRingCanvas,
  };
}
