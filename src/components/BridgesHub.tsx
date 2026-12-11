import React, { useCallback, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Plus,
  Radio,
  RotateCcw,
  RotateCw,
  Trash2,
  Usb,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  BridgeDevice,
  DriverId,
  Lang,
  LumiFlowSettings,
  Rgb,
  SyncMode,
} from '../types/lumiflow';
import { DRIVERS } from '../data/defaults';
import { rgbCss } from '../engine/colorMath';
import { TRANSLATIONS } from '../i18n/translations';
import { FirmwareFlasherPanel } from './FirmwareFlasherPanel';
import { isTauriDesktop, tauriBridge } from '../bridge/tauri';

const COLOR_ORDER_INDEX: Record<LumiFlowSettings['colorOrder'], number> = {
  GRB: 0,
  RGB: 1,
  BRG: 2,
  RBG: 3,
  GBR: 4,
  BGR: 5,
};

const DRIVER_ICONS: Record<DriverId, React.ComponentType<{ className?: string }>> = {
  serial: Usb,
  wled: Wifi,
  govee: Wifi,
  bridge: Radio,
  e131: Cpu,
  artnet: Cpu,
};

interface BridgesHubProps {
  lang: Lang;
  bridges: BridgeDevice[];
  onAddBridge: (bridge: BridgeDevice) => void;
  onRemoveBridge: (bridgeId: string) => void;
  settings: LumiFlowSettings;
  onUpdateSettings: (patch: Partial<LumiFlowSettings>) => void;
  effectiveLayout: [number, number, number, number];
  ringColors: Rgb[];
  mode: SyncMode;
  onChangeMode: (m: SyncMode) => void;
  running: boolean;
  onEnsureRunning: () => void;
  onStopSync: () => void;
}

const PSU_OPTIONS = [
  { ma: 2000, label: '2 A (USB / 10 W)' },
  { ma: 3000, label: '3 A (15 W)' },
  { ma: 4000, label: '4 A (20 W)' },
  { ma: 6000, label: '6 A (30 W)' },
  { ma: 10000, label: '10 A (50 W)' },
];

export const BridgesHub: React.FC<BridgesHubProps> = ({
  lang,
  bridges,
  onAddBridge,
  onRemoveBridge,
  settings,
  onUpdateSettings,
  effectiveLayout,
  ringColors,
  mode,
  onChangeMode,
  running,
  onEnsureRunning,
  onStopSync,
}) => {
  const t = (k: string) => TRANSLATIONS[lang][k] || k;

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [netSavedToast, setNetSavedToast] = useState(false);
  const [netPushBusy, setNetPushBusy] = useState(false);
  const [netPushError, setNetPushError] = useState<string | null>(null);

  const selectedDriver = DRIVERS.find((d) => d.id === settings.driver) || DRIVERS[0];
  const isConfigured = settings.ip.trim().length > 0;

  const handleSaveCurrentDevice = (e: React.FormEvent) => {
    e.preventDefault();
    const targetIp = settings.ip.trim();
    if (!targetIp) return;
    const portMap: Record<DriverId, number> = {
      bridge: 4210,
      wled: 4048,
      govee: 4003,
      e131: 5568,
      artnet: 6454,
      serial: 921600,
    };
    onAddBridge({
      id: `dev-${Date.now()}`,
      name: saveName.trim() || `${selectedDriver.label} (${targetIp})`,
      protocol: settings.driver,
      ip: targetIp,
      port: portMap[settings.driver],
      online: true,
      channel: settings.driver === 'bridge' ? 1 : undefined,
      fw: '',
      board: selectedDriver.label,
      mqttConnected: false,
      pairingUntil: null,
      lampCount: 0,
      fps: selectedDriver.fps,
    });
    setSaveName('');
    setShowSaveForm(false);
  };

  const handlePushUsbSettings = async () => {
    setNetPushError(null);
    if (!isTauriDesktop()) {
      setNetSavedToast(true);
      setTimeout(() => setNetSavedToast(false), 1800);
      return;
    }
    setNetPushBusy(true);
    try {
      const scan = await tauriBridge.lampScan();
      if (scan.busy) {
        throw new Error(
          lang === 'fr'
            ? 'Mettez d’abord la synchro en veille.'
            : 'Pause sync first.'
        );
      }
      const lamp = (scan.boards || []).find((b) => b.kind === 'lamp');
      if (!lamp) {
        throw new Error(
          lang === 'fr'
            ? 'Aucune carte LumiFlow USB détectée.'
            : 'No LumiFlow USB board detected.'
        );
      }
      await tauriBridge.lampSet(lamp.port, 'max_ma', settings.maxMa);
      await tauriBridge.lampSet(
        lamp.port,
        'order',
        COLOR_ORDER_INDEX[settings.colorOrder] ?? 0
      );
      if (settings.wifiSsid.trim() || settings.mqttHost.trim()) {
        await tauriBridge.lampNetwork({
          port: lamp.port,
          wifiSsid: settings.wifiSsid,
          mqttHost: settings.mqttHost,
          mqttPort: settings.mqttPort,
          mqttUser: settings.mqttUser,
        });
      }
      setNetSavedToast(true);
      setTimeout(() => setNetSavedToast(false), 2200);
    } catch (err) {
      setNetPushError(err instanceof Error ? err.message : String(err));
    } finally {
      setNetPushBusy(false);
    }
  };

  const handleSideChange = (sideIdx: 0 | 1 | 2 | 3, val: number) => {
    const next: [number, number, number, number] = [...settings.layout];
    next[sideIdx] = Math.max(0, Math.min(settings.leds, val || 0));
    onUpdateSettings({ layoutMode: 'manual', layout: next });
  };

  const handleUseUsbPort = useCallback(
    (port: string, leds?: number) => {
      onUpdateSettings({
        driver: 'serial',
        ip: port,
        ...(leds && leds >= 12 ? { leds } : {}),
      });
    },
    [onUpdateSettings]
  );

  const fullWhiteMa = settings.leds * 60;
  const safeLimitMa = Math.round(settings.maxMa * 0.8);
  const powerOk = fullWhiteMa <= safeLimitMa;

  const [nl, nt, nr, nb] = effectiveLayout;
  const cornerPositions = [
    { id: 0 as const, x: 48, y: 188 },
    { id: 1 as const, x: 48, y: 32 },
    { id: 2 as const, x: 352, y: 32 },
    { id: 3 as const, x: 352, y: 188 },
  ];

  const isTesting = running && (mode === 'rainbow' || mode === 'edges');

  return (
    <div className="space-y-6 pb-20 lg:pb-6 max-w-[1120px]">
      {/* Header */}
      <header>
        <h1 className="font-display text-[28px] sm:text-[32px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
          {t('bridges_title')}
        </h1>
        <p className="mt-1 text-[14px] text-slate-500 dark:text-slate-400">
          {t('bridges_sub')}
        </p>
      </header>

      {/* Step 1: Lighting Connection */}
      <section className="m3-glass rounded-[28px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr' ? '1. Connexion de votre éclairage' : '1. Connect your lighting'}
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">
              {lang === 'fr'
                ? 'Choisissez comment votre ruban ou lampe est relié à cet ordinateur.'
                : 'Choose how your strip or light connects to this computer.'}
            </p>
          </div>
          <span
            className={`text-[12.5px] font-medium ${
              isConfigured
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-300'
            }`}
          >
            {isConfigured
              ? lang === 'fr'
                ? 'Prêt à synchroniser'
                : 'Ready to sync'
              : lang === 'fr'
                ? 'Adresse ou port requis'
                : 'Port or IP required'}
          </span>
        </div>

        {/* Clean 1-row driver selector */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {DRIVERS.map((d) => {
            const Icon = DRIVER_ICONS[d.id];
            const active = settings.driver === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onUpdateSettings({ driver: d.id })}
                className={`p-3 rounded-[18px] text-left transition-all cursor-pointer border ${
                  active
                    ? 'bg-[#356BF5]/14 dark:bg-[#669CFF]/18 border-[#356BF5]/45 dark:border-[#7CAEFF]/45 text-slate-900 dark:text-white'
                    : 'bg-slate-900/4 dark:bg-white/4 border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/8'
                }`}
              >
                <Icon
                  className={`w-4 h-4 mb-2 ${
                    active ? 'text-[#356BF5] dark:text-[#7AA9FF]' : 'opacity-70'
                  }`}
                />
                <div className="font-display text-[13.5px] font-medium leading-tight truncate">
                  {d.label}
                </div>
                <div className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                  {d.protocol}
                </div>
              </button>
            );
          })}
        </div>

        {/* Plain-language tip + Address/Port field */}
        <div className="pt-4 border-t border-slate-900/8 dark:border-white/8 space-y-3">
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            {lang === 'fr' ? selectedDriver.noteFr : selectedDriver.noteEn}
          </p>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <label className="space-y-1.5 flex-1">
              <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                {settings.driver === 'serial'
                  ? lang === 'fr'
                    ? 'Port USB (ex. COM3 sur Windows)'
                    : 'USB port (e.g. COM3 on Windows)'
                  : lang === 'fr'
                    ? 'Adresse IP sur votre réseau'
                    : 'IP address on your network'}
              </span>
              <input
                type="text"
                value={settings.ip}
                onChange={(e) => onUpdateSettings({ ip: e.target.value })}
                placeholder={settings.driver === 'serial' ? 'COM3' : '192.168.1.42'}
                className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[14px] font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
              />
            </label>

            {settings.driver === 'bridge' && (
              <label className="space-y-1.5 flex-1">
                <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                  {lang === 'fr'
                    ? 'Pont secondaire (optionnel)'
                    : 'Secondary bridge (optional)'}
                </span>
                <input
                  type="text"
                  value={settings.bridgeIp}
                  onChange={(e) => onUpdateSettings({ bridgeIp: e.target.value })}
                  placeholder="192.168.1.43"
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[14px] font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                />
              </label>
            )}

            {isConfigured && !showSaveForm && (
              <button
                type="button"
                onClick={() => setShowSaveForm(true)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[14px] text-[13px] font-medium bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'fr' ? 'Mémoriser' : 'Save shortcut'}</span>
              </button>
            )}
          </div>

          {showSaveForm && (
            <form
              onSubmit={handleSaveCurrentDevice}
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder={
                  lang === 'fr'
                    ? 'Nom de cet appareil (ex. Bureau Govee)'
                    : 'Device name (e.g. Desk Govee)'
                }
                autoFocus
                className="flex-1 min-w-[200px] px-3.5 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-[14px] text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] cursor-pointer"
              >
                {lang === 'fr' ? 'Enregistrer' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setShowSaveForm(false)}
                className="p-2 rounded-[14px] text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/8 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>

        {/* User's own saved devices (only shown if the user actually saved some) */}
        {bridges.length > 0 && (
          <div className="pt-4 border-t border-slate-900/8 dark:border-white/8 space-y-2.5">
            <div className="text-[12.5px] font-medium text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Vos appareils enregistrés' : 'Your saved devices'}
            </div>
            <div className="divide-y divide-slate-900/8 dark:divide-white/8">
              {bridges.map((b) => {
                const isSelectedOutput =
                  settings.driver === b.protocol &&
                  settings.ip.trim() === b.ip.trim();
                const meta = DRIVERS.find((d) => d.id === b.protocol);
                return (
                  <div
                    key={b.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-slate-900 dark:text-white truncate">
                        {b.name}
                      </div>
                      <div className="text-[12px] font-mono text-slate-500 dark:text-slate-400">
                        {meta?.label || b.protocol} · {b.ip}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ driver: b.protocol, ip: b.ip })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          isSelectedOutput
                            ? 'bg-emerald-500/16 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                        }`}
                      >
                        {isSelectedOutput && <Check className="w-3.5 h-3.5" />}
                        <span>
                          {isSelectedOutput
                            ? lang === 'fr'
                              ? 'Actif'
                              : 'Active'
                            : lang === 'fr'
                              ? 'Utiliser'
                              : 'Use'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveBridge(b.id)}
                        title={lang === 'fr' ? 'Supprimer' : 'Remove'}
                        className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Strip Layout around the screen */}
      <section className="m3-glass rounded-[28px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr' ? '2. Disposition autour de l’écran' : '2. Strip around the screen'}
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">
              {lang === 'fr'
                ? 'Cliquez sur le coin où commence votre ruban, puis indiquez le nombre de LED.'
                : 'Click the corner where your strip starts, then set your LED count.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-full bg-slate-900/6 dark:bg-white/6">
            {(['auto', 'manual'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onUpdateSettings({ layoutMode: m })}
                className={`px-3 py-1 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                  settings.layoutMode === m
                    ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {m === 'auto' ? t('layout_auto') : t('layout_manual')}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-center">
          {/* Interactive 4-Corner Diagram */}
          <div className="rounded-[22px] bg-[#0B0E17] p-4 border border-white/10">
            <svg viewBox="0 0 400 220" className="w-full h-auto max-h-[220px]">
              <rect
                x="62"
                y="42"
                width="276"
                height="136"
                rx="12"
                fill="#121728"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1.5"
              />
              <text
                x="200"
                y="108"
                textAnchor="middle"
                fill="rgba(255,255,255,0.78)"
                fontSize="13"
                fontFamily="Outfit, sans-serif"
                fontWeight="500"
              >
                {effectiveLayout[0]} G · {effectiveLayout[1]} H · {effectiveLayout[2]} D ·{' '}
                {effectiveLayout[3]} B
              </text>
              <text
                x="200"
                y="128"
                textAnchor="middle"
                fill="rgba(255,255,255,0.45)"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {settings.reverse ? t('dir_ccw') : t('dir_cw')} ·{' '}
                {lang === 'fr' ? 'Décalage' : 'Offset'} {settings.rotate}
              </text>

              {Array.from({ length: Math.min(20, nl) }).map((_, i) => {
                const c =
                  ringColors[Math.floor((i / Math.max(1, Math.min(20, nl))) * nl)] || [80, 120, 255];
                const step = 128 / Math.max(1, Math.min(20, nl));
                return (
                  <rect
                    key={`l-${i}`}
                    x="46"
                    y={174 - (i + 1) * step + 1}
                    width="8"
                    height={Math.max(2, step - 2)}
                    rx="2"
                    fill={rgbCss(c)}
                  />
                );
              })}
              {Array.from({ length: Math.min(30, nt) }).map((_, i) => {
                const c =
                  ringColors[nl + Math.floor((i / Math.max(1, Math.min(30, nt))) * nt)] || [80, 120, 255];
                const step = 268 / Math.max(1, Math.min(30, nt));
                return (
                  <rect
                    key={`t-${i}`}
                    x={66 + i * step + 1}
                    y="26"
                    width={Math.max(2, step - 2)}
                    height="8"
                    rx="2"
                    fill={rgbCss(c)}
                  />
                );
              })}
              {Array.from({ length: Math.min(20, nr) }).map((_, i) => {
                const c =
                  ringColors[nl + nt + Math.floor((i / Math.max(1, Math.min(20, nr))) * nr)] || [80, 120, 255];
                const step = 128 / Math.max(1, Math.min(20, nr));
                return (
                  <rect
                    key={`r-${i}`}
                    x="346"
                    y={46 + i * step + 1}
                    width="8"
                    height={Math.max(2, step - 2)}
                    rx="2"
                    fill={rgbCss(c)}
                  />
                );
              })}
              {Array.from({ length: Math.min(30, nb) }).map((_, i) => {
                const c =
                  ringColors[nl + nt + nr + Math.floor((i / Math.max(1, Math.min(30, nb))) * nb)] ||
                  [80, 120, 255];
                const step = 268 / Math.max(1, Math.min(30, nb));
                return (
                  <rect
                    key={`b-${i}`}
                    x={334 - (i + 1) * step + 1}
                    y="186"
                    width={Math.max(2, step - 2)}
                    height="8"
                    rx="2"
                    fill={rgbCss(c)}
                  />
                );
              })}

              {cornerPositions.map((cp) => {
                const active = settings.corner === cp.id;
                return (
                  <g
                    key={cp.id}
                    onClick={() => onUpdateSettings({ corner: cp.id })}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={cp.x}
                      cy={cp.y}
                      r={active ? 14 : 10}
                      fill={active ? '#4C8DFF' : '#1E2538'}
                      stroke={active ? '#FFFFFF' : 'rgba(255,255,255,0.35)'}
                      strokeWidth="2"
                    />
                    <text
                      x={cp.x}
                      y={cp.y + 3.5}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="9"
                      fontWeight="600"
                    >
                      {active ? '1' : ''}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Simple Controls */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[12.5px] text-slate-600 dark:text-slate-300">
                  {lang === 'fr' ? 'Nombre de LED' : 'Total LEDs'}
                </span>
                <input
                  type="number"
                  min={12}
                  max={500}
                  value={settings.leds}
                  onChange={(e) =>
                    onUpdateSettings({
                      leds: Math.max(12, Math.min(500, parseInt(e.target.value, 10) || 60)),
                    })
                  }
                  className="w-full px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[12.5px] text-slate-600 dark:text-slate-300">
                  {t('offset_leds')}
                </span>
                <input
                  type="number"
                  min={0}
                  max={settings.leds}
                  value={settings.rotate}
                  onChange={(e) =>
                    onUpdateSettings({ rotate: Math.max(0, parseInt(e.target.value, 10) || 0) })
                  }
                  className="w-full px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                />
              </label>
            </div>

            <div className="space-y-1">
              <span className="text-[12.5px] text-slate-600 dark:text-slate-300">
                {t('direction')}
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-slate-900/5 dark:bg-white/6">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ reverse: false })}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-[12.5px] font-medium cursor-pointer ${
                    !settings.reverse
                      ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{t('dir_cw')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ reverse: true })}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-[12.5px] font-medium cursor-pointer ${
                    settings.reverse
                      ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('dir_ccw')}</span>
                </button>
              </div>
            </div>

            {settings.layoutMode === 'manual' && (
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { idx: 0 as const, label: lang === 'fr' ? 'Gauche' : 'Left' },
                    { idx: 1 as const, label: lang === 'fr' ? 'Haut' : 'Top' },
                    { idx: 2 as const, label: lang === 'fr' ? 'Droite' : 'Right' },
                    { idx: 3 as const, label: lang === 'fr' ? 'Bas' : 'Bottom' },
                  ] as const
                ).map((side) => (
                  <label key={side.idx} className="space-y-1">
                    <span className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      {side.label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={settings.leds}
                      value={settings.layout[side.idx]}
                      onChange={(e) => handleSideChange(side.idx, parseInt(e.target.value, 10))}
                      className="w-full px-2 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                    />
                  </label>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onEnsureRunning();
                  onChangeMode(mode === 'rainbow' ? 'sync' : 'rainbow');
                }}
                className={`px-3.5 py-2 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'rainbow' && running
                    ? 'bg-[#356BF5] text-white'
                    : 'bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14'
                }`}
              >
                {mode === 'rainbow' && running ? t('calib_stop') : t('calib_rainbow')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onEnsureRunning();
                  onChangeMode(mode === 'edges' ? 'sync' : 'edges');
                }}
                className={`px-3.5 py-2 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'edges' && running
                    ? 'bg-[#356BF5] text-white'
                    : 'bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14'
                }`}
              >
                {mode === 'edges' && running ? t('calib_stop') : t('calib_edges')}
              </button>
            </div>
            {isTesting && (
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {mode === 'edges'
                  ? lang === 'fr'
                    ? 'Gauche rouge · Haut vert · Droite bleu · Bas jaune'
                    : 'Left red · Top green · Right blue · Bottom yellow'
                  : lang === 'fr'
                    ? 'La LED n°1 est blanche, suivie d’un arc-en-ciel.'
                    : 'LED #1 is white, followed by a rainbow.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Step 3: USB LumiFlow Board Detection & Firmware */}
      <FirmwareFlasherPanel
        lang={lang}
        running={running}
        isSerialDriver={settings.driver === 'serial'}
        activePort={settings.ip}
        onUseUsbPort={handleUseUsbPort}
        onStopSync={onStopSync}
      />

      {/* Collapsible Advanced Hardware Settings */}
      <section className="m3-glass rounded-[28px] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-900/3 dark:hover:bg-white/3 transition-colors cursor-pointer"
        >
          <div>
            <div className="font-display text-[16px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr' ? 'Options avancées de la carte USB' : 'Advanced USB board options'}
            </div>
            <div className="text-[12.5px] text-slate-500 dark:text-slate-400">
              {lang === 'fr'
                ? 'Alimentation 5 V, ordre des couleurs (GRB/RGB), Wi-Fi et MQTT'
                : '5 V power limit, LED color order (GRB/RGB), Wi-Fi & MQTT'}
            </div>
          </div>
          {showAdvanced ? (
            <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
          )}
        </button>

        {showAdvanced && (
          <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-slate-900/8 dark:border-white/8 space-y-6">
            {/* Power & Color Order */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                  <Zap className="w-3.5 h-3.5 text-[#356BF5]" />
                  {t('psu_budget')}
                </span>
                <select
                  value={settings.maxMa}
                  onChange={(e) =>
                    onUpdateSettings({ maxMa: parseInt(e.target.value, 10) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] font-mono text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  {PSU_OPTIONS.map((opt) => (
                    <option key={opt.ma} value={opt.ma}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[12px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {powerOk
                    ? lang === 'fr'
                      ? `Marge confortable (${fullWhiteMa} mA max / limite ${safeLimitMa} mA)`
                      : `Safe margin (${fullWhiteMa} mA max / ${safeLimitMa} mA limit)`
                    : lang === 'fr'
                      ? `La carte limitera le blanc intense à ${safeLimitMa} mA pour protéger l’alimentation.`
                      : `Board will cap bright white frames at ${safeLimitMa} mA to protect the PSU.`}
                </p>
              </label>

              <label className="space-y-1.5">
                <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                  {lang === 'fr' ? 'Ordre des couleurs du ruban' : 'Strip color order'}
                </span>
                <select
                  value={settings.colorOrder}
                  onChange={(e) =>
                    onUpdateSettings({
                      colorOrder: e.target.value as LumiFlowSettings['colorOrder'],
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] font-mono text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  {(['GRB', 'RGB', 'BRG', 'RBG', 'GBR', 'BGR'] as const).map((ord) => (
                    <option key={ord} value={ord}>
                      {ord}
                    </option>
                  ))}
                </select>
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  {lang === 'fr'
                    ? 'À modifier uniquement si le rouge et le vert sont inversés.'
                    : 'Only change this if red and green appear swapped.'}
                </p>
              </label>
            </div>

            {/* Wi-Fi & MQTT */}
            <div className="pt-4 border-t border-slate-900/8 dark:border-white/8 space-y-3">
              <div className="text-[13.5px] font-medium text-slate-800 dark:text-slate-100">
                {t('usb_net_title')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    Wi-Fi (2,4 GHz)
                  </span>
                  <input
                    type="text"
                    value={settings.wifiSsid}
                    onChange={(e) => onUpdateSettings({ wifiSsid: e.target.value })}
                    placeholder={lang === 'fr' ? 'Nom du réseau Wi-Fi' : 'Wi-Fi name'}
                    className="w-full px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr' ? 'Serveur MQTT (optionnel)' : 'MQTT host (optional)'}
                  </span>
                  <input
                    type="text"
                    value={settings.mqttHost}
                    onChange={(e) => onUpdateSettings({ mqttHost: e.target.value })}
                    placeholder="192.168.1.10"
                    className="w-full px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr' ? 'Port · Utilisateur' : 'Port · User'}
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={settings.mqttPort}
                      onChange={(e) =>
                        onUpdateSettings({ mqttPort: parseInt(e.target.value, 10) || 1883 })
                      }
                      className="w-20 px-2.5 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] tabular-nums text-slate-900 dark:text-white outline-none"
                    />
                    <input
                      type="text"
                      value={settings.mqttUser}
                      onChange={(e) => onUpdateSettings({ mqttUser: e.target.value })}
                      placeholder={lang === 'fr' ? 'Utilisateur' : 'User'}
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13px] text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[12.5px] text-rose-500">
                  {netPushError || ''}
                </span>
                <button
                  type="button"
                  disabled={netPushBusy}
                  onClick={() => void handlePushUsbSettings()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium bg-slate-900/8 dark:bg-white/10 text-slate-900 dark:text-white hover:bg-slate-900/14 dark:hover:bg-white/16 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {netSavedToast ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{lang === 'fr' ? 'Envoyé' : 'Saved'}</span>
                    </>
                  ) : netPushBusy ? (
                    <span>{lang === 'fr' ? 'Envoi…' : 'Sending…'}</span>
                  ) : (
                    <span>{lang === 'fr' ? 'Envoyer à la carte USB' : 'Apply to USB board'}</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
