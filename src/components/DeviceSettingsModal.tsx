import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  Download,
  Home,
  Lamp,
  Lightbulb,
  Network,
  QrCode,
  Radio,
  RotateCcw,
  RotateCw,
  ShieldCheck,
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
  onRescanUsb: () => void;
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
  onRescanUsb,
  onFlashDevice,
}) => {
  const t = (k: string) => TRANSLATIONS[lang][k] || k;
  const desktopMode = isTauriDesktop();

  const [wifiPass, setWifiPass] = useState('');
  const [mqttPass, setMqttPass] = useState('');
  const [netSavedToast, setNetSavedToast] = useState(false);
  const [netPushBusy, setNetPushBusy] = useState(false);
  const [netPushError, setNetPushError] = useState<string | null>(null);
  const [matterResetBusy, setMatterResetBusy] = useState(false);
  const [matterResetErr, setMatterResetErr] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [freshMatter, setFreshMatter] = useState<{
    wifi?: boolean;
    ip?: string;
    matter?: boolean;
    matter_paired?: boolean;
    matter_code?: string;
    matter_qr?: string;
  } | null>(null);

  const effectiveWifi = freshMatter?.wifi ?? liveUsb?.wifi ?? false;
  const effectiveIp = freshMatter?.ip ?? liveUsb?.ip ?? '';
  const effectiveMatter = freshMatter?.matter ?? liveUsb?.matter ?? false;
  const effectiveMatterPaired =
    freshMatter?.matter_paired ?? liveUsb?.matter_paired ?? false;
  const effectiveMatterCode =
    freshMatter?.matter_code || liveUsb?.matter_code || '';
  const effectiveMatterQr =
    freshMatter?.matter_qr || liveUsb?.matter_qr || '';

  // Render Matter QR code 100% locally in-browser (zero external requests, zero telemetry)
  useEffect(() => {
    if (!effectiveMatterQr) {
      setQrDataUrl('');
      return;
    }
    let alive = true;
    QRCode.toDataURL(effectiveMatterQr, {
      width: 196,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B0E17', light: '#FFFFFF' },
    })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {
        if (alive) setQrDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [effectiveMatterQr]);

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
      if (lamp.max_ma !== settings.maxMa) {
        await tauriBridge.lampSet(lamp.port, 'max_ma', settings.maxMa);
      }
      if (lamp.order !== settings.colorOrder) {
        await tauriBridge.lampSet(
          lamp.port,
          'order',
          COLOR_ORDER_INDEX[settings.colorOrder] ?? 0
        );
      }
      if (
        settings.wifiSsid.trim() ||
        wifiPass ||
        settings.mqttHost.trim() ||
        settings.mqttUser.trim() ||
        mqttPass
      ) {
        const netRes = await tauriBridge.lampNetwork({
          port: lamp.port,
          wifiSsid: settings.wifiSsid.trim() || undefined,
          wifiPass: wifiPass || undefined,
          mqttHost: settings.mqttHost.trim() || undefined,
          mqttPort: settings.mqttHost.trim() ? settings.mqttPort : undefined,
          mqttUser: settings.mqttUser.trim() || undefined,
          mqttPass: mqttPass || undefined,
        });
        setFreshMatter({
          wifi: netRes.wifi,
          ip: netRes.ip,
          matter: netRes.matter,
          matter_paired: netRes.matter_paired,
          matter_code: netRes.matter_code,
          matter_qr: netRes.matter_qr,
        });
        setWifiPass('');
        setMqttPass('');
      }
      setNetSavedToast(true);
      setTimeout(() => setNetSavedToast(false), 2200);
      onRescanUsb();
    } catch (err) {
      setNetPushError(err instanceof Error ? err.message : String(err));
    } finally {
      setNetPushBusy(false);
    }
  };

  const handleMatterReset = async () => {
    if (!desktopMode || !currentIp.trim() || matterResetBusy) return;
    setMatterResetErr(null);
    setMatterResetBusy(true);
    try {
      const res = await tauriBridge.lampMatterReset(currentIp.trim());
      setFreshMatter({
        wifi: res.wifi,
        ip: res.ip,
        matter: res.matter,
        matter_paired: res.matter_paired,
        matter_code: res.matter_code,
        matter_qr: res.matter_qr,
      });
      onRescanUsb();
    } catch (err) {
      setMatterResetErr(err instanceof Error ? err.message : String(err));
    } finally {
      setMatterResetBusy(false);
    }
  };

  const handleCopyMatterCode = async () => {
    if (!effectiveMatterCode) return;
    try {
      await navigator.clipboard.writeText(effectiveMatterCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleActivateForStrip = () => {
    onUpdateSettings({
      driver: device.protocol,
      ip: device.ip,
      ...(device.leds && device.leds >= 1 ? { leds: device.leds } : {}),
    });
  };

  const handleSwitchToWifiAmbilight = () => {
    if (!effectiveIp) return;
    const nextDev: BridgeDevice = {
      ...device,
      protocol: 'wled',
      ip: effectiveIp,
      leds: currentLeds,
    };
    if (isImplicit) {
      onSaveImplicitDevice(nextDev);
    } else {
      onUpdateDevice({ protocol: 'wled', ip: effectiveIp, leds: currentLeds });
    }
    onUpdateSettings({
      driver: 'wled',
      ip: effectiveIp,
      leds: currentLeds,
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                        ? 'Mot de passe Wi-Fi (stocké sur la carte)'
                        : 'Wi-Fi password (stored on board)'}
                    </span>
                    <input
                      type="password"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                      placeholder={
                        liveUsb?.stored?.wifi_pass
                          ? lang === 'fr'
                            ? '•••••••• (déjà enregistré)'
                            : '•••••••• (already saved)'
                          : lang === 'fr'
                            ? 'Mot de passe Wi-Fi'
                            : 'Wi-Fi password'
                      }
                      className="w-full px-3 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 text-[13px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

                  <label className="space-y-1">
                    <span className="text-[12px] text-slate-500 dark:text-slate-400">
                      {lang === 'fr' ? 'Mot de passe MQTT' : 'MQTT password'}
                    </span>
                    <input
                      type="password"
                      value={mqttPass}
                      onChange={(e) => setMqttPass(e.target.value)}
                      placeholder={
                        liveUsb?.stored?.mqtt_pass
                          ? '••••••••'
                          : lang === 'fr'
                            ? 'Optionnel'
                            : 'Optional'
                      }
                      className="w-full px-3 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 text-[13px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                    />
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
                      <span>
                        {lang === 'fr'
                          ? 'Envoi & connexion Wi-Fi…'
                          : 'Saving & connecting Wi-Fi…'}
                      </span>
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

              {/* Ambilight Wi-Fi sans câble (UDP DDP · port 4048) */}
              {effectiveWifi && effectiveIp && (
                <div className="rounded-[22px] bg-[#356BF5]/6 dark:bg-[#4C8DFF]/10 border border-[#356BF5]/20 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-[12px] bg-[#356BF5] text-white flex items-center justify-center shrink-0">
                      <Wifi className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display text-[15px] font-semibold text-slate-900 dark:text-white">
                          {lang === 'fr'
                            ? 'Ambilight Wi-Fi sans câble (DDP)'
                            : 'Wireless Wi-Fi Ambilight (DDP)'}
                        </h4>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-900/8 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                          {effectiveIp}:4048
                        </span>
                      </div>
                      <p className="text-[12px] text-slate-600 dark:text-slate-300">
                        {lang === 'fr'
                          ? 'Une fois activé, vous pouvez débrancher le câble USB du PC et alimenter la carte directement en 5 V — l’Ambilight Wi-Fi (60 FPS) et Google Home (Matter) fonctionnent ensemble.'
                          : 'Once enabled, you can unplug the USB cable from your PC and power the board from 5 V — Wi-Fi Ambilight (60 FPS) and Google Home (Matter) work side by side.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSwitchToWifiAmbilight}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[12.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'fr'
                        ? 'Passer en Ambilight Wi-Fi'
                        : 'Switch to Wi-Fi Ambilight'}
                    </span>
                  </button>
                </div>
              )}

              {/* 100% Local Google Home / Matter Integration */}
              <div className="rounded-[22px] bg-slate-900/4 dark:bg-white/4 border border-slate-900/8 dark:border-white/8 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-[12px] bg-emerald-500/14 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-display text-[15px] font-semibold text-slate-900 dark:text-white">
                        {lang === 'fr'
                          ? 'Google Home · Matter (100 % local)'
                          : 'Google Home · Matter (100% local)'}
                      </h4>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400">
                        {lang === 'fr'
                          ? 'Contrôle vocal et couleur sur votre réseau Wi-Fi local — sans cloud tiers ni télémétrie.'
                          : 'Local voice & color control over your Wi-Fi — zero third-party cloud or telemetry.'}
                      </p>
                    </div>
                  </div>

                  {effectiveMatter && (
                    <span
                      className={`text-[11.5px] font-medium px-2.5 py-1 rounded-full shrink-0 ${
                        effectiveMatterPaired
                          ? 'bg-emerald-500/16 text-emerald-700 dark:text-emerald-300'
                          : 'bg-[#356BF5]/15 text-[#255BE6] dark:text-[#96BCFF]'
                      }`}
                    >
                      {effectiveMatterPaired
                        ? lang === 'fr'
                          ? 'Appairée'
                          : 'Paired'
                        : lang === 'fr'
                          ? 'Prête à appairer'
                          : 'Ready to pair'}
                    </span>
                  )}
                </div>

                {!desktopMode ? (
                  <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr'
                      ? 'L’appairage Matter USB est disponible dans l’application Windows ou Linux.'
                      : 'USB Matter setup is available in the Windows or Linux desktop app.'}
                  </p>
                ) : usbBusy && isActiveOutput && !freshMatter ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-amber-500/12 px-3.5 py-2.5 text-[12.5px] text-amber-700 dark:text-amber-300">
                    <span>
                      {lang === 'fr'
                        ? 'Mettez la synchro en veille pour lire l’état Matter et le QR code de la carte.'
                        : 'Pause sync to read Matter status and QR code from the board.'}
                    </span>
                    <button
                      type="button"
                      onClick={onPauseAndScan}
                      className="px-3 py-1 rounded-full text-[12px] font-medium bg-amber-500/20 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'fr' ? 'Mettre en veille & lire' : 'Pause & read'}
                    </button>
                  </div>
                ) : liveUsb && liveUsb.kind === 'lamp' && liveUsb.update && !effectiveMatter ? (
                  <div className="text-[12.5px] text-slate-600 dark:text-slate-300 space-y-1">
                    <p>
                      {lang === 'fr'
                        ? `Mettez à jour votre carte vers le firmware v${bundledFw || '0.5.0'} (bouton ci-dessus) pour activer Matter natif.`
                        : `Update your board to firmware v${bundledFw || '0.5.0'} (button above) to enable native Matter.`}
                    </p>
                  </div>
                ) : !effectiveWifi ? (
                  <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
                    {lang === 'fr'
                      ? '1. Renseignez votre réseau Wi-Fi 2,4 GHz et son mot de passe juste au-dessus, puis cliquez sur « Envoyer à la carte USB ». Dès la connexion Wi-Fi établie, le QR code Matter s’affichera ici.'
                      : '1. Enter your 2.4 GHz Wi-Fi name and password above, then click "Apply to USB board". Once connected to Wi-Fi, the local Matter QR code will appear here.'}
                  </p>
                ) : effectiveMatterPaired ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-[12.5px] text-slate-600 dark:text-slate-300">
                      {lang === 'fr'
                        ? `Connectée en local sur ${effectiveIp || 'Wi-Fi'}. L’Ambilight USB garde la priorité quand le PC synchronise.`
                        : `Connected locally at ${effectiveIp || 'Wi-Fi'}. USB Ambilight keeps priority while syncing.`}
                    </div>
                    <button
                      type="button"
                      disabled={matterResetBusy}
                      onClick={() => void handleMatterReset()}
                      className="px-3.5 py-1.5 rounded-full text-[12px] font-medium bg-rose-500/12 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {matterResetBusy
                        ? lang === 'fr'
                          ? 'Réinitialisation…'
                          : 'Resetting…'
                        : lang === 'fr'
                          ? 'Réinitialiser l’appairage Matter'
                          : 'Reset Matter pairing'}
                    </button>
                  </div>
                ) : effectiveMatter ? (
                  <div className="grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-4 items-center">
                    <div className="bg-white rounded-[16px] p-2.5 w-fit mx-auto sm:mx-0 shadow-sm">
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt="Matter QR Code"
                          className="w-[152px] h-[152px] block"
                        />
                      ) : (
                        <div className="w-[152px] h-[152px] flex items-center justify-center text-slate-400">
                          <QrCode className="w-10 h-10" />
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 text-[12.5px] text-slate-600 dark:text-slate-300">
                      {effectiveMatterCode && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12px] text-slate-500 dark:text-slate-400">
                            {lang === 'fr' ? 'Code manuel :' : 'Manual code:'}
                          </span>
                          <code className="px-2.5 py-1 rounded-[10px] bg-slate-900/8 dark:bg-white/10 font-mono text-[13.5px] font-semibold text-slate-900 dark:text-white tracking-wider">
                            {effectiveMatterCode}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyMatterCode()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-slate-900/6 dark:bg-white/8 hover:bg-slate-900/12 dark:hover:bg-white/14 cursor-pointer"
                          >
                            {copiedCode ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>
                              {copiedCode
                                ? lang === 'fr'
                                  ? 'Copié'
                                  : 'Copied'
                                : lang === 'fr'
                                  ? 'Copier'
                                  : 'Copy'}
                            </span>
                          </button>
                        </div>
                      )}

                      <ol className="list-decimal list-inside space-y-1 text-[12px] leading-relaxed">
                        <li>
                          {lang === 'fr'
                            ? `Carte connectée au Wi-Fi (${effectiveIp || 'IP locale'}). Ouvrez Google Home sur le même Wi-Fi → Appareils → + Ajouter → Appareil compatible Matter.`
                            : `Board on Wi-Fi (${effectiveIp || 'local IP'}). Open Google Home on the same Wi-Fi → Devices → + Add → Matter-enabled device.`}
                        </li>
                        <li>
                          {lang === 'fr'
                            ? 'Scannez ce QR code généré localement (ou saisissez le code manuel).'
                            : 'Scan this locally generated QR code (or enter the manual code).'}
                        </li>
                        <li>
                          {lang === 'fr'
                            ? 'Note Google Home (appareil DIY) : si Google indique « appareil non certifié », créez une fois un projet gratuit dans Google Home Developer Console (Test VID 0xFFF1) sur votre compte Google.'
                            : 'Google Home DIY note: if prompted about uncertified hardware, create a one-time free test project in Google Home Developer Console (Test VID 0xFFF1) on your Google account.'}
                        </li>
                      </ol>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                      {lang === 'fr'
                        ? 'Wi-Fi connecté — cliquez sur « Actualiser » pour lire le QR code Matter.'
                        : 'Wi-Fi connected — click "Refresh" to read the Matter QR code.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFreshMatter(null);
                        onRescanUsb();
                      }}
                      className="px-3.5 py-1.5 rounded-full text-[12px] font-medium bg-slate-900/8 dark:bg-white/10 text-slate-900 dark:text-white hover:bg-slate-900/14 dark:hover:bg-white/16 cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'fr' ? 'Actualiser' : 'Refresh'}
                    </button>
                  </div>
                )}

                {matterResetErr && (
                  <div className="flex items-center gap-1.5 text-[12px] text-rose-500">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{matterResetErr}</span>
                  </div>
                )}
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
