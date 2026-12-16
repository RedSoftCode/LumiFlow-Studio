import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Download,
  Home,
  Lamp,
  Lightbulb,
  Network,
  Plus,
  Radio,
  RefreshCw,
  Settings2,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Usb,
  Wifi,
  X,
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
import { TRANSLATIONS } from '../i18n/translations';
import { AddDeviceWizard } from './AddDeviceWizard';
import { DeviceSettingsModal } from './DeviceSettingsModal';
import { isTauriDesktop, tauriBridge, TauriUsbBoard } from '../bridge/tauri';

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
  areas: EntertainmentArea[];
  onCreateArea: (name: string) => void;
  onDeleteArea: (areaId: string) => void;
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

export const BridgesHub: React.FC<BridgesHubProps> = ({
  lang,
  areas,
  onCreateArea,
  onDeleteArea,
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
  const [settingsDeviceId, setSettingsDeviceId] = useState<string | null>(null);
  const [selectedRoomFilter, setSelectedRoomFilter] = useState<string>('all');
  const [showNewRoom, setShowNewRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');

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

  // Reset room filter if the selected room was deleted
  useEffect(() => {
    if (
      selectedRoomFilter !== 'all' &&
      !areas.some((a) => a.id === selectedRoomFilter)
    ) {
      setSelectedRoomFilter('all');
    }
  }, [areas, selectedRoomFilter]);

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
        roomId: device.roomId || existing.roomId,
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

  const handleCreateRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRoomName.trim();
    if (!trimmed) return;
    onCreateArea(trimmed);
    setNewRoomName('');
    setShowNewRoom(false);
  };

  const fallbackRoomId = areas[0]?.id || '';
  const resolveRoomId = (dev: BridgeDevice) =>
    dev.roomId && areas.some((a) => a.id === dev.roomId)
      ? dev.roomId
      : fallbackRoomId;

  // Build unified list of displayed devices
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
          roomId: fallbackRoomId || undefined,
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

  const allDevices: BridgeDevice[] = implicitActiveDevice
    ? [implicitActiveDevice, ...bridges]
    : bridges;

  const unregisteredUsbBoards = usbBoards.filter(
    (ub) =>
      !allDevices.some(
        (d) =>
          d.protocol === 'serial' &&
          d.ip.trim().toLowerCase() === ub.port.trim().toLowerCase()
      )
  );

  // Room sections to render
  const roomSections =
    selectedRoomFilter === 'all'
      ? areas
          .map((area) => ({
            area,
            devices: allDevices.filter((d) => resolveRoomId(d) === area.id),
          }))
          .filter((sec) => sec.devices.length > 0 || areas.length === 1)
      : areas
          .filter((a) => a.id === selectedRoomFilter)
          .map((area) => ({
            area,
            devices: allDevices.filter((d) => resolveRoomId(d) === area.id),
          }));

  const modalDevice = settingsDeviceId
    ? allDevices.find((d) => d.id === settingsDeviceId) || null
    : null;

  const renderDeviceCard = (dev: BridgeDevice) => {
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

    const liveUsb = isUsb
      ? usbBoards.find(
          (ub) => ub.port.trim().toLowerCase() === dev.ip.trim().toLowerCase()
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

    const flashDoneMsg = flashDoneByPort[dev.ip];
    const flashErrMsg = flashErrByPort[dev.ip];

    return (
      <article
        key={dev.id}
        className={`m3-glass rounded-[28px] p-5 flex flex-col justify-between gap-4 border transition-colors ${
          isActiveOutput
            ? 'border-[#356BF5]/45 dark:border-[#7CAEFF]/40'
            : 'border-transparent'
        }`}
      >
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
              onClick={() => setSettingsDeviceId(dev.id)}
              title={
                lang === 'fr'
                  ? 'Paramètres de l’appareil'
                  : 'Device settings'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              <span className="hidden sm:inline">
                {lang === 'fr' ? 'Paramètres' : 'Settings'}
              </span>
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
  };

  return (
    <div className="flex-1 flex flex-col gap-5 lg:gap-6 pb-20 lg:pb-2 w-full">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[26px] sm:text-[30px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
            {t('bridges_title')}
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">
            {t('bridges_sub')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {desktopMode && (
            <button
              type="button"
              onClick={() =>
                usbBusy ? handlePauseAndScan() : void scanUsbBoards()
              }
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

      {/* Room Filter & Room Management Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-full m3-glass-subtle">
          <button
            type="button"
            onClick={() => setSelectedRoomFilter('all')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium transition-all cursor-pointer whitespace-nowrap ${
              selectedRoomFilter === 'all'
                ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>{lang === 'fr' ? 'Toutes les pièces' : 'All rooms'}</span>
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-900/8 dark:bg-white/10 tabular-nums">
              {allDevices.length}
            </span>
          </button>

          {areas.map((area) => {
            const active = selectedRoomFilter === area.id;
            const count = allDevices.filter(
              (d) => resolveRoomId(d) === area.id
            ).length;
            return (
              <div key={area.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setSelectedRoomFilter(area.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Home className="w-3.5 h-3.5 opacity-70" />
                  <span>{area.name}</span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-900/8 dark:bg-white/10 tabular-nums">
                    {count}
                  </span>
                </button>
                {active && areas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteArea(area.id)}
                    title={
                      lang === 'fr' ? 'Supprimer cette pièce' : 'Delete room'
                    }
                    className="ml-0.5 mr-1 p-1 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showNewRoom ? (
          <form
            onSubmit={handleCreateRoomSubmit}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder={
                lang === 'fr' ? 'Ex. Bureau, Salon…' : 'e.g. Office, Living…'
              }
              autoFocus
              className="px-3.5 py-2 rounded-full text-[13px] m3-glass text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] cursor-pointer"
            >
              {lang === 'fr' ? 'Créer' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewRoom(false);
                setNewRoomName('');
              }}
              className="p-2 rounded-full text-slate-500 hover:bg-slate-900/8 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowNewRoom(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'fr' ? 'Nouvelle pièce' : 'New room'}</span>
          </button>
        )}
      </div>

      {/* Unregistered USB board banner */}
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

      {/* Devices grouped by Room */}
      {allDevices.length === 0 ? (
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
        <div className="space-y-7">
          {roomSections.map(({ area, devices }) => (
            <section key={area.id} className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Home className="w-4 h-4 text-[#356BF5] dark:text-[#7AA9FF] shrink-0" />
                  <h2 className="font-display text-[18px] font-semibold text-slate-900 dark:text-white truncate">
                    {area.name}
                  </h2>
                  <span className="text-[12px] text-slate-500 dark:text-slate-400 tabular-nums">
                    · {devices.length}{' '}
                    {lang === 'fr'
                      ? devices.length > 1
                        ? 'appareils'
                        : 'appareil'
                      : devices.length === 1
                        ? 'device'
                        : 'devices'}
                  </span>
                </div>

                {areas.length > 1 && selectedRoomFilter === 'all' && (
                  <button
                    type="button"
                    onClick={() => onDeleteArea(area.id)}
                    title={
                      lang === 'fr' ? 'Supprimer cette pièce' : 'Delete room'
                    }
                    className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {devices.length === 0 ? (
                <div className="m3-glass rounded-[24px] p-6 flex flex-wrap items-center justify-between gap-4">
                  <p className="text-[13.5px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr'
                      ? `Aucun appareil dans « ${area.name} » pour le moment.`
                      : `No devices in "${area.name}" yet.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowWizard(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5]/14 text-[#255BE6] dark:text-[#96BCFF] hover:bg-[#356BF5]/22 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'fr'
                        ? `Ajouter dans ${area.name}`
                        : `Add to ${area.name}`}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                  {devices.map(renderDeviceCard)}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Guided Add Device Wizard Modal */}
      {showWizard && (
        <AddDeviceWizard
          lang={lang}
          running={running}
          settings={settings}
          areas={areas}
          defaultRoomId={
            selectedRoomFilter !== 'all' ? selectedRoomFilter : areas[0]?.id
          }
          existingBridges={bridges}
          onClose={() => setShowWizard(false)}
          onComplete={handleWizardComplete}
          onStopSync={onStopSync}
        />
      )}

      {/* Per-Device Settings Modal (includes Strip Layout for strips & USB options for USB devices) */}
      {modalDevice && (
        <DeviceSettingsModal
          lang={lang}
          device={modalDevice}
          isImplicit={modalDevice.id === '__active_current__'}
          isActiveOutput={
            settings.driver === modalDevice.protocol &&
            settings.ip.trim().toLowerCase() ===
              modalDevice.ip.trim().toLowerCase()
          }
          areas={areas}
          settings={settings}
          effectiveLayout={effectiveLayout}
          ringColors={ringColors}
          mode={mode}
          running={running}
          liveUsb={
            modalDevice.protocol === 'serial'
              ? usbBoards.find(
                  (ub) =>
                    ub.port.trim().toLowerCase() ===
                    modalDevice.ip.trim().toLowerCase()
                ) || null
              : null
          }
          usbBusy={usbBusy}
          bundledFw={bundledFw}
          isFlashing={flashingPort === modalDevice.ip}
          flashPct={flashPct}
          flashStage={flashStage}
          flashDoneMsg={flashDoneByPort[modalDevice.ip]}
          flashErrMsg={flashErrByPort[modalDevice.ip]}
          onClose={() => setSettingsDeviceId(null)}
          onUpdateDevice={(patch) => {
            if (modalDevice.id !== '__active_current__') {
              onUpdateBridge(modalDevice.id, patch);
            }
          }}
          onSaveImplicitDevice={(saved) => {
            onAddBridge(saved);
            setSettingsDeviceId(saved.id);
          }}
          onUpdateSettings={onUpdateSettings}
          onChangeMode={onChangeMode}
          onEnsureRunning={onEnsureRunning}
          onPauseAndScan={handlePauseAndScan}
          onRescanUsb={() => void scanUsbBoards()}
          onFlashDevice={() =>
            void handleFlashDevice(
              modalDevice.ip,
              modalDevice.id === '__active_current__'
                ? undefined
                : modalDevice.id
            )
          }
        />
      )}
    </div>
  );
};
