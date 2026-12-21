import React, { useState } from 'react';
import { Check, Download, RotateCcw } from 'lucide-react';
import {
  LumiLamp,
  EntertainmentArea,
  Lang,
  LumiFlowSettings,
} from '../types/lumiflow';
import { buildBridgeEntertainmentPayload } from '../engine/colorMath';
import { TRANSLATIONS } from '../i18n/translations';
import { M3Slider } from './M3Slider';
import { AppUpdaterPanel } from './AppUpdaterPanel';
import { LumiFlowLogo } from './LumiFlowLogo';

interface SettingsViewProps {
  lang: Lang;
  onChangeLang: (l: Lang) => void;
  dark: boolean;
  onToggleTheme: (dark: boolean) => void;
  glassBlur: number;
  onChangeGlassBlur: (px: number) => void;
  settings: LumiFlowSettings;
  onUpdateSettings: (patch: Partial<LumiFlowSettings>) => void;
  onResetDefaults: () => void;
  activeAreaId: string;
  areas: EntertainmentArea[];
  lamps: LumiLamp[];
  debugMode: boolean;
  onToggleDebugMode: (on: boolean) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  onChangeLang,
  dark,
  onToggleTheme,
  glassBlur,
  onChangeGlassBlur,
  settings,
  onUpdateSettings,
  onResetDefaults,
  activeAreaId,
  areas,
  lamps,
  debugMode,
  onToggleDebugMode,
}) => {
  const t = (k: string) => TRANSLATIONS[lang][k] || k;
  const [downloaded, setDownloaded] = useState<'settings' | 'bridge' | null>(null);

  const downloadJson = (filename: string, obj: unknown, kind: 'settings' | 'bridge') => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDownloaded(kind);
    setTimeout(() => setDownloaded(null), 1800);
  };

  const handleExportSettings = () => {
    const rustSettings = {
      driver: settings.driver,
      ip: settings.ip,
      bridge_ip: settings.bridgeIp,
      leds: settings.leds,
      layout: settings.layout,
      layout_mode: settings.layoutMode,
      corner: settings.corner,
      reverse: settings.reverse,
      rotate: settings.rotate,
      preset: settings.preset,
      smooth: settings.smooth,
      attack: settings.attack,
      brightness: settings.brightness,
      saturation: settings.saturation,
      warmth: settings.warmth,
      gamma: settings.gamma,
      black: settings.blackFloor,
      wb: settings.wb,
      vivid_sampling: settings.vividSampling,
      auto_crop: settings.autoCrop,
      hdr_boost: settings.hdrBoost,
      depth: settings.depth,
      single: settings.singleColor,
      autostart: settings.autostart,
      login: settings.loginStart,
      off_on_exit: settings.offOnExit,
      close_action: settings.closeAction,
      lang,
    };
    downloadJson('lumiflow-settings.json', rustSettings, 'settings');
  };

  const handleExportEntertainment = () => {
    const payload = buildBridgeEntertainmentPayload(activeAreaId, areas, lamps);
    downloadJson('lumiflow-entertainment.json', payload, 'bridge');
  };

  return (
    <div className="flex-1 flex flex-col gap-5 lg:gap-6 pb-20 lg:pb-2 w-full">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[26px] sm:text-[30px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
            {t('settings_title')}
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">
            LumiFlow Studio v2.2.0
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportSettings}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap"
          >
            {downloaded === 'settings' ? (
              <Check className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{t('export_settings')}</span>
          </button>
          {lamps.length > 0 && (
            <button
              type="button"
              onClick={handleExportEntertainment}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13px] font-medium m3-glass text-slate-800 dark:text-slate-100 hover:bg-white/90 dark:hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap"
            >
              {downloaded === 'bridge' ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Download className="w-4 h-4 text-[#4C8DFF]" />
              )}
              <span>entertainment.json</span>
            </button>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6 items-start">
        <section className="m3-glass rounded-[28px] p-6 space-y-5">
          <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
            {lang === 'fr' ? 'Interface & Comportement' : 'Interface & Behavior'}
          </h2>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-900/8 dark:border-white/8">
            <span className="text-[14px] text-slate-700 dark:text-slate-200">
              {t('language')}
            </span>
            <div className="flex items-center gap-1 p-1 rounded-full bg-slate-900/6 dark:bg-white/6">
              {(['fr', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onChangeLang(l)}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium cursor-pointer transition-colors ${
                    lang === l
                      ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {l === 'fr' ? 'Français' : 'English'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-900/8 dark:border-white/8">
            <span className="text-[14px] text-slate-700 dark:text-slate-200">
              {t('appearance')}
            </span>
            <div className="flex items-center gap-1 p-1 rounded-full bg-slate-900/6 dark:bg-white/6">
              <button
                type="button"
                onClick={() => onToggleTheme(true)}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium cursor-pointer transition-colors ${
                  dark
                    ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t('theme_dark')}
              </button>
              <button
                type="button"
                onClick={() => onToggleTheme(false)}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium cursor-pointer transition-colors ${
                  !dark
                    ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t('theme_light')}
              </button>
            </div>
          </div>

          <div className="py-1">
            <M3Slider
              label={t('glass_blur')}
              value={glassBlur}
              min={12}
              max={48}
              step={2}
              displayValue={`${glassBlur} px`}
              onChange={onChangeGlassBlur}
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-900/8 dark:border-white/8">
            {(
              [
                { key: 'singleColor' as const, label: t('single_color') },
                { key: 'autostart' as const, label: t('autostart') },
                { key: 'loginStart' as const, label: t('login_start') },
                { key: 'offOnExit' as const, label: t('off_on_exit') },
              ] as const
            ).map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 py-1"
              >
                <span className="text-[13.5px] text-slate-700 dark:text-slate-200">
                  {item.label}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings[item.key]}
                  onClick={() =>
                    onUpdateSettings({ [item.key]: !settings[item.key] })
                  }
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    settings[item.key]
                      ? 'bg-[#356BF5]'
                      : 'bg-slate-400/35 dark:bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      settings[item.key] ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-[13.5px] text-slate-700 dark:text-slate-200">
                {t('close_action')}
              </span>
              <div className="flex items-center gap-1 p-1 rounded-full bg-slate-900/6 dark:bg-white/6">
                {(
                  [
                    { id: 'ask' as const, fr: 'Demander', en: 'Ask' },
                    { id: 'hide' as const, fr: 'Tray', en: 'Tray' },
                    { id: 'quit' as const, fr: 'Quitter', en: 'Quit' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ closeAction: opt.id })}
                    className={`px-3 py-1 rounded-full text-[12.5px] font-medium cursor-pointer transition-colors ${
                      settings.closeAction === opt.id
                        ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'fr' ? opt.fr : opt.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-900/8 dark:border-white/8">
              <div>
                <span className="text-[13.5px] text-slate-700 dark:text-slate-200 block">
                  {lang === 'fr'
                    ? 'Mode Debug (journal en direct)'
                    : 'Debug Mode (live log)'}
                </span>
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  {lang === 'fr'
                    ? 'Affiche les événements USB, capture DXGI et synchro en temps réel'
                    : 'Shows real-time USB, screen capture, and sync diagnostics'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={debugMode}
                onClick={() => onToggleDebugMode(!debugMode)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                  debugMode
                    ? 'bg-[#356BF5]'
                    : 'bg-slate-400/35 dark:bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    debugMode ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-500 hover:text-rose-500 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {lang === 'fr'
                  ? 'Réinitialiser la configuration par défaut'
                  : 'Reset to default configuration'}
              </span>
            </button>
          </div>
        </section>

        <div className="space-y-6">
          <section className="m3-glass rounded-[28px] p-6 space-y-5">
            <div>
              <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
                {lang === 'fr' ? 'Précision des couleurs & bords' : 'Color & Edge Accuracy'}
              </h2>
              <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">
                {lang === 'fr'
                  ? 'Calibre les LEDs en temps réel pour reproduire fidèlement les couleurs des bords de votre écran.'
                  : 'Live LED calibration so strip colors faithfully match your monitor edges.'}
              </p>
            </div>

            <div className="space-y-3">
              {(
                [
                  {
                    key: 'vividSampling' as const,
                    titleFr: 'Échantillonnage intelligent des bords',
                    titleEn: 'Smart vivid edge sampling',
                    descFr: 'Met en valeur les couleurs vives du bord au lieu de les délaver avec le fond gris ou noir',
                    descEn: 'Prioritizes vivid edge colors instead of washing them out with dark/grey backgrounds',
                  },
                  {
                    key: 'autoCrop' as const,
                    titleFr: 'Détection des bandes noires (21:9)',
                    titleEn: 'Cinema black-bar detection (21:9)',
                    descFr: 'Ignore automatiquement les barres noires des films et échantillonne le vrai bord de l’image',
                    descEn: 'Automatically skips letterbox/pillarbox bars and samples the actual picture edge',
                  },
                  {
                    key: 'hdrBoost' as const,
                    titleFr: 'Compensation HDR Windows',
                    titleEn: 'Windows HDR compensation',
                    descFr: 'Corrige les couleurs ternes et délavées si Windows HDR est activé sur votre écran',
                    descEn: 'Restores contrast and saturation when Windows HDR is enabled on your monitor',
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-4 py-1"
                >
                  <div>
                    <span className="text-[13.5px] text-slate-700 dark:text-slate-200 block">
                      {lang === 'fr' ? item.titleFr : item.titleEn}
                    </span>
                    <span className="text-[12px] text-slate-500 dark:text-slate-400">
                      {lang === 'fr' ? item.descFr : item.descEn}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings[item.key]}
                    onClick={() =>
                      onUpdateSettings({ [item.key]: !settings[item.key] })
                    }
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                      settings[item.key]
                        ? 'bg-[#356BF5]'
                        : 'bg-slate-400/35 dark:bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        settings[item.key] ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-3.5 pt-3 border-t border-slate-900/8 dark:border-white/8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[13.5px] font-medium text-slate-800 dark:text-slate-100 block">
                    {lang === 'fr' ? 'Balance des blancs du ruban' : 'LED Strip White Balance'}
                  </span>
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr'
                      ? 'Corrige la dominante bleue/verte typique des rubans LED sur les blancs et teintes chaudes'
                      : 'Corrects the cool blue/green tint of LED strips on whites and warm hues'}
                  </span>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-full bg-slate-900/6 dark:bg-white/6">
                  {(
                    [
                      { id: 'neutral', label: lang === 'fr' ? 'Neutre' : 'Neutral', wb: [1.0, 1.0, 1.0] as [number, number, number] },
                      { id: 'ws2812b', label: 'WS2812B', wb: [1.0, 0.84, 0.74] as [number, number, number] },
                      { id: 'sk6812', label: 'SK6812', wb: [1.0, 0.92, 0.86] as [number, number, number] },
                    ] as const
                  ).map((preset) => {
                    const wb = settings.wb ?? [1.0, 1.0, 1.0];
                    const active =
                      Math.abs(wb[0] - preset.wb[0]) < 0.015 &&
                      Math.abs(wb[1] - preset.wb[1]) < 0.015 &&
                      Math.abs(wb[2] - preset.wb[2]) < 0.015;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onUpdateSettings({ wb: [...preset.wb] as [number, number, number] })}
                        className={`px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(
                [
                  { idx: 0 as const, labelFr: 'Canal Rouge (R)', labelEn: 'Red Channel (R)', from: '#EF4444', to: '#F87171' },
                  { idx: 1 as const, labelFr: 'Canal Vert (V)', labelEn: 'Green Channel (G)', from: '#10B981', to: '#34D399' },
                  { idx: 2 as const, labelFr: 'Canal Bleu (B)', labelEn: 'Blue Channel (B)', from: '#3B82F6', to: '#60A5FA' },
                ] as const
              ).map((ch) => {
                const wb = settings.wb ?? [1.0, 1.0, 1.0];
                const val = wb[ch.idx];
                return (
                  <M3Slider
                    key={ch.idx}
                    label={lang === 'fr' ? ch.labelFr : ch.labelEn}
                    value={val}
                    min={0.3}
                    max={1.0}
                    step={0.01}
                    displayValue={`${Math.round(val * 100)} %`}
                    accentFrom={ch.from}
                    accentTo={ch.to}
                    onChange={(v) => {
                      const next: [number, number, number] = [wb[0], wb[1], wb[2]];
                      next[ch.idx] = Number(v.toFixed(2));
                      onUpdateSettings({ wb: next });
                    }}
                  />
                );
              })}
            </div>

            <div className="space-y-4 pt-3 border-t border-slate-900/8 dark:border-white/8">
              <div>
                <M3Slider
                  label={t('gamma')}
                  value={settings.gamma}
                  min={0.5}
                  max={2.8}
                  step={0.05}
                  displayValue={settings.gamma.toFixed(2)}
                  onChange={(v) => onUpdateSettings({ gamma: v })}
                />
                <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                  {lang === 'fr'
                    ? '2.00 – 2.20 recommandé pour compenser la courbe linéaire des rubans WS2812B.'
                    : '2.00 – 2.20 recommended to match linear WS2812B LEDs to an sRGB display.'}
                </p>
              </div>
              <M3Slider
                label={t('black_floor')}
                value={settings.blackFloor}
                min={0}
                max={50}
                step={1}
                displayValue={`${settings.blackFloor} / 255`}
                onChange={(v) => onUpdateSettings({ blackFloor: v })}
              />
            </div>
          </section>

          <AppUpdaterPanel lang={lang} />

          <section className="m3-glass rounded-[28px] p-6 space-y-4">
            <div className="flex items-center gap-4">
              <LumiFlowLogo size={54} active />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white truncate">
                    {t('about_title')}
                  </h2>
                  <span className="font-mono text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    v2.2.0 · MIT
                  </span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {lang === 'fr'
                    ? 'Éclairage ambiant open-source pour Windows 11 et Linux, compatible USB, WLED, Govee, ponts LumiFlow, E1.31 et Art-Net.'
                    : 'Open-source ambient lighting for Windows 11 and Linux, supporting USB, WLED, Govee, LumiFlow bridges, E1.31, and Art-Net.'}
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-slate-900/8 dark:border-white/8 text-[12.5px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>ESP-NOW (UDP 4210)</span>
                <span aria-hidden="true">·</span>
                <span>WLED (DDP 4048)</span>
                <span aria-hidden="true">·</span>
                <span>Govee LAN</span>
                <span aria-hidden="true">·</span>
                <span>sACN / Art-Net</span>
                <span aria-hidden="true">·</span>
                <span>MQTT Home Assistant</span>
              </div>
              <a
                href="https://github.com/RedSoftCode/LumiFlow-Studio"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[12px] text-[#356BF5] dark:text-[#86B4FF] hover:underline whitespace-nowrap shrink-0"
              >
                github.com/RedSoftCode/LumiFlow-Studio
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
