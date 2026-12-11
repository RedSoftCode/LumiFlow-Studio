import React, { useCallback, useState } from 'react';
import {
  Cpu,
  Plus,
  Radio,
  RotateCw,
  RotateCcw,
  Wifi,
  Zap,
  Check,
  X,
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

interface BridgesHubProps {
  lang: Lang;
  bridges: BridgeDevice[];
  onAddBridge: (bridge: BridgeDevice) => void;
  onStartPairing: (bridgeId: string) => void;
  onUpdateBridgeChannel: (bridgeId: string, channel: number) => void;
  onBridgeFirmwareUpdated: (bridgeId: string, newFw: string) => void;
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
  { ma: 2000, label: '2 A (Usine / USB)' },
  { ma: 3000, label: '3 A (15 W)' },
  { ma: 4000, label: '4 A (20 W)' },
  { ma: 6000, label: '6 A (30 W)' },
  { ma: 10000, label: '10 A (50 W)' },
];

export const BridgesHub: React.FC<BridgesHubProps> = ({
  lang,
  bridges,
  onAddBridge,
  onStartPairing,
  onUpdateBridgeChannel,
  onBridgeFirmwareUpdated,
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

  const [showAddBridge, setShowAddBridge] = useState(false);
  const [newBridgeName, setNewBridgeName] = useState('');
  const [newBridgeProto, setNewBridgeProto] = useState<DriverId>('bridge');
  const [newBridgeIp, setNewBridgeIp] = useState('192.168.1.90');
  const [netSavedToast, setNetSavedToast] = useState(false);
  const [netPushBusy, setNetPushBusy] = useState(false);
  const [netPushError, setNetPushError] = useState<string | null>(null);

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
            ? 'Arrêtez d’abord la synchro USB.'
            : 'Stop USB sync first.'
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
      await tauriBridge.lampSet(lamp.port, 'order', COLOR_ORDER_INDEX[settings.colorOrder] ?? 0);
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

  const now = Date.now();
  const fullWhiteMa = settings.leds * 60;
  const safeLimitMa = Math.round(settings.maxMa * 0.8);
  const powerOk = fullWhiteMa <= safeLimitMa;

  const handleAddBridgeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = DRIVERS.find((d) => d.id === newBridgeProto) || DRIVERS[0];
    const portMap: Record<DriverId, number> = {
      bridge: 4210,
      wled: 4048,
      govee: 4003,
      e131: 5568,
      artnet: 6454,
      serial: 921600,
    };
    const targetIp = newBridgeIp.trim() || '192.168.1.90';
    onAddBridge({
      id: `br-${Date.now()}`,
      name: newBridgeName.trim() || `${meta.label} (${targetIp})`,
      protocol: newBridgeProto,
      ip: targetIp,
      port: portMap[newBridgeProto],
      online: true,
      channel: newBridgeProto === 'bridge' ? 1 : undefined,
      fw: newBridgeProto === 'bridge' ? '0.4.2' : 'LAN',
      board: meta.label,
      mqttConnected: newBridgeProto === 'bridge' || newBridgeProto === 'wled',
      pairingUntil: null,
      lampCount: 0,
      fps: meta.fps,
    });
    if (!settings.ip.trim()) {
      onUpdateSettings({ driver: newBridgeProto, ip: targetIp });
    }
    setNewBridgeName('');
    setShowAddBridge(false);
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

  // Compact SVG preview of strip geometry with corner indicator
  const [nl, nt, nr, nb] = effectiveLayout;
  const cornerPositions = [
    { id: 0 as const, x: 48, y: 188, label: lang === 'fr' ? 'Bas-G' : 'BL' },
    { id: 1 as const, x: 48, y: 32, label: lang === 'fr' ? 'Haut-G' : 'TL' },
    { id: 2 as const, x: 352, y: 32, label: lang === 'fr' ? 'Haut-D' : 'TR' },
    { id: 3 as const, x: 352, y: 188, label: lang === 'fr' ? 'Bas-D' : 'BR' },
  ];

  const isTesting = running && (mode === 'rainbow' || mode === 'edges');

  return (
    <div className="space-y-6 pb-20 lg:pb-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
            {t('bridges_title')}
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400 max-w-2xl">
            {t('bridges_sub')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddBridge((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t('add_bridge')}</span>
        </button>
      </header>

      {/* Active Sync Output Selector (saved directly to native engine config) */}
      <section className="m3-glass rounded-[28px] p-5 flex flex-col lg:flex-row lg:items-end gap-4">
        <label className="space-y-1.5 flex-1 min-w-[200px]">
          <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
            {lang === 'fr' ? 'Sortie active de synchronisation' : 'Active sync output'}
          </span>
          <select
            value={settings.driver}
            onChange={(e) => onUpdateSettings({ driver: e.target.value as DriverId })}
            className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF] cursor-pointer"
          >
            {DRIVERS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label} ({d.protocol})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 flex-1 min-w-[200px]">
          <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
            {settings.driver === 'serial'
              ? lang === 'fr'
                ? 'Port série USB (ex. COM3 ou /dev/ttyACM0)'
                : 'USB serial port (e.g. COM3 or /dev/ttyACM0)'
              : lang === 'fr'
                ? 'Adresse IP de la lampe ou du pont'
                : 'Light or bridge IP address'}
          </span>
          <input
            type="text"
            value={settings.ip}
            onChange={(e) => onUpdateSettings({ ip: e.target.value })}
            placeholder={settings.driver === 'serial' ? 'COM3' : '192.168.1.42'}
            className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
          />
        </label>

        <label className="space-y-1.5 flex-1 min-w-[180px]">
          <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
            {lang === 'fr' ? 'IP Pont radio ESP-NOW (optionnel)' : 'ESP-NOW bridge IP (optional)'}
          </span>
          <input
            type="text"
            value={settings.bridgeIp}
            onChange={(e) => onUpdateSettings({ bridgeIp: e.target.value })}
            placeholder="192.168.1.42"
            className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
          />
        </label>
      </section>

      {/* Add Bridge Form */}
      {showAddBridge && (
        <form
          onSubmit={handleAddBridgeSubmit}
          className="m3-glass-elevated rounded-[28px] p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
        >
          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
              {lang === 'fr' ? 'Nom du pont' : 'Bridge name'}
            </span>
            <input
              type="text"
              value={newBridgeName}
              onChange={(e) => setNewBridgeName(e.target.value)}
              placeholder={lang === 'fr' ? 'Ex. Pont Chambre' : 'e.g. Bedroom Bridge'}
              className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
              {lang === 'fr' ? 'Type de protocole' : 'Protocol type'}
            </span>
            <select
              value={newBridgeProto}
              onChange={(e) => setNewBridgeProto(e.target.value as DriverId)}
              className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
            >
              {DRIVERS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.protocol})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
              {newBridgeProto === 'serial' ? 'Port USB' : 'Adresse IP'}
            </span>
            <input
              type="text"
              value={newBridgeIp}
              onChange={(e) => setNewBridgeIp(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
            />
          </label>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-4 py-2.5 rounded-[14px] text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer"
            >
              {lang === 'fr' ? 'Enregistrer' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddBridge(false)}
              className="p-2.5 rounded-[14px] text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/8 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* Multi-Bridge Fleet Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bridges.map((b) => {
          const isPairing = !!(b.pairingUntil && b.pairingUntil > now);
          const remainingSec = isPairing
            ? Math.max(0, Math.ceil(((b.pairingUntil || 0) - now) / 1000))
            : 0;
          const driverMeta = DRIVERS.find((d) => d.id === b.protocol);

          return (
            <div
              key={b.id}
              className="m3-glass rounded-[28px] p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="font-display text-[17px] font-semibold text-slate-900 dark:text-white truncate">
                    {b.name}
                  </h2>
                  <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {b.ip}
                    {b.protocol !== 'serial' ? `:${b.port}` : ''} · {driverMeta?.label} ·{' '}
                    {b.fps} Hz
                  </p>
                </div>
                <span
                  className={`text-[12px] font-medium shrink-0 ${
                    b.online
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500'
                  }`}
                >
                  {b.online
                    ? lang === 'fr'
                      ? 'Connecté'
                      : 'Online'
                    : lang === 'fr'
                      ? 'Hors ligne'
                      : 'Offline'}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-900/8 dark:border-white/8 text-[12.5px] text-slate-600 dark:text-slate-300">
                <span className="tabular-nums">
                  {b.board} · fw {b.fw} · {b.lampCount}{' '}
                  {lang === 'fr' ? 'appareils' : 'devices'}
                </span>

                <div className="flex items-center gap-2">
                  {(() => {
                    const isSelectedOutput =
                      settings.driver === b.protocol &&
                      settings.ip.trim() === b.ip.trim();
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            driver: b.protocol,
                            ip: b.ip,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          isSelectedOutput
                            ? 'bg-emerald-500/16 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                        }`}
                      >
                        {isSelectedOutput && <Check className="w-3.5 h-3.5" />}
                        <span>
                          {isSelectedOutput
                            ? lang === 'fr'
                              ? 'Sortie active'
                              : 'Active output'
                            : lang === 'fr'
                              ? 'Utiliser'
                              : 'Use'}
                        </span>
                      </button>
                    );
                  })()}

                  {b.protocol === 'bridge' && (
                    <>
                      <select
                        aria-label="Canal Wi-Fi ESP-NOW"
                        value={b.channel || 1}
                        onChange={(e) =>
                          onUpdateBridgeChannel(b.id, parseInt(e.target.value, 10))
                        }
                        className="px-2.5 py-1.5 rounded-[12px] text-[12px] font-mono bg-slate-900/6 dark:bg-[#1F2436] text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
                      >
                        {[1, 6, 11, 13].map((ch) => (
                          <option key={ch} value={ch}>
                            CH {ch}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => onStartPairing(b.id)}
                        disabled={isPairing}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          isPairing
                            ? 'bg-amber-500/18 text-amber-600 dark:text-amber-300'
                            : 'bg-[#356BF5]/14 dark:bg-[#669CFF]/18 text-[#1E4FD6] dark:text-[#CBE0FF] hover:bg-[#356BF5]/22'
                        }`}
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span className="tabular-nums">
                          {isPairing
                            ? `${t('pairing_active')} ${remainingSec}s`
                            : t('pair_bridge')}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Strip Geometry & Calibration + USB Hardware / Power Budget */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Primary Strip Geometry & Interactive Corner Picker */}
        <section className="m3-glass rounded-[32px] p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
              {t('strip_geometry')}
            </h2>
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

          {/* Interactive 4-Corner Diagram with Live Calibration Colors */}
          <div className="rounded-[22px] bg-[#0B0E17] p-4 border border-white/10">
            <svg viewBox="0 0 400 220" className="w-full h-auto max-h-[200px]">
              {/* Screen interior */}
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
                fill="rgba(255,255,255,0.72)"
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
                fill="rgba(255,255,255,0.42)"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {settings.reverse ? t('dir_ccw') : t('dir_cw')} · Offset {settings.rotate}
              </text>

              {/* Edge LED visualization */}
              {Array.from({ length: Math.min(20, nl) }).map((_, i) => {
                const c = ringColors[Math.floor((i / Math.max(1, Math.min(20, nl))) * nl)] || [80, 120, 255];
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
                const c = ringColors[nl + Math.floor((i / Math.max(1, Math.min(30, nt))) * nt)] || [80, 120, 255];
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
                const c = ringColors[nl + nt + Math.floor((i / Math.max(1, Math.min(20, nr))) * nr)] || [80, 120, 255];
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

              {/* Interactive Corner Nodes */}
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
                      fontSize="8.5"
                      fontWeight="600"
                    >
                      {active ? '1' : ''}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Numeric Inputs Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-[12px] text-slate-500 dark:text-slate-400">
                {lang === 'fr' ? 'Total LED' : 'Total LEDs'}
              </span>
              <input
                type="number"
                min={12}
                max={500}
                value={settings.leds}
                onChange={(e) =>
                  onUpdateSettings({ leds: Math.max(12, Math.min(500, parseInt(e.target.value, 10) || 60)) })
                }
                className="w-full px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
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
                  onUpdateSettings({ rotate: Math.max(0, parseInt(e.target.value, 10) || 0) })
                }
                className="w-full px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
              />
            </label>

            <div className="col-span-2 space-y-1">
              <span className="text-[12px] text-slate-500 dark:text-slate-400">
                {t('direction')}
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-slate-900/5 dark:bg-white/6">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ reverse: false })}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-[10px] text-[12.5px] font-medium cursor-pointer ${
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
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-[10px] text-[12.5px] font-medium cursor-pointer ${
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
          </div>

          {settings.layoutMode === 'manual' && (
            <div className="grid grid-cols-4 gap-2.5 pt-2">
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
                    className="w-full px-2.5 py-2 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                  />
                </label>
              ))}
            </div>
          )}

          {/* Calibration Test Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-900/8 dark:border-white/8">
            <button
              type="button"
              onClick={() => {
                onEnsureRunning();
                onChangeMode(mode === 'rainbow' ? 'sync' : 'rainbow');
              }}
              className={`px-4 py-2 rounded-full text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`px-4 py-2 rounded-full text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'edges' && running
                  ? 'bg-[#356BF5] text-white'
                  : 'bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14'
              }`}
            >
              {mode === 'edges' && running ? t('calib_stop') : t('calib_edges')}
            </button>
            {isTesting && (
              <span className="text-[12px] text-slate-500 dark:text-slate-400">
                {mode === 'edges'
                  ? lang === 'fr'
                    ? 'G rouge · H vert · D bleu · B jaune'
                    : 'L red · T green · R blue · B yellow'
                  : lang === 'fr'
                    ? 'LED #1 blanche puis spectre'
                    : 'LED #1 white then spectrum'}
              </span>
            )}
          </div>
        </section>

        {/* Power Budget + USB ESP32 Board & MQTT Config */}
        <div className="space-y-6">
          {/* PSU Budget Calculator (matching LumiFlow core/src/lamp.rs) */}
          <section className="m3-glass rounded-[32px] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Zap className="w-5 h-5 text-[#4C8DFF]" />
              <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
                {t('psu_budget')}
              </h2>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="text-[13.5px] text-slate-600 dark:text-slate-300">
                {lang === 'fr' ? 'Bloc d’alimentation 5 V' : '5 V Power Supply'}
              </span>
              <select
                value={settings.maxMa}
                onChange={(e) =>
                  onUpdateSettings({ maxMa: parseInt(e.target.value, 10) })
                }
                className="px-3.5 py-2 rounded-[14px] bg-slate-900/6 dark:bg-[#1E2334] text-[13.5px] font-mono text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                {PSU_OPTIONS.map((opt) => (
                  <option key={opt.ma} value={opt.ma}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="h-2.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    powerOk ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((fullWhiteMa / Math.max(1, safeLimitMa)) * 100))}%`,
                  }}
                />
              </div>
              <p className="text-[12.5px] text-slate-600 dark:text-slate-300 tabular-nums">
                {lang === 'fr'
                  ? `Limite firmware ${safeLimitMa} mA (80 % du bloc) · Blanc à 100 % pour ${settings.leds} LED : ${fullWhiteMa} mA.`
                  : `Firmware limit ${safeLimitMa} mA (80% PSU margin) · Full white for ${settings.leds} LEDs: ${fullWhiteMa} mA.`}
              </p>
              {!powerOk && (
                <p className="text-[12px] text-amber-600 dark:text-amber-300">
                  {lang === 'fr'
                    ? 'Le firmware bridera automatiquement les scènes très blanches pour protéger le bloc.'
                    : 'Firmware will automatically scale down bright white frames to protect the PSU.'}
                </p>
              )}
            </div>
          </section>

          {/* USB Board & Home Assistant MQTT */}
          <section className="m3-glass rounded-[32px] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Cpu className="w-5 h-5 text-[#987BFF]" />
                <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
                  {t('usb_net_title')}
                </h2>
              </div>
              <span className="text-[12px] font-mono text-slate-500 dark:text-slate-400">
                GPIO {settings.gpioPin} · {settings.colorOrder}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  Wi-Fi SSID (2,4 GHz)
                </span>
                <input
                  type="text"
                  value={settings.wifiSsid}
                  onChange={(e) => onUpdateSettings({ wifiSsid: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  Ordre couleur (SET #2)
                </span>
                <select
                  value={settings.colorOrder}
                  onChange={(e) =>
                    onUpdateSettings({
                      colorOrder: e.target.value as LumiFlowSettings['colorOrder'],
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[13.5px] font-mono text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  {(['GRB', 'RGB', 'BRG', 'RBG', 'GBR', 'BGR'] as const).map((ord) => (
                    <option key={ord} value={ord}>
                      {ord}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  Serveur MQTT (Home Assistant)
                </span>
                <input
                  type="text"
                  value={settings.mqttHost}
                  onChange={(e) => onUpdateSettings({ mqttHost: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  Port MQTT · Utilisateur
                </span>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={settings.mqttPort}
                    onChange={(e) =>
                      onUpdateSettings({ mqttPort: parseInt(e.target.value, 10) || 1883 })
                    }
                    className="w-24 px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] tabular-nums text-slate-900 dark:text-white outline-none"
                  />
                  <input
                    type="text"
                    value={settings.mqttUser}
                    onChange={(e) => onUpdateSettings({ mqttUser: e.target.value })}
                    className="flex-1 min-w-0 px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13px] text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-500 dark:text-slate-400">
                <Wifi className="w-3.5 h-3.5 text-emerald-500" />
                {netPushError ? (
                  <span className="text-rose-500">{netPushError}</span>
                ) : lang === 'fr' ? (
                  'Découverte auto Home Assistant active'
                ) : (
                  'Home Assistant MQTT discovery ready'
                )}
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
                    <span>{lang === 'fr' ? 'Appliqué' : 'Saved'}</span>
                  </>
                ) : netPushBusy ? (
                  <span>{lang === 'fr' ? 'Envoi…' : 'Sending…'}</span>
                ) : (
                  <span>{lang === 'fr' ? 'Envoyer à la carte' : 'Push to board'}</span>
                )}
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Native USB ROM Bootloader & ESP-NOW Bridge Firmware Updater */}
      <FirmwareFlasherPanel
        lang={lang}
        running={running}
        isSerialDriver={settings.driver === 'serial'}
        activePort={settings.ip}
        onUseUsbPort={handleUseUsbPort}
        onStopSync={onStopSync}
        bridges={bridges}
        onBridgeFirmwareUpdated={onBridgeFirmwareUpdated}
      />
    </div>
  );
};
