import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Download,
  Home,
  Lamp,
  Lightbulb,
  Network,
  Radio,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Sun,
  Usb,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  BridgeDevice,
  DeviceCategory,
  DriverId,
  EntertainmentArea,
  Lang,
  LumiFlowSettings,
  Rgb,
  SyncMode,
} from '../types/lumiflow';
import { DRIVERS } from '../data/defaults';
import { rgbCss } from '../engine/colorMath';
import { TRANSLATIONS } from '../i18n/translations';
import { isTauriDesktop, tauriBridge, TauriUsbBoard } from '../bridge/tauri';

const COLOR_ORDER_INDEX: Record<LumiFlowSettings['colorOrder'], number> = {
  GRB: 0,
  RGB: 1,
  BRG: 2,
  RBG: 3,
  GBR: 4,
  BGR: 5,
};

const PSU_OPTIONS = [
  { ma: 2000, label: '2 A (USB / 10 W)' },
  { ma: 3000, label: '3 A (15 W)' },
  { ma: 4000, label: '4 A (20 W)' },
  { ma: 6000, label: '6 A (30 W)' },
  { ma: 10000, label: '10 A (50 W)' },
];

const CATEGORY_OPTIONS: Array<{
  id: DeviceCategory;
  fr: string;
  en: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'strip', fr: 'Bande LED', en: 'LED Strip', icon: Sliders },
  { id: 'bridge', fr: 'Pont LumiFlow', en: 'LumiFlow Bridge', icon: Radio },
  { id: 'gradient-bar', fr: 'Barre lumineuse', en: 'Light Bar', icon: Cpu },
  { id: 'bulb', fr: 'Ampoule', en: 'Bulb', icon: Lightbulb },
  { id: 'floor-lamp', fr: 'Lampadaire', en: 'Floor Lamp', icon: Lamp },
  { id: 'ceiling', fr: 'Plafonnier', en: 'Ceiling Light', icon: Sun },
];

const DRIVER_ICONS: Record<
  DriverId,
  React.ComponentType<{ className?: string }>
> = {
  serial: Usb,
  wled: Wifi,
  govee: Sparkles,
  bridge: Radio,
  e131: Network,
  artnet: Network,
};

interface DeviceSettingsModalProps {
  lang: Lang;
  device: BridgeDevice;
  isImplicit: boolean;
  isActiveOutput: boolean;
  areas: EntertainmentArea[];
  settings: LumiFlowSettings;
  effectiveLayout: [number, number, number, number];
  ringColors: Rgb[];
  mode: SyncMode;
  running: boolean;
  liveUsb: TauriUsbBoard | null;
  usbBusy: boolean;
  bundledFw: string | null;
  isFlashing: boolean;
  flashPct: number;
  flashStage: string;
  flashDoneMsg?: string;
  flashErrMsg?: string;
  onClose: () => void;
  onUpdateDevice: (patch: Partial<BridgeDevice>) => void;
  onSaveImplicitDevice: (dev: BridgeDevice) => void;
  onUpdateSettings: (patch: Partial<LumiFlowSettings>) => void;
  onChangeMode: (m: SyncMode) => void;
  onEnsureRunning: () => void;
  onPauseAndScan: () => void;
  onFlashDevice: () => void;
}

export const DeviceSettingsModal: React.FC<DeviceSettingsModalProps> = ({
  lang,
  device,
  isImplicit,
  isActiveOutput,
  areas,
  settings,
  effectiveLayout,
  ringColors,
  mode,
  running,
  liveUsb,
  usbBusy,
  bundledFw,
  isFlashing,
  flashPct,
  flashStage,
  flashDoneMsg,
  flashErrMsg,
  onClose,
  onUpdateDevice,
  onSaveImplicitDevice,
  onUpdateSettings,
  onChangeMode,
  onEnsureRunning,
  onPauseAndScan,
  onFlashDevice,
}) => {
  const t = (k: string) => TRANSLATIONS[lang][k] || k;
  const desktopMode = isTauriDesktop();

  const [netSavedToast, setNetSavedToast] = useState(false);
  const [netPushBusy, setNetPushBusy] = useState(false);
  const [netPushError, setNetPushError] = useState<string | null>(null);

  const driverMeta = DRIVERS.find((d) => d.id === device.protocol);
  const deviceType: DeviceCategory =
    device.deviceType || (device.protocol === 'bridge' ? 'bridge' : 'strip');
  const isStrip = deviceType === 'strip';
  const isUsb = device.protocol === 'serial';
  const isBridge = device.protocol === 'bridge';

  const HeaderIcon =
    CATEGORY_OPTIONS.find((c) => c.id === deviceType)?.icon ||
    DRIVER_ICONS[device.protocol];

  const currentIp = isActiveOutput ? settings.ip : device.ip;
  const currentLeds = isActiveOutput ? settings.leds : device.leds || driverMeta?.defaultLeds || 60;
  const currentRoomId = device.roomId || areas[0]?.id || '';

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

  const handleSideChange = (sideIdx: 0 | 1 | 2 | 3, val: number) => {
    const next: [number, number, number, number] = [...settings.layout];
    next[sideIdx] = Math.max(0, Math.min(settings.leds, val || 0));
    onUpdateSettings({ layoutMode: 'manual', layout: next });
  };

  const handlePushUsbSettings = async () => {
    setNetPushError(null);
    if (!desktopMode) {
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
      const lamp =
        (scan.boards || []).find(
          (b) =>
            b.kind === 'lamp' &&
            b.port.trim().toLowerCase() === currentIp.trim().toLowerCase()
        ) || (scan.boards || []).find((b) => b.kind === 'lamp');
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

  const handleActivateForStrip = () => {
    onUpdateSettings({
      driver: device.protocol,
      ip: device.ip,
      ...(device.leds && device.leds >= 1 ? { leds: device.leds } : {}),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-3 sm:p-5"
    >
      <div className="m3-glass-elevated rounded-[32px] w-full max-w-[920px] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-white/12">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-900/8 dark:border-white/8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-[16px] bg-[#356BF5] text-white flex items-center justify-center shrink-0">
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[20px] font-semibold text-slate-900 dark:text-white truncate">
                {device.name}
              </h2>
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate">
                {driverMeta?.label || device.protocol} · {currentIp || '—'}
                {isActiveOutput
                  ? lang === 'fr'
                    ? ' · Sortie active'
                    : ' · Active output'
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isFlashing}
            aria-label={lang === 'fr' ? 'Fermer' : 'Close'}
            className="p-2 rounded-full text-slate-500 hover:bg-slate-900/8 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="px-6 py-5 overflow-y-auto space-y-6 flex-1">
          {/* 1. General Device Settings */}
          <section className="space-y-4">
            <h3 className="font-display text-[15px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr' ? 'Paramètres généraux' : 'General settings'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <label className="space-y-1.5">
                <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  {lang === 'fr' ? 'Nom' : 'Name'}
                </span>
                <input
                  type="text"
                  value={device.name}
                  disabled={isImplicit}
                  onChange={(e) => onUpdateDevice({ name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF] disabled:opacity-60"
                />
              </label>

              <label className="space-y-1.5">
                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  <Home className="w-3.5 h-3.5" />
                  {lang === 'fr' ? 'Pièce' : 'Room'}
                </span>
                <select
                  value={currentRoomId}
                  disabled={isImplicit}
                  onChange={(e) => onUpdateDevice({ roomId: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF] cursor-pointer disabled:opacity-60"
                >
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  {lang === 'fr' ? 'Type d’appareil' : 'Device type'}
                </span>
                <select
                  value={deviceType}
                  disabled={isImplicit}
                  onChange={(e) =>
                    onUpdateDevice({
                      deviceType: e.target.value as DeviceCategory,
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF] cursor-pointer disabled:opacity-60"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === 'fr' ? c.fr : c.en}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  {isUsb
                    ? lang === 'fr'
                      ? 'Port USB (ex. COM3)'
                      : 'USB Port (e.g. COM3)'
                    : lang === 'fr'
                      ? 'Adresse IP'
                      : 'IP Address'}
                </span>
                <input
                  type="text"
                  value={currentIp}
                  onChange={(e) => {
                    const nextIp = e.target.value;
                    if (!isImplicit) onUpdateDevice({ ip: nextIp });
                    if (isActiveOutput) onUpdateSettings({ ip: nextIp });
                  }}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  {lang === 'fr' ? 'Nombre de LED' : 'LED count'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={driverMeta?.maxLeds || 1000}
                  value={currentLeds}
                  onChange={(e) => {
                    const nextLeds = Math.max(
                      1,
                      Math.min(
                        driverMeta?.maxLeds || 1000,
                        parseInt(e.target.value, 10) || 60
                      )
                    );
                    if (!isImplicit) onUpdateDevice({ leds: nextLeds });
                    if (isActiveOutput) onUpdateSettings({ leds: nextLeds });
                  }}
                  className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                />
              </label>

              {isBridge && (
                <label className="space-y-1.5">
                  <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                    {lang === 'fr' ? 'Canal radio ESP-NOW' : 'ESP-NOW channel'}
                  </span>
                  <select
                    value={device.channel || 1}
                    disabled={isImplicit}
                    onChange={(e) =>
                      onUpdateDevice({ channel: parseInt(e.target.value, 10) })
                    }
                    className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] font-mono text-[13.5px] text-slate-900 dark:text-white outline-none cursor-pointer disabled:opacity-60"
                  >
                    {[1, 6, 11, 13].map((ch) => (
                      <option key={ch} value={ch}>
                        CH {ch}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {isImplicit && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-[#356BF5]/10 px-4 py-3 text-[13px] text-slate-700 dark:text-slate-200">
                <span>
                  {lang === 'fr'
                    ? 'Enregistrez cet appareil dans votre liste pour personnaliser son nom et sa pièce.'
                    : 'Save this device to your list to customize its name and room.'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSaveImplicitDevice({
                      ...device,
                      id: `dev-${Date.now()}`,
                      roomId: currentRoomId || undefined,
                      fw: liveUsb?.fw || device.fw,
                    })
                  }
                  className="px-4 py-1.5 rounded-full text-[12.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] cursor-pointer whitespace-nowrap"
                >
                  {lang === 'fr' ? 'Enregistrer la fiche' : 'Save device card'}
                </button>
              </div>
            )}
          </section>

          {/* 2. Strip Perimeter Layout — ONLY for LED Strips */}
          {isStrip && (
            <section className="pt-5 border-t border-slate-900/8 dark:border-white/8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-[16px] font-semibold text-slate-900 dark:text-white">
                    {lang === 'fr'
                      ? 'Disposition autour de l’écran'
                      : 'Strip around the screen'}
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr'
                      ? 'Cliquez sur le coin où commence votre bandeau LED, puis ajustez chaque côté.'
                      : 'Click the corner where your LED strip starts, then adjust each side.'}
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-full bg-slate-900/6 dark:bg-white/6">
                  {(['auto', 'manual'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateSettings({ layoutMode: m })}
                      className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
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

              {!isActiveOutput && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-amber-500/12 px-4 py-2.5 text-[12.5px] text-amber-700 dark:text-amber-300">
                  <span>
                    {lang === 'fr'
                      ? 'Activez ce bandeau pour tester les LED en direct sur l’écran.'
                      : 'Activate this strip to test LEDs live on screen.'}
                  </span>
                  <button
                    type="button"
                    onClick={handleActivateForStrip}
                    className="px-3 py-1 rounded-full text-[12px] font-medium bg-amber-500/20 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'fr' ? 'Activer maintenant' : 'Activate now'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-center">
                {/* Interactive 4-Corner Diagram */}
                <div className="rounded-[20px] bg-[#0B0E17] p-4 border border-white/10">
                  <svg viewBox="0 0 400 220" className="w-full h-auto max-h-[240px]">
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
                      {effectiveLayout[0]} G · {effectiveLayout[1]} H ·{' '}
                      {effectiveLayout[2]} D · {effectiveLayout[3]} B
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
                        ringColors[
                          Math.floor((i / Math.max(1, Math.min(20, nl))) * nl)
                        ] || [80, 120, 255];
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
                        ringColors[
                          nl +
                            Math.floor((i / Math.max(1, Math.min(30, nt))) * nt)
                        ] || [80, 120, 255];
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
                        ringColors[
                          nl +
                            nt +
                            Math.floor((i / Math.max(1, Math.min(20, nr))) * nr)
                        ] || [80, 120, 255];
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
                        ringColors[
                          nl +
                            nt +
                            nr +
                            Math.floor((i / Math.max(1, Math.min(30, nb))) * nb)
                        ] || [80, 120, 255];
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

                {/* Strip Controls */}
                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-[12px] text-slate-500 dark:text-slate-400">
                        {lang === 'fr' ? 'Nombre de LED' : 'Total LEDs'}
                      </span>
                      <input
                        type="number"
                        min={12}
                        max={1000}
                        value={settings.leds}
                        onChange={(e) => {
                          const v = Math.max(
                            12,
                            Math.min(1000, parseInt(e.target.value, 10) || 60)
                          );
                          onUpdateSettings({ leds: v });
                          if (!isImplicit) onUpdateDevice({ leds: v });
                        }}
                        className="w-full px-3 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[12px] text-slate-500 dark:text-slate-400">
                        {t('offset_leds')}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={settings.leds}
                        value={settings.rotate}
                        onChange={(e) =>
                          onUpdateSettings({
                            rotate: Math.max(0, parseInt(e.target.value, 10) || 0),
                          })
                        }
                        className="w-full px-3 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[12px] text-slate-500 dark:text-slate-400">
                      {t('direction')}
                    </span>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-slate-900/5 dark:bg-white/6">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ reverse: false })}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-[9px] text-[12px] font-medium cursor-pointer ${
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
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-[9px] text-[12px] font-medium cursor-pointer ${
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
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {side.label}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={settings.leds}
                            value={settings.layout[side.idx]}
                            onChange={(e) =>
                              handleSideChange(
                                side.idx,
                                parseInt(e.target.value, 10)
                              )
                            }
                            className="w-full px-2 py-1.5 rounded-[10px] bg-slate-900/5 dark:bg-white/6 font-mono text-[12.5px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                          />
                        </label>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isActiveOutput) handleActivateForStrip();
                        onEnsureRunning();
                        onChangeMode(mode === 'rainbow' ? 'sync' : 'rainbow');
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        mode === 'rainbow' && running
                          ? 'bg-[#356BF5] text-white'
                          : 'bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14'
                      }`}
                    >
                      {mode === 'rainbow' && running
                        ? t('calib_stop')
                        : t('calib_rainbow')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isActiveOutput) handleActivateForStrip();
                        onEnsureRunning();
                        onChangeMode(mode === 'edges' ? 'sync' : 'edges');
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        mode === 'edges' && running
                          ? 'bg-[#356BF5] text-white'
                          : 'bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14'
                      }`}
                    >
                      {mode === 'edges' && running
                        ? t('calib_stop')
                        : t('calib_edges')}
                    </button>
                  </div>

                  {isTesting && (
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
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
          )}

          {/* 3. USB Board Options & Firmware — ONLY for USB serial devices */}
          {isUsb && (
            <section className="pt-5 border-t border-slate-900/8 dark:border-white/8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-[16px] font-semibold text-slate-900 dark:text-white">
                    {lang === 'fr'
                      ? 'Carte USB & Firmware'
                      : 'USB Board & Firmware'}
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr'
                      ? 'Alimentation 5 V, ordre des couleurs (GRB/RGB), Wi-Fi/MQTT et mise à jour de la carte.'
                      : '5 V power budget, color order (GRB/RGB), Wi-Fi/MQTT, and board firmware.'}
                  </p>
                </div>

                {desktopMode && (
                  <div className="flex items-center gap-2">
                    {usbBusy && isActiveOutput ? (
                      <button
                        type="button"
                        onClick={onPauseAndScan}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-medium bg-amber-500/16 text-amber-700 dark:text-amber-300 hover:bg-amber-500/24 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'fr'
                            ? 'Mettre en veille & vérifier MAJ'
                            : 'Pause & check firmware'}
                        </span>
                      </button>
                    ) : (
                      liveUsb &&
                      bundledFw && (
                        <button
                          type="button"
                          disabled={isFlashing}
                          onClick={onFlashDevice}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {liveUsb.kind === 'lamp' && liveUsb.update
                              ? lang === 'fr'
                                ? `Mettre à jour (v${bundledFw})`
                                : `Update (v${bundledFw})`
                              : liveUsb.kind === 'lamp'
                                ? lang === 'fr'
                                  ? `Réinstaller v${bundledFw}`
                                  : `Reinstall v${bundledFw}`
                                : lang === 'fr'
                                  ? 'Installer le firmware'
                                  : 'Install firmware'}
                          </span>
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {isFlashing && (
                <div className="space-y-1.5">
                  <div className="h-2.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#356BF5] to-[#987BFF] transition-all duration-200"
                      style={{ width: `${flashPct}%` }}
                    />
                  </div>
                  <p className="text-[12px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {flashStage}
                  </p>
                </div>
              )}

              {flashDoneMsg && (
                <div className="flex items-center gap-2 text-[12.5px] text-emerald-600 dark:text-emerald-400">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{flashDoneMsg}</span>
                </div>
              )}

              {flashErrMsg && (
                <div className="flex items-center gap-2 text-[12.5px] text-rose-500">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{flashErrMsg}</span>
                </div>
              )}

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
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums">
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
                    {lang === 'fr'
                      ? 'Ordre des couleurs du ruban'
                      : 'Strip color order'}
                  </span>
                  <select
                    value={settings.colorOrder}
                    onChange={(e) =>
                      onUpdateSettings({
                        colorOrder: e.target
                          .value as LumiFlowSettings['colorOrder'],
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] font-mono text-slate-900 dark:text-white outline-none cursor-pointer"
                  >
                    {(['GRB', 'RGB', 'BRG', 'RBG', 'GBR', 'BGR'] as const).map(
                      (ord) => (
                        <option key={ord} value={ord}>
                          {ord}
                        </option>
                      )
                    )}
                  </select>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr'
                      ? 'À modifier uniquement si le rouge et le vert sont inversés.'
                      : 'Only change this if red and green appear swapped.'}
                  </p>
                </label>
              </div>

              {/* Wi-Fi & MQTT */}
              <div className="space-y-3 pt-2">
                <div className="text-[13px] font-medium text-slate-800 dark:text-slate-100">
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
                      onChange={(e) =>
                        onUpdateSettings({ wifiSsid: e.target.value })
                      }
                      placeholder={
                        lang === 'fr' ? 'Nom du réseau Wi-Fi' : 'Wi-Fi name'
                      }
                      className="w-full px-3 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 text-[13px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[12px] text-slate-500 dark:text-slate-400">
                      {lang === 'fr'
                        ? 'Serveur MQTT (optionnel)'
                        : 'MQTT host (optional)'}
                    </span>
                    <input
                      type="text"
                      value={settings.mqttHost}
                      onChange={(e) =>
                        onUpdateSettings({ mqttHost: e.target.value })
                      }
                      placeholder="192.168.1.10"
                      className="w-full px-3 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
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
                          onUpdateSettings({
                            mqttPort: parseInt(e.target.value, 10) || 1883,
                          })
                        }
                        className="w-20 px-2.5 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[12.5px] tabular-nums text-slate-900 dark:text-white outline-none"
                      />
                      <input
                        type="text"
                        value={settings.mqttUser}
                        onChange={(e) =>
                          onUpdateSettings({ mqttUser: e.target.value })
                        }
                        placeholder={lang === 'fr' ? 'Utilisateur' : 'User'}
                        className="flex-1 min-w-0 px-2.5 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 text-[12.5px] text-slate-900 dark:text-white outline-none"
                      />
                    </div>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[12px] text-rose-500">
                    {netPushError || ''}
                  </span>
                  <button
                    type="button"
                    disabled={netPushBusy}
                    onClick={() => void handlePushUsbSettings()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[12.5px] font-medium bg-slate-900/8 dark:bg-white/10 text-slate-900 dark:text-white hover:bg-slate-900/14 dark:hover:bg-white/16 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {netSavedToast ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{lang === 'fr' ? 'Envoyé' : 'Saved'}</span>
                      </>
                    ) : netPushBusy ? (
                      <span>{lang === 'fr' ? 'Envoi…' : 'Sending…'}</span>
                    ) : (
                      <span>
                        {lang === 'fr'
                          ? 'Envoyer à la carte USB'
                          : 'Apply to USB board'}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-900/8 dark:border-white/8 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={isFlashing}
            onClick={onClose}
            className="px-5 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {lang === 'fr' ? 'Terminer' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
