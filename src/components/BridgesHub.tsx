import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Lamp,
  Lightbulb,
  Network,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings2,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Usb,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  BridgeDevice,
  DeviceCategory,
  DriverId,
  Lang,
  LumiFlowSettings,
  Rgb,
  SyncMode,
} from '../types/lumiflow';
import { DRIVERS } from '../data/defaults';
import { rgbCss } from '../engine/colorMath';
import { TRANSLATIONS } from '../i18n/translations';
import { AddDeviceWizard } from './AddDeviceWizard';
import { isTauriDesktop, tauriBridge, TauriUsbBoard } from '../bridge/tauri';

const COLOR_ORDER_INDEX: Record<LumiFlowSettings['colorOrder'], number> = {
  GRB: 0,
  RGB: 1,
  BRG: 2,
  RBG: 3,
  GBR: 4,
  BGR: 5,
};

const CATEGORY_ICONS: Record<
  DeviceCategory,
  React.ComponentType<{ className?: string }>
> = {
  strip: Sliders,
  bridge: Radio,
  'gradient-bar': Cpu,
  bulb: Lightbulb,
  'floor-lamp': Lamp,
  ceiling: Sun,
};

const CATEGORY_LABELS: Record<DeviceCategory, { fr: string; en: string }> = {
  strip: { fr: 'Bande LED', en: 'LED Strip' },
  bridge: { fr: 'Pont LumiFlow', en: 'LumiFlow Bridge' },
  'gradient-bar': { fr: 'Barre lumineuse', en: 'Light Bar' },
  bulb: { fr: 'Ampoule', en: 'Bulb' },
  'floor-lamp': { fr: 'Lampadaire', en: 'Floor Lamp' },
  ceiling: { fr: 'Plafonnier', en: 'Ceiling Light' },
};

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

interface BridgesHubProps {
  lang: Lang;
  bridges: BridgeDevice[];
  onAddBridge: (bridge: BridgeDevice) => void;
  onUpdateBridge: (bridgeId: string, patch: Partial<BridgeDevice>) => void;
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
  onUpdateBridge,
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
  const desktopMode = isTauriDesktop();

  const [showWizard, setShowWizard] = useState(false);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [netSavedToast, setNetSavedToast] = useState(false);
  const [netPushBusy, setNetPushBusy] = useState(false);
  const [netPushError, setNetPushError] = useState<string | null>(null);

  // Live USB board state shared across all device cards
  const [usbScanning, setUsbScanning] = useState(false);
  const [usbBusy, setUsbBusy] = useState(false);
  const [usbBoards, setUsbBoards] = useState<TauriUsbBoard[]>([]);
  const [bundledFw, setBundledFw] = useState<string | null>(null);

  // Per-card firmware flashing state
  const [flashingPort, setFlashingPort] = useState<string | null>(null);
  const [flashPct, setFlashPct] = useState(0);
  const [flashStage, setFlashStage] = useState('');
  const [flashDoneByPort, setFlashDoneByPort] = useState<Record<string, string>>({});
  const [flashErrByPort, setFlashErrByPort] = useState<Record<string, string>>({});

  const scanUsbBoards = useCallback(async () => {
    if (!desktopMode || flashingPort) return;
    setUsbScanning(true);
    try {
      const res = await tauriBridge.lampScan();
      setUsbBusy(Boolean(res.busy));
      if (res.busy) return;
      setBundledFw(res.bundled ?? null);
      const boards = res.boards || [];
      setUsbBoards(boards);
      // Auto-bind first detected lamp only if user has no output address yet
      const primary = boards.find((b) => b.kind === 'lamp');
      if (primary && !settings.ip.trim()) {
        onUpdateSettings({
          driver: 'serial',
          ip: primary.port,
          ...(primary.leds && primary.leds >= 12 ? { leds: primary.leds } : {}),
        });
      }
    } catch {
      // Ignore transient scan errors
    } finally {
      setUsbScanning(false);
    }
  }, [desktopMode, flashingPort, settings.ip, onUpdateSettings]);

  useEffect(() => {
    if (!desktopMode) return;
    const id = window.setTimeout(() => {
      void scanUsbBoards();
    }, running ? 120 : 350);
    return () => window.clearTimeout(id);
  }, [desktopMode, running, scanUsbBoards]);

  const handlePauseAndScan = () => {
    onStopSync();
    setUsbBusy(false);
    window.setTimeout(() => {
      void scanUsbBoards();
    }, 450);
  };

  const handleFlashDevice = async (port: string, bridgeId?: string) => {
    if (!desktopMode || !port || flashingPort) return;
    setFlashingPort(port);
    setFlashPct(2);
    setFlashDoneByPort((prev) => {
      const copy = { ...prev };
      delete copy[port];
      return copy;
    });
    setFlashErrByPort((prev) => {
      const copy = { ...prev };
      delete copy[port];
      return copy;
    });
    setFlashStage(
      lang === 'fr' ? 'Préparation de la carte…' : 'Preparing board…'
    );

    const pollId = window.setInterval(async () => {
      try {
        const p = await tauriBridge.lampProgress();
        setFlashPct(p);
        if (p > 0 && p < 100) {
          setFlashStage(
            lang === 'fr'
              ? `Mise à jour du firmware · ${p} %`
              : `Updating firmware · ${p}%`
          );
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 250);

    try {
      const res = await tauriBridge.lampInstall(port);
      window.clearInterval(pollId);
      setFlashPct(100);
      setFlashingPort(null);
      const nextFw = res.fw || bundledFw || '';
      if (bridgeId && nextFw) {
        onUpdateBridge(bridgeId, {
          fw: nextFw,
          ...(res.port ? { ip: res.port } : {}),
        });
      }
      setFlashDoneByPort((prev) => ({
        ...prev,
        [port]: res.press_rst
          ? lang === 'fr'
            ? 'Installé. Appuyez sur RST sur la carte pour la démarrer.'
            : 'Installed. Press RST on the board to start it.'
          : lang === 'fr'
            ? `Firmware mis à jour (v${nextFw}) et prêt.`
            : `Firmware updated (v${nextFw}) and ready.`,
      }));
      void scanUsbBoards();
    } catch (err) {
      window.clearInterval(pollId);
      setFlashingPort(null);
      setFlashErrByPort((prev) => ({
        ...prev,
        [port]: err instanceof Error ? err.message : String(err),
      }));
    }
  };

  const handleWizardComplete = (
    device: BridgeDevice,
    patch: Partial<LumiFlowSettings>,
    activateNow: boolean
  ) => {
    const existing = bridges.find(
      (b) =>
        b.protocol === device.protocol &&
        b.ip.trim().toLowerCase() === device.ip.trim().toLowerCase()
    );
    if (existing) {
      onUpdateBridge(existing.id, {
        name: device.name,
        deviceType: device.deviceType,
        fw: device.fw || existing.fw,
        leds: device.leds ?? existing.leds,
        channel: device.channel ?? existing.channel,
      });
    } else {
      onAddBridge(device);
    }
    if (activateNow) {
      onUpdateSettings(patch);
    }
    setShowWizard(false);
    void scanUsbBoards();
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

  // Build unified list of displayed device cards:
  // 1) All user-saved devices in `bridges`
  // 2) If active `settings.ip` isn't already saved as a card, show it as an active card so
  //    existing setups (e.g. COM3) are immediately visible & manageable.
  const activeSavedMatch = bridges.some(
    (b) =>
      b.protocol === settings.driver &&
      b.ip.trim().toLowerCase() === settings.ip.trim().toLowerCase()
  );
  const activeDriverMeta =
    DRIVERS.find((d) => d.id === settings.driver) || DRIVERS[0];

  const implicitActiveDevice: BridgeDevice | null =
    settings.ip.trim() && !activeSavedMatch
      ? {
          id: '__active_current__',
          name: `${activeDriverMeta.label} (${settings.ip.trim()})`,
          protocol: settings.driver,
          deviceType: settings.driver === 'bridge' ? 'bridge' : 'strip',
          ip: settings.ip.trim(),
          port:
            settings.driver === 'serial'
              ? 921600
              : settings.driver === 'govee'
                ? 4003
                : settings.driver === 'wled'
                  ? 4048
                  : 4210,
          online: true,
          fw: '',
          board: activeDriverMeta.label,
          leds: settings.leds,
          mqttConnected: false,
          lampCount: 0,
          fps: activeDriverMeta.fps,
        }
      : null;

  const displayedDevices: BridgeDevice[] = implicitActiveDevice
    ? [implicitActiveDevice, ...bridges]
    : bridges;

  // Unregistered plugged-in USB boards (e.g., new ESP32-S2 not yet added as a device)
  const unregisteredUsbBoards = usbBoards.filter(
    (ub) =>
      !displayedDevices.some(
        (d) =>
          d.protocol === 'serial' &&
          d.ip.trim().toLowerCase() === ub.port.trim().toLowerCase()
      )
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
    <div className="space-y-6 pb-20 lg:pb-6 w-full">
      {/* Header with primary Add Device button */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
            {t('bridges_title')}
          </h1>
          <p className="mt-1 text-[14px] text-slate-500 dark:text-slate-400">
            {t('bridges_sub')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {desktopMode && (
            <button
              type="button"
              onClick={() => (usbBusy ? handlePauseAndScan() : void scanUsbBoards())}
              disabled={usbScanning || Boolean(flashingPort)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium m3-glass text-slate-800 dark:text-slate-100 hover:bg-white/90 dark:hover:bg-white/12 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-4 h-4 ${usbScanning ? 'animate-spin' : ''}`}
              />
              <span>
                {usbBusy
                  ? lang === 'fr'
                    ? 'Mettre en veille & scanner'
                    : 'Pause & scan USB'
                  : lang === 'fr'
                    ? 'Scanner USB'
                    : 'Scan USB'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowWizard(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] shadow-[0_8px_22px_rgba(53,107,245,0.3)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>
              {lang === 'fr' ? 'Ajouter un appareil' : 'Add a device'}
            </span>
          </button>
        </div>
      </header>

      {/* Unregistered USB board banner (if plugged in and not yet in the device list) */}
      {desktopMode && unregisteredUsbBoards.length > 0 && (
        <div className="m3-glass rounded-[24px] p-4 sm:p-5 border border-[#356BF5]/30 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-[14px] bg-[#356BF5]/15 text-[#356BF5] dark:text-[#86B4FF] flex items-center justify-center shrink-0">
              <Usb className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-slate-900 dark:text-white">
                {lang === 'fr'
                  ? `Nouvelle carte USB détectée sur ${unregisteredUsbBoards[0].port}`
                  : `New USB board detected on ${unregisteredUsbBoards[0].port}`}
              </div>
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                {unregisteredUsbBoards[0].kind === 'lamp'
                  ? `LumiFlow v${unregisteredUsbBoards[0].fw} · ${unregisteredUsbBoards[0].leds || 60} LED`
                  : lang === 'fr'
                    ? 'Prête à être installée et configurée via l’assistant d’appairage.'
                    : 'Ready to install firmware and set up via the pairing wizard.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowWizard(true)}
            className="px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] cursor-pointer whitespace-nowrap shrink-0"
          >
            {lang === 'fr' ? 'Configurer maintenant' : 'Set up now'}
          </button>
        </div>
      )}

      {/* Section 1: Connected & Registered Devices (rich cards with inline firmware updates) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
            {lang === 'fr' ? 'Appareils connectés' : 'Connected devices'}
          </h2>
          <span className="text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums">
            {displayedDevices.length}{' '}
            {lang === 'fr'
              ? displayedDevices.length > 1
                ? 'appareils'
                : 'appareil'
              : displayedDevices.length === 1
                ? 'device'
                : 'devices'}
          </span>
        </div>

        {displayedDevices.length === 0 ? (
          <div className="m3-glass rounded-[28px] p-8 sm:p-10 text-center space-y-4">
            <div className="w-14 h-14 rounded-[20px] bg-[#356BF5]/12 text-[#356BF5] dark:text-[#86B4FF] mx-auto flex items-center justify-center">
              <Plus className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="font-display text-[18px] font-semibold text-slate-900 dark:text-white">
                {lang === 'fr'
                  ? 'Aucun appareil configuré'
                  : 'No device configured yet'}
              </h3>
              <p className="text-[13.5px] text-slate-500 dark:text-slate-400">
                {lang === 'fr'
                  ? 'Ajoutez votre bande LED USB, lampe Govee, ruban WLED ou pont LumiFlow en quelques étapes guidées.'
                  : 'Add your USB LED strip, Govee light, WLED strip, or LumiFlow bridge in a few guided steps.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowWizard(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {lang === 'fr'
                  ? 'Ajouter mon premier appareil'
                  : 'Add my first device'}
              </span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
            {displayedDevices.map((dev) => {
              const isImplicit = dev.id === '__active_current__';
              const isActiveOutput =
                settings.driver === dev.protocol &&
                settings.ip.trim().toLowerCase() === dev.ip.trim().toLowerCase();
              const isUsb = dev.protocol === 'serial';
              const driverMeta = DRIVERS.find((d) => d.id === dev.protocol);
              const cat: DeviceCategory =
                dev.deviceType || (dev.protocol === 'bridge' ? 'bridge' : 'strip');
              const CatIcon = CATEGORY_ICONS[cat] || DRIVER_ICONS[dev.protocol];
              const catLabel =
                lang === 'fr' ? CATEGORY_LABELS[cat].fr : CATEGORY_LABELS[cat].en;

              // Match live USB board info if this card is a USB device
              const liveUsb = isUsb
                ? usbBoards.find(
                    (ub) =>
                      ub.port.trim().toLowerCase() === dev.ip.trim().toLowerCase()
                  ) || null
                : null;
              const liveFw = liveUsb?.fw || dev.fw;
              const isFlashingThis = flashingPort === dev.ip;
              const canFlashThis =
                desktopMode &&
                isUsb &&
                bundledFw !== null &&
                liveUsb !== null &&
                (liveUsb.kind === 'new' ||
                  liveUsb.kind === 'other' ||
                  Boolean(liveUsb.update));
              const isExpanded = expandedCardId === dev.id;

              const flashDoneMsg = flashDoneByPort[dev.ip];
              const flashErrMsg = flashErrByPort[dev.ip];

              return (
                <article
                  key={dev.id}
                  className={`m3-glass rounded-[26px] p-5 flex flex-col justify-between gap-4 border transition-colors ${
                    isActiveOutput
                      ? 'border-[#356BF5]/45 dark:border-[#7CAEFF]/40'
                      : 'border-transparent'
                  }`}
                >
                  {/* Card Header */}
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                            isActiveOutput
                              ? 'bg-[#356BF5] text-white'
                              : 'bg-slate-900/6 dark:bg-white/8 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <CatIcon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-[16px] font-semibold text-slate-900 dark:text-white truncate">
                            {dev.name}
                          </h3>
                          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400 truncate">
                            {catLabel} · {driverMeta?.label || dev.protocol}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`text-[11.5px] font-medium px-2.5 py-1 rounded-full shrink-0 ${
                          isActiveOutput
                            ? 'bg-emerald-500/16 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-900/6 dark:bg-white/8 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isActiveOutput
                          ? lang === 'fr'
                            ? 'Actif'
                            : 'Active'
                          : lang === 'fr'
                            ? 'Enregistré'
                            : 'Saved'}
                      </span>
                    </div>

                    {/* Metadata chips */}
                    <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono text-slate-600 dark:text-slate-300">
                      <span className="px-2.5 py-1 rounded-[10px] bg-slate-900/5 dark:bg-white/6">
                        {dev.ip}
                      </span>
                      {(dev.leds || isActiveOutput) && (
                        <span className="px-2.5 py-1 rounded-[10px] bg-slate-900/5 dark:bg-white/6 tabular-nums">
                          {isActiveOutput ? settings.leds : dev.leds} LED
                        </span>
                      )}
                      {liveFw && (
                        <span
                          className={`px-2.5 py-1 rounded-[10px] ${
                            liveUsb?.update
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-900/5 dark:bg-white/6'
                          }`}
                        >
                          fw v{liveFw}
                          {liveUsb?.update && bundledFw ? ` → v${bundledFw}` : ''}
                        </span>
                      )}
                      {isUsb && desktopMode && !liveUsb && (
                        <span className="px-2.5 py-1 rounded-[10px] bg-slate-900/5 dark:bg-white/6 text-slate-500 dark:text-slate-400 font-sans">
                          {usbBusy && isActiveOutput
                            ? lang === 'fr'
                              ? 'Synchro active'
                              : 'Sync active'
                            : lang === 'fr'
                              ? 'Non détectée'
                              : 'Not detected'}
                        </span>
                      )}
                    </div>

                    {/* Inline Firmware Progress / Messages on this card */}
                    {isFlashingThis && (
                      <div className="space-y-1.5 pt-1">
                        <div className="h-2 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#356BF5] to-[#987BFF] transition-all duration-200"
                            style={{ width: `${flashPct}%` }}
                          />
                        </div>
                        <p className="text-[11.5px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {flashStage}
                        </p>
                      </div>
                    )}

                    {flashDoneMsg && (
                      <div className="flex items-center gap-1.5 text-[12px] text-emerald-600 dark:text-emerald-400">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{flashDoneMsg}</span>
                      </div>
                    )}

                    {flashErrMsg && (
                      <div className="flex items-center gap-1.5 text-[12px] text-rose-500">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{flashErrMsg}</span>
                      </div>
                    )}
                  </div>

                  {/* Inline Quick-Edit Drawer inside the card */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-slate-900/8 dark:border-white/8 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label className="space-y-1">
                          <span className="text-[11.5px] text-slate-500 dark:text-slate-400">
                            {isUsb
                              ? lang === 'fr'
                                ? 'Port USB'
                                : 'USB Port'
                              : lang === 'fr'
                                ? 'Adresse IP'
                                : 'IP Address'}
                          </span>
                          <input
                            type="text"
                            value={isActiveOutput ? settings.ip : dev.ip}
                            onChange={(e) => {
                              const nextIp = e.target.value;
                              if (!isImplicit) {
                                onUpdateBridge(dev.id, { ip: nextIp });
                              }
                              if (isActiveOutput) {
                                onUpdateSettings({ ip: nextIp });
                              }
                            }}
                            className="w-full px-3 py-1.5 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[11.5px] text-slate-500 dark:text-slate-400">
                            {lang === 'fr' ? 'Nombre de LED' : 'LED count'}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={driverMeta?.maxLeds || 1000}
                            value={isActiveOutput ? settings.leds : dev.leds || 60}
                            onChange={(e) => {
                              const nextLeds = Math.max(
                                1,
                                Math.min(
                                  driverMeta?.maxLeds || 1000,
                                  parseInt(e.target.value, 10) || 60
                                )
                              );
                              if (!isImplicit) {
                                onUpdateBridge(dev.id, { leds: nextLeds });
                              }
                              if (isActiveOutput) {
                                onUpdateSettings({ leds: nextLeds });
                              }
                            }}
                            className="w-full px-3 py-1.5 rounded-[12px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                          />
                        </label>
                      </div>

                      {isImplicit && (
                        <button
                          type="button"
                          onClick={() => {
                            onAddBridge({
                              ...dev,
                              id: `dev-${Date.now()}`,
                              fw: liveFw || '',
                            });
                            setExpandedCardId(null);
                          }}
                          className="w-full py-2 rounded-[12px] text-[12.5px] font-medium bg-[#356BF5]/14 text-[#255BE6] dark:text-[#96BCFF] hover:bg-[#356BF5]/22 cursor-pointer"
                        >
                          {lang === 'fr'
                            ? 'Enregistrer dans mes appareils'
                            : 'Save to my devices'}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Card Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-900/8 dark:border-white/8">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isActiveOutput && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              driver: dev.protocol,
                              ip: dev.ip,
                              ...(dev.leds && dev.leds >= 1 ? { leds: dev.leds } : {}),
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{lang === 'fr' ? 'Utiliser' : 'Use'}</span>
                        </button>
                      )}

                      {isUsb && desktopMode && usbBusy && isActiveOutput && (
                        <button
                          type="button"
                          onClick={handlePauseAndScan}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-amber-500/16 text-amber-700 dark:text-amber-300 hover:bg-amber-500/24 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'fr' ? 'Vérifier MAJ' : 'Check firmware'}
                          </span>
                        </button>
                      )}

                      {canFlashThis && !usbBusy && (
                        <button
                          type="button"
                          disabled={Boolean(flashingPort)}
                          onClick={() =>
                            void handleFlashDevice(
                              dev.ip,
                              isImplicit ? undefined : dev.id
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-[#356BF5]/16 text-[#255BE6] dark:bg-[#669CFF]/20 dark:text-[#A9CAFF] hover:bg-[#356BF5]/24 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {liveUsb?.kind === 'lamp'
                              ? lang === 'fr'
                                ? `Mettre à jour v${bundledFw}`
                                : `Update v${bundledFw}`
                              : lang === 'fr'
                                ? 'Installer firmware'
                                : 'Install firmware'}
                          </span>
                        </button>
                      )}

                      {isUsb &&
                        desktopMode &&
                        !usbBusy &&
                        liveUsb?.kind === 'lamp' &&
                        !liveUsb.update &&
                        bundledFw && (
                          <button
                            type="button"
                            disabled={Boolean(flashingPort)}
                            onClick={() =>
                              void handleFlashDevice(
                                dev.ip,
                                isImplicit ? undefined : dev.id
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-slate-900/5 dark:bg-white/6 text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/12 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'fr' ? 'Réinstaller fw' : 'Reinstall fw'}
                            </span>
                          </button>
                        )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCardId(isExpanded ? null : dev.id)
                        }
                        title={lang === 'fr' ? 'Paramètres' : 'Settings'}
                        className={`p-2 rounded-full transition-colors cursor-pointer ${
                          isExpanded
                            ? 'bg-[#356BF5]/15 text-[#356BF5] dark:text-[#86B4FF]'
                            : 'text-slate-500 hover:bg-slate-900/8 dark:hover:bg-white/10'
                        }`}
                      >
                        <Settings2 className="w-4 h-4" />
                      </button>

                      {!isImplicit && (
                        <button
                          type="button"
                          onClick={() => onRemoveBridge(dev.id)}
                          title={lang === 'fr' ? 'Supprimer' : 'Remove'}
                          className="p-2 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Strip Layout around the screen */}
      <section className="m3-glass rounded-[28px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr'
                ? 'Disposition autour de l’écran'
                : 'Strip around the screen'}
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

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-center">
          {/* Interactive 4-Corner Diagram */}
          <div className="rounded-[22px] bg-[#0B0E17] p-4 sm:p-5 border border-white/10">
            <svg viewBox="0 0 400 220" className="w-full h-auto max-h-[300px]">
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
                    nl + Math.floor((i / Math.max(1, Math.min(30, nt))) * nt)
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
                  max={1000}
                  value={settings.leds}
                  onChange={(e) =>
                    onUpdateSettings({
                      leds: Math.max(
                        12,
                        Math.min(1000, parseInt(e.target.value, 10) || 60)
                      ),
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
                    onUpdateSettings({
                      rotate: Math.max(0, parseInt(e.target.value, 10) || 0),
                    })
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
                      onChange={(e) =>
                        handleSideChange(side.idx, parseInt(e.target.value, 10))
                      }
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
                {mode === 'rainbow' && running
                  ? t('calib_stop')
                  : t('calib_rainbow')}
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

      {/* Collapsible Advanced Hardware Settings */}
      <section className="m3-glass rounded-[28px] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-900/3 dark:hover:bg-white/3 transition-colors cursor-pointer"
        >
          <div>
            <div className="font-display text-[16px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr'
                ? 'Options avancées de la carte USB'
                : 'Advanced USB board options'}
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
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  {lang === 'fr'
                    ? 'À modifier uniquement si le rouge et le vert sont inversés.'
                    : 'Only change this if red and green appear swapped.'}
                </p>
              </label>
            </div>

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
                    onChange={(e) =>
                      onUpdateSettings({ wifiSsid: e.target.value })
                    }
                    placeholder={
                      lang === 'fr' ? 'Nom du réseau Wi-Fi' : 'Wi-Fi name'
                    }
                    className="w-full px-3 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[13.5px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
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
                        onUpdateSettings({
                          mqttPort: parseInt(e.target.value, 10) || 1883,
                        })
                      }
                      className="w-20 px-2.5 py-2 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[13px] tabular-nums text-slate-900 dark:text-white outline-none"
                    />
                    <input
                      type="text"
                      value={settings.mqttUser}
                      onChange={(e) =>
                        onUpdateSettings({ mqttUser: e.target.value })
                      }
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
                    <span>
                      {lang === 'fr'
                        ? 'Envoyer à la carte USB'
                        : 'Apply to USB board'}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Guided Add Device Wizard Modal */}
      {showWizard && (
        <AddDeviceWizard
          lang={lang}
          running={running}
          settings={settings}
          existingBridges={bridges}
          onClose={() => setShowWizard(false)}
          onComplete={handleWizardComplete}
          onStopSync={onStopSync}
        />
      )}
    </div>
  );
};
