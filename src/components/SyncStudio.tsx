import React, { useEffect, useRef } from 'react';
import {
  ChevronRight,
  Cpu,
  Film,
  Flame,
  Gamepad2,
  Layers,
  Monitor,
  Power,
  Sparkles,
} from 'lucide-react';
import {
  EntertainmentArea,
  Lang,
  LumiFlowSettings,
  LumiLamp,
  PresetId,
  Rgb,
  SceneSourceId,
  SyncMode,
} from '../types/lumiflow';
import { AMBIENT_PALETTES, DRIVERS } from '../data/defaults';
import { hexToRgb, rgbCss, rgbToHex } from '../engine/colorMath';
import { TRANSLATIONS } from '../i18n/translations';
import { M3Slider } from './M3Slider';

interface SyncStudioProps {
  lang: Lang;
  running: boolean;
  onToggleRunning: () => void;
  mode: SyncMode;
  onChangeMode: (m: SyncMode) => void;
  source: SceneSourceId;
  onChangeSource: (s: SceneSourceId) => void;
  settings: LumiFlowSettings;
  onUpdateSettings: (patch: Partial<LumiFlowSettings>) => void;
  onSelectPreset: (preset: PresetId) => void;
  effectiveLayout: [number, number, number, number];
  lampColors: Record<string, Rgb[]>;
  areas: EntertainmentArea[];
  activeAreaId: string;
  onSelectArea: (id: string) => void;
  lamps: LumiLamp[];
  measuredFps: number;
  screenStreamActive: boolean;
  screenError: string | null;
  onStartScreenCapture: () => void;
  onStopScreenCapture: () => void;
  attachPreviewCanvas: (c: HTMLCanvasElement | null) => void;
  attachRingCanvas: (c: HTMLCanvasElement | null) => void;
  onOpenLumiSpace: () => void;
  onOpenBridges?: () => void;
  desktopMode?: boolean;
  desktopError?: { code: string; msg: string } | null;
  onForgetScreen?: () => void;
}

export const SyncStudio: React.FC<SyncStudioProps> = ({
  lang,
  running,
  onToggleRunning,
  mode,
  onChangeMode,
  source,
  onChangeSource,
  settings,
  onUpdateSettings,
  onSelectPreset,
  effectiveLayout,
  lampColors,
  areas,
  activeAreaId,
  onSelectArea,
  lamps,
  measuredFps,
  screenStreamActive,
  screenError,
  onStartScreenCapture,
  onStopScreenCapture,
  attachPreviewCanvas,
  attachRingCanvas,
  onOpenLumiSpace,
  onOpenBridges,
  desktopMode = false,
  desktopError = null,
  onForgetScreen,
}) => {
  const t = (k: string) => TRANSLATIONS[lang][k] || k;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    attachPreviewCanvas(canvasRef.current);
    attachRingCanvas(ringCanvasRef.current);
    return () => {
      attachPreviewCanvas(null);
      attachRingCanvas(null);
    };
  }, [attachPreviewCanvas, attachRingCanvas]);

  const activeArea = areas.find((a) => a.id === activeAreaId) || areas[0];
  const areaLamps = lamps.filter((l) => activeArea?.lampIds.includes(l.uid));
  const enabledCount = areaLamps.filter((l) => l.enabled && l.online).length;

  const driverMeta = DRIVERS.find((d) => d.id === settings.driver);
  const hasOutput = settings.ip.trim().length > 0;

  const sources: Array<{
    id: SceneSourceId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'aurora', label: t('source_aurora'), icon: Sparkles },
    { id: 'cinema', label: t('source_cinema'), icon: Film },
    { id: 'gaming', label: t('source_gaming'), icon: Gamepad2 },
    { id: 'fireplace', label: t('source_fireplace'), icon: Flame },
  ];

  const statusText = !running
    ? t('sync_paused')
    : mode === 'ambient'
      ? t('sync_ambient')
      : mode === 'rainbow' || mode === 'edges'
        ? t('sync_test')
        : t('sync_active');

  const subtitleParts: string[] = [statusText];
  if (hasOutput) {
    subtitleParts.push(`${driverMeta?.label || settings.driver} (${settings.ip.trim()})`);
  } else {
    subtitleParts.push(lang === 'fr' ? 'Aucun matériel configuré' : 'No hardware configured');
  }
  if (areaLamps.length > 0) {
    subtitleParts.push(`${enabledCount} ${t('lamps_synced')}`);
  }
  if (running && measuredFps > 0) {
    subtitleParts.push(`${measuredFps} Hz`);
  }

  return (
    <div className="flex-1 flex flex-col gap-5 lg:gap-6 pb-20 lg:pb-2 w-full">
      {/* Clean Contextual Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[26px] sm:text-[30px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
            {t('sync_title')}
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {subtitleParts.join(' · ')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {desktopMode ? (
            <button
              type="button"
              onClick={onForgetScreen}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium m3-glass text-slate-800 dark:text-slate-100 hover:bg-white/90 dark:hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Monitor className="w-4 h-4 text-[#356BF5] dark:text-[#7AA9FF]" />
              <span>{lang === 'fr' ? 'Changer d’écran' : 'Change screen'}</span>
            </button>
          ) : screenStreamActive ? (
            <button
              type="button"
              onClick={onStopScreenCapture}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-500/22 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Monitor className="w-4 h-4" />
              <span>{t('stop_capture')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartScreenCapture}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium m3-glass text-slate-800 dark:text-slate-100 hover:bg-white/90 dark:hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Monitor className="w-4 h-4 text-[#356BF5] dark:text-[#7AA9FF]" />
              <span>{t('capture_screen')}</span>
            </button>
          )}
        </div>
      </header>

      {/* First-run gentle prompt when no hardware is configured yet */}
      {!hasOutput && !desktopError && onOpenBridges && (
        <div className="m3-glass rounded-[22px] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Cpu className="w-5 h-5 text-[#356BF5] dark:text-[#7AA9FF] shrink-0" />
            <p className="text-[13.5px] text-slate-700 dark:text-slate-200">
              {lang === 'fr'
                ? 'Configurez votre ruban USB ou votre lampe Wi-Fi pour démarrer la synchronisation.'
                : 'Set up your USB strip or Wi-Fi light to start syncing.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenBridges}
            className="px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {lang === 'fr' ? 'Configurer le matériel' : 'Set up hardware'}
          </button>
        </div>
      )}

      {screenError && (
        <div className="m3-glass rounded-[20px] px-4 py-3 text-[13px] text-amber-700 dark:text-amber-300">
          {screenError}
        </div>
      )}

      {desktopMode && desktopError && (
        <div className="m3-glass rounded-[20px] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 border border-rose-500/25">
          <p className="text-[13px] text-rose-600 dark:text-rose-300">
            {desktopError.code === 'no_ip'
              ? lang === 'fr'
                ? 'Aucun port USB ou adresse IP configuré. Rendez-vous dans « Matériel » pour connecter votre éclairage.'
                : 'No USB port or IP address configured. Open "Hardware" to connect your lighting.'
              : desktopError.msg}
          </p>
          {onOpenBridges && (
            <button
              type="button"
              onClick={onOpenBridges}
              className="px-3.5 py-1.5 rounded-full text-[12.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {lang === 'fr' ? 'Ouvrir Matériel' : 'Open Hardware'}
            </button>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_410px] gap-5 lg:gap-6 items-stretch">
        <section className="m3-glass rounded-[28px] p-5 sm:p-6 xl:p-7 flex flex-col justify-between relative overflow-hidden min-h-[420px] lg:min-h-[500px] h-full">
          {/* Top bar inside stage: only show if browser preview OR user has placed lamps */}
          {(!desktopMode || areaLamps.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 relative z-10">
              {!desktopMode ? (
                <div className="flex items-center gap-1 p-1 rounded-full bg-slate-900/6 dark:bg-white/6">
                  {sources.map((s) => {
                    const Icon = s.icon;
                    const active = source === s.id && mode === 'sync';
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          if (mode !== 'sync') onChangeMode('sync');
                          onChangeSource(s.id);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{s.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div />
              )}

              {areaLamps.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenLumiSpace}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2A5EE8] dark:text-[#96BCFF] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{activeArea?.name}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
            <div className="relative w-full max-w-[min(100%,calc((100vh-280px)*1.592))] aspect-[1000/628]">
              {areaLamps.map((lamp) => {
                const segs = lampColors[lamp.uid] || [[50, 70, 120]];
                const primary = segs[Math.floor(segs.length / 2)] || [60, 90, 180];
                const isLit = running && lamp.enabled && lamp.online;
                return (
                  <div
                    key={lamp.uid}
                    title={lamp.name}
                    className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all duration-300"
                    style={{
                      left: `${lamp.x}%`,
                      top: `${Math.min(92, Math.max(8, lamp.y))}%`,
                    }}
                  >
                    <div
                      className="w-28 h-28 rounded-full blur-[34px] transition-opacity duration-500"
                      style={{
                        background: rgbCss(primary),
                        opacity: isLit ? 0.45 * lamp.intensity : 0.04,
                      }}
                    />
                    <div
                      className="w-3.5 h-3.5 rounded-full absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border border-white/40 transition-all duration-200"
                      style={{
                        background: isLit ? rgbCss(primary) : 'rgba(148,163,184,0.3)',
                        boxShadow: isLit ? `0 0 18px ${rgbCss(primary, 0.9)}` : 'none',
                      }}
                    />
                  </div>
                );
              })}

              <canvas
                ref={ringCanvasRef}
                width={1000}
                height={628}
                className="w-full h-full relative z-10 pointer-events-none"
                aria-label="Aperçu en direct de l'anneau LED"
              />

              <div
                className="absolute z-20 rounded-[18px] overflow-hidden border border-white/16 shadow-[0_24px_60px_rgba(0,0,0,0.45)] bg-[#090C14]"
                style={{
                  left: '12%',
                  top: '15.92%',
                  width: '76%',
                  height: '68.15%',
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={480}
                  height={270}
                  className={`w-full h-full object-cover transition-opacity duration-500 ${
                    running && mode === 'sync' && !desktopMode ? 'opacity-100' : 'opacity-20'
                  }`}
                />
                {desktopMode && running && mode === 'sync' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/30">
                    <span className="font-display text-[15px] font-medium text-white/85">
                      {lang === 'fr' ? 'Capture d’écran active' : 'Live screen capture'}
                    </span>
                    <span className="mt-1 text-[12px] text-white/50 tabular-nums">
                      {measuredFps > 0 ? `${measuredFps} Hz` : ''}
                    </span>
                  </div>
                )}
                {mode === 'ambient' && running && (
                  <div
                    className="absolute inset-0 transition-all duration-500"
                    style={{
                      background: `linear-gradient(135deg, ${rgbCss(settings.ambientColor, 0.78)}, ${rgbCss(
                        settings.ambientSecondary,
                        0.72
                      )})`,
                    }}
                  />
                )}
                {!running && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-sm">
                    <span className="font-display text-[15px] font-medium text-white/75 tracking-wide">
                      {t('sync_paused')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Stage Footer */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-900/8 dark:border-white/8 relative z-10">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onToggleRunning}
                className={`group relative inline-flex items-center gap-3 px-6 py-3.5 rounded-[22px] font-display font-medium text-[15px] transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                  running
                    ? 'bg-gradient-to-r from-[#356BF5] via-[#667BFF] to-[#987BFF] text-white shadow-[0_10px_28px_rgba(76,125,255,0.35)] hover:brightness-110 active:scale-[0.98]'
                    : 'bg-[#356BF5] text-white hover:bg-[#2A5DE0] active:scale-[0.98]'
                }`}
              >
                <Power className="w-[18px] h-[18px]" />
                <span>{running ? t('stop_sync') : t('start_sync')}</span>
              </button>

              <div className="hidden sm:block text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
                {settings.leds} LED ({effectiveLayout.join(' / ')})
              </div>
            </div>

            {areaLamps.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                {areaLamps.slice(0, 5).map((lamp) => {
                  const segs = lampColors[lamp.uid] || [[40, 50, 75]];
                  const c = segs[0] || [40, 50, 75];
                  return (
                    <button
                      key={lamp.uid}
                      type="button"
                      onClick={onOpenLumiSpace}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/5 dark:bg-white/6 hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          background:
                            running && lamp.enabled ? rgbCss(c) : 'rgba(148,163,184,0.4)',
                        }}
                      />
                      <span className="text-[12px] font-medium text-slate-700 dark:text-slate-200 max-w-[125px] truncate">
                        {lamp.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right Control Dock */}
        <aside className="m3-glass rounded-[28px] p-6 xl:p-7 flex flex-col gap-6 h-full">
          {/* Show space switcher only if user created multiple spaces */}
          {areas.length > 1 && (
            <div className="space-y-2">
              <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
                {t('area_active')}
              </span>
              <div className="flex flex-wrap gap-1.5 p-1 rounded-[18px] bg-slate-900/6 dark:bg-white/6">
                {areas.slice(0, 4).map((area) => {
                  const sel = area.id === activeAreaId;
                  return (
                    <button
                      key={area.id}
                      type="button"
                      onClick={() => onSelectArea(area.id)}
                      className={`flex-1 min-w-[80px] px-2.5 py-2 rounded-[14px] text-[12.5px] font-medium transition-all duration-150 cursor-pointer truncate ${
                        sel
                          ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {area.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Light Feel */}
          <div className="space-y-3">
            <h2 className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
              {t('mode_heading')}
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'responsive', label: t('mode_responsive'), sub: t('mode_responsive_d'), isPreset: true },
                  { id: 'balanced', label: t('mode_balanced'), sub: t('mode_balanced_d'), isPreset: true },
                  { id: 'soft', label: t('mode_soft'), sub: t('mode_soft_d'), isPreset: true },
                  { id: 'ambient', label: t('mode_ambient'), sub: t('mode_ambient_d'), isPreset: false },
                ] as const
              ).map((item) => {
                const isSelected = item.isPreset
                  ? mode === 'sync' && settings.preset === item.id
                  : mode === 'ambient';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.isPreset) {
                        onChangeMode('sync');
                        onSelectPreset(item.id);
                      } else {
                        onChangeMode('ambient');
                      }
                    }}
                    className={`p-3.5 rounded-[20px] text-left transition-all duration-200 cursor-pointer border ${
                      isSelected
                        ? 'bg-[#356BF5]/14 dark:bg-[#669CFF]/18 border-[#356BF5]/45 dark:border-[#7CAEFF]/45 text-slate-900 dark:text-white'
                        : 'bg-slate-900/4 dark:bg-white/4 border-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-900/8 dark:hover:bg-white/8'
                    }`}
                  >
                    <div className="font-display font-medium text-[14px] leading-snug">
                      {item.label}
                    </div>
                    <div className="mt-1 text-[11.5px] leading-snug text-slate-500 dark:text-slate-400">
                      {item.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Static Ambient Palette Selector */}
          {mode === 'ambient' && (
            <div className="space-y-3 pt-4 border-t border-slate-900/8 dark:border-white/8">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                  {lang === 'fr' ? 'Couleurs d’ambiance' : 'Ambient colors'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Couleur principale"
                    value={rgbToHex(settings.ambientColor)}
                    onChange={(e) =>
                      onUpdateSettings({ ambientColor: hexToRgb(e.target.value) })
                    }
                    className="w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent"
                  />
                  <input
                    type="color"
                    aria-label="Couleur secondaire"
                    value={rgbToHex(settings.ambientSecondary)}
                    onChange={(e) =>
                      onUpdateSettings({ ambientSecondary: hexToRgb(e.target.value) })
                    }
                    className="w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                {AMBIENT_PALETTES.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    title={lang === 'fr' ? pal.nameFr : pal.nameEn}
                    onClick={() =>
                      onUpdateSettings({
                        ambientColor: pal.primary,
                        ambientSecondary: pal.secondary,
                      })
                    }
                    className="flex-1 h-9 rounded-[14px] border border-white/20 transition-transform hover:scale-105 cursor-pointer"
                    style={{
                      background: `linear-gradient(135deg, ${rgbCss(pal.primary)}, ${rgbCss(pal.secondary)})`,
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Sliders */}
          <div className="space-y-5 pt-4 border-t border-slate-900/8 dark:border-white/8">
            <M3Slider
              label={t('brightness')}
              value={settings.brightness}
              min={5}
              max={100}
              step={1}
              displayValue={`${Math.round(settings.brightness)} %`}
              onChange={(v) => onUpdateSettings({ brightness: v })}
            />
            <M3Slider
              label={t('saturation')}
              value={settings.saturation}
              min={0}
              max={3}
              step={0.05}
              displayValue={`${Math.round(settings.saturation * 100)} %`}
              accentFrom="#667BFF"
              accentTo="#E473FF"
              onChange={(v) => onUpdateSettings({ saturation: v })}
            />
            <M3Slider
              label={t('warmth')}
              value={settings.warmth}
              min={-1}
              max={1}
              step={0.05}
              displayValue={
                settings.warmth === 0
                  ? lang === 'fr'
                    ? 'Neutre'
                    : 'Neutral'
                  : settings.warmth > 0
                    ? `+${Math.round(settings.warmth * 100)} K`
                    : `${Math.round(settings.warmth * 100)} K`
              }
              accentFrom="#6EB8FF"
              accentTo="#FFB057"
              onChange={(v) => onUpdateSettings({ warmth: v })}
            />
            <M3Slider
              label={t('depth')}
              value={settings.depth}
              min={0.05}
              max={0.5}
              step={0.01}
              displayValue={`${Math.round(settings.depth * 100)} %`}
              accentFrom="#47C2A8"
              accentTo="#5E95FF"
              onChange={(v) => onUpdateSettings({ depth: v })}
            />
          </div>
        </aside>
      </div>
    </div>
  );
};
