import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Cpu,
  Download,
  Lamp,
  Lightbulb,
  Network,
  Radio,
  RefreshCw,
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
} from '../types/lumiflow';
import { DRIVERS } from '../data/defaults';
import { isTauriDesktop, tauriBridge, TauriUsbBoard } from '../bridge/tauri';

interface AddDeviceWizardProps {
  lang: Lang;
  running: boolean;
  settings: LumiFlowSettings;
  areas: EntertainmentArea[];
  defaultRoomId?: string;
  existingBridges: BridgeDevice[];
  onClose: () => void;
  onComplete: (
    device: BridgeDevice,
    settingsPatch: Partial<LumiFlowSettings>,
    activateNow: boolean
  ) => void;
  onStopSync: () => void;
}

type ConnectionChoice = 'serial' | 'wled' | 'govee' | 'bridge' | 'dmx';

const CONNECTION_OPTIONS: Array<{
  id: ConnectionChoice;
  titleFr: string;
  titleEn: string;
  subFr: string;
  subEn: string;
  badgeFr: string;
  badgeEn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'serial',
    titleFr: 'Câble USB',
    titleEn: 'USB Cable',
    subFr: 'Ruban LED ou carte LumiFlow (ESP32-S2) branchée directement sur ce PC.',
    subEn: 'LED strip or LumiFlow board (ESP32-S2) plugged directly into this PC.',
    badgeFr: '60 Hz · Latence minimale',
    badgeEn: '60 Hz · Lowest latency',
    icon: Usb,
  },
  {
    id: 'wled',
    titleFr: 'Wi-Fi (WLED)',
    titleEn: 'Wi-Fi (WLED)',
    subFr: 'Ruban ou lampe contrôlée par WLED sur votre réseau local (DDP).',
    subEn: 'WLED strip or lamp connected to your local Wi-Fi (DDP).',
    badgeFr: 'Réseau local',
    badgeEn: 'Local Wi-Fi',
    icon: Wifi,
  },
  {
    id: 'govee',
    titleFr: 'Govee (Wi-Fi LAN)',
    titleEn: 'Govee (Wi-Fi LAN)',
    subFr: 'Ruban, barre ou lampe Govee compatible avec le Contrôle LAN.',
    subEn: 'Govee strip, light bar, or lamp with LAN Control enabled.',
    badgeFr: 'Jusqu’à 28 zones',
    badgeEn: 'Up to 28 zones',
    icon: Sparkles,
  },
  {
    id: 'bridge',
    titleFr: 'Pont LumiFlow (Radio)',
    titleEn: 'LumiFlow Bridge (Radio)',
    subFr: 'Pont Ethernet ESP-NOW ou lampe sans fil appairée à un pont.',
    subEn: 'ESP-NOW Ethernet bridge or wireless lamp paired to a bridge.',
    badgeFr: '60 Hz · Multi-lampes',
    badgeEn: '60 Hz · Multi-lamp',
    icon: Radio,
  },
  {
    id: 'dmx',
    titleFr: 'Réseau DMX (sACN / Art-Net)',
    titleEn: 'Network DMX (sACN / Art-Net)',
    subFr: 'Contrôleur LED réseau E1.31 (sACN) ou nœud scénique Art-Net.',
    subEn: 'Network E1.31 (sACN) LED controller or Art-Net DMX node.',
    badgeFr: 'Multi-univers',
    badgeEn: 'Multi-universe',
    icon: Network,
  },
];

const DEVICE_TYPES: Array<{
  id: DeviceCategory;
  titleFr: string;
  titleEn: string;
  subFr: string;
  subEn: string;
  icon: React.ComponentType<{ className?: string }>;
  connections: ConnectionChoice[];
  defaultLeds: number;
}> = [
  {
    id: 'strip',
    titleFr: 'Bande LED',
    titleEn: 'LED Strip',
    subFr: 'Ruban lumineux derrière l’écran ou le long du bureau.',
    subEn: 'Ambient LED strip behind the monitor or desk.',
    icon: Sliders,
    connections: ['serial', 'wled', 'govee', 'bridge', 'dmx'],
    defaultLeds: 120,
  },
  {
    id: 'bridge',
    titleFr: 'Pont LumiFlow',
    titleEn: 'LumiFlow Bridge',
    subFr: 'Boîtier central Ethernet qui pilote vos lampes radio sans fil.',
    subEn: 'Ethernet hub that drives your wireless radio lights.',
    icon: Radio,
    connections: ['bridge'],
    defaultLeds: 120,
  },
  {
    id: 'gradient-bar',
    titleFr: 'Barre lumineuse',
    titleEn: 'Light Bar',
    subFr: 'Barre LED multi-segments placée à gauche, droite ou sous l’écran.',
    subEn: 'Multi-segment light bar next to or under the screen.',
    icon: Cpu,
    connections: ['serial', 'wled', 'govee', 'bridge', 'dmx'],
    defaultLeds: 45,
  },
  {
    id: 'bulb',
    titleFr: 'Ampoule connectée',
    titleEn: 'Smart Bulb',
    subFr: 'Ampoule d’ambiance pour éclairer une zone de la pièce.',
    subEn: 'Ambient bulb to light up a zone of the room.',
    icon: Lightbulb,
    connections: ['wled', 'govee', 'bridge'],
    defaultLeds: 12,
  },
  {
    id: 'floor-lamp',
    titleFr: 'Lampadaire',
    titleEn: 'Floor Lamp',
    subFr: 'Colonne ou lampadaire d’angle synchronisé avec l’écran.',
    subEn: 'Corner floor lamp synchronized with the screen.',
    icon: Lamp,
    connections: ['wled', 'govee', 'bridge'],
    defaultLeds: 60,
  },
  {
    id: 'ceiling',
    titleFr: 'Plafonnier / Applique',
    titleEn: 'Ceiling / Wall Light',
    subFr: 'Éclairage diffus d’ambiance au plafond ou au mur.',
    subEn: 'Diffused ceiling or wall ambient light.',
    icon: Sun,
    connections: ['wled', 'govee', 'bridge', 'dmx'],
    defaultLeds: 28,
  },
];

const PSU_OPTIONS = [
  { ma: 2000, label: '2 A (USB / 10 W)' },
  { ma: 3000, label: '3 A (15 W)' },
  { ma: 4000, label: '4 A (20 W)' },
  { ma: 6000, label: '6 A (30 W)' },
  { ma: 10000, label: '10 A (50 W)' },
];

export const AddDeviceWizard: React.FC<AddDeviceWizardProps> = ({
  lang,
  running,
  settings,
  areas,
  defaultRoomId,
  existingBridges,
  onClose,
  onComplete,
  onStopSync,
}) => {
  const desktopMode = isTauriDesktop();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [connection, setConnection] = useState<ConnectionChoice>('serial');
  const [dmxProtocol, setDmxProtocol] = useState<'e131' | 'artnet'>('e131');
  const [deviceType, setDeviceType] = useState<DeviceCategory>('strip');
  const [deviceName, setDeviceName] = useState('');
  const [roomId, setRoomId] = useState<string>(defaultRoomId || areas[0]?.id || '');
  const [address, setAddress] = useState('');
  const [leds, setLeds] = useState<number>(settings.leds || 120);
  const [maxMa, setMaxMa] = useState<number>(settings.maxMa || 4000);
  const [bridgeChannel, setBridgeChannel] = useState<number>(1);
  const [activateNow, setActivateNow] = useState<boolean>(true);

  // Live USB scan & flash state (Step 3 for USB)
  const [usbScanning, setUsbScanning] = useState(false);
  const [usbBusy, setUsbBusy] = useState(false);
  const [usbBoards, setUsbBoards] = useState<TauriUsbBoard[]>([]);
  const [bundledFw, setBundledFw] = useState<string | null>(null);
  const [selectedUsbPort, setSelectedUsbPort] = useState<string>('');
  const [flashing, setFlashing] = useState(false);
  const [flashPct, setFlashPct] = useState(0);
  const [flashStage, setFlashStage] = useState('');
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const [flashErr, setFlashErr] = useState<string | null>(null);

  const effectiveDriver: DriverId =
    connection === 'dmx' ? dmxProtocol : connection;

  const availableTypes = DEVICE_TYPES.filter((dt) =>
    dt.connections.includes(connection)
  );

  const selectedUsbBoard =
    usbBoards.find((b) => b.port === (selectedUsbPort || address.trim())) ||
    usbBoards[0] ||
    null;

  const handleSelectConnection = (conn: ConnectionChoice) => {
    setConnection(conn);
    const matching = DEVICE_TYPES.filter((dt) => dt.connections.includes(conn));
    if (conn === 'bridge') {
      setDeviceType('bridge');
    } else if (!matching.some((m) => m.id === deviceType)) {
      setDeviceType(matching[0]?.id || 'strip');
    }
    // Pre-fill sensible address when switching connection
    if (conn === 'bridge') {
      const existingBridge = existingBridges.find((b) => b.protocol === 'bridge');
      setAddress(existingBridge?.ip || settings.bridgeIp || '');
    } else if (conn === 'serial') {
      setAddress(settings.driver === 'serial' ? settings.ip : '');
    } else {
      setAddress(settings.driver === conn ? settings.ip : '');
    }
  };

  const scanUsb = useCallback(async () => {
    if (!desktopMode || flashing) return;
    setUsbScanning(true);
    setFlashErr(null);
    try {
      const res = await tauriBridge.lampScan();
      setUsbBusy(Boolean(res.busy));
      if (res.busy) return;
      setBundledFw(res.bundled ?? null);
      const boards = res.boards || [];
      setUsbBoards(boards);
      const primary =
        boards.find((b) => b.kind === 'lamp') ||
        boards.find((b) => b.kind === 'new') ||
        boards[0];
      if (primary) {
        setSelectedUsbPort(primary.port);
        setAddress(primary.port);
        if (primary.leds && primary.leds >= 12) {
          setLeds(primary.leds);
        }
        if (primary.max_ma && primary.max_ma >= 1000) {
          setMaxMa(primary.max_ma);
        }
      }
    } catch (err) {
      setFlashErr(err instanceof Error ? err.message : String(err));
    } finally {
      setUsbScanning(false);
    }
  }, [desktopMode, flashing]);

  useEffect(() => {
    if (step === 3 && connection === 'serial' && desktopMode) {
      void scanUsb();
    }
  }, [step, connection, desktopMode, scanUsb]);

  const handlePauseAndScan = () => {
    onStopSync();
    setUsbBusy(false);
    window.setTimeout(() => {
      void scanUsb();
    }, 450);
  };

  const handleFlashUsb = async (portToFlash: string) => {
    if (!desktopMode || !portToFlash || flashing) return;
    setFlashing(true);
    setFlashPct(2);
    setFlashMsg(null);
    setFlashErr(null);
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
              ? `Installation du firmware · ${p} %`
              : `Installing firmware · ${p}%`
          );
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 250);

    try {
      const res = await tauriBridge.lampInstall(portToFlash);
      window.clearInterval(pollId);
      setFlashPct(100);
      setFlashing(false);
      if (res.port) {
        setSelectedUsbPort(res.port);
        setAddress(res.port);
      }
      setFlashMsg(
        res.press_rst
          ? lang === 'fr'
            ? 'Firmware installé ! Appuyez sur le bouton RST de la carte puis cliquez sur Scanner.'
            : 'Firmware installed! Press the RST button on the board, then click Scan.'
          : lang === 'fr'
            ? `Firmware installé (v${res.fw || bundledFw || ''}) et carte prête !`
            : `Firmware installed (v${res.fw || bundledFw || ''}) and ready!`
      );
      void scanUsb();
    } catch (err) {
      window.clearInterval(pollId);
      setFlashing(false);
      setFlashErr(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGoToStep3 = () => {
    const typeMeta = DEVICE_TYPES.find((t) => t.id === deviceType);
    const connMeta = CONNECTION_OPTIONS.find((c) => c.id === connection);
    if (!deviceName.trim()) {
      const baseType = lang === 'fr' ? typeMeta?.titleFr : typeMeta?.titleEn;
      const baseConn =
        connection === 'serial'
          ? 'USB'
          : connection === 'govee'
            ? 'Govee'
            : connection === 'wled'
              ? 'WLED'
              : connection === 'bridge'
                ? 'LumiFlow'
                : dmxProtocol.toUpperCase();
      setDeviceName(
        deviceType === 'bridge'
          ? lang === 'fr'
            ? 'Pont LumiFlow'
            : 'LumiFlow Bridge'
          : `${baseType || connMeta?.titleFr || 'Appareil'} ${baseConn}`
      );
    }
    if (effectiveDriver === 'govee') {
      setLeds((cur) => Math.min(cur || 28, 28));
    } else if (typeMeta && (!leds || leds < 12)) {
      setLeds(typeMeta.defaultLeds);
    }
    setStep(3);
  };

  const canFinish = address.trim().length > 0 && !flashing;

  const handleFinish = () => {
    const cleanAddr = address.trim();
    if (!cleanAddr) return;

    const driverMeta =
      DRIVERS.find((d) => d.id === effectiveDriver) || DRIVERS[0];
    const portMap: Record<DriverId, number> = {
      bridge: 4210,
      wled: 4048,
      govee: 4003,
      e131: 5568,
      artnet: 6454,
      serial: 921600,
    };

    const finalLeds =
      effectiveDriver === 'govee'
        ? Math.max(1, Math.min(28, leds || 28))
        : Math.max(1, Math.min(driverMeta.maxLeds, leds || driverMeta.defaultLeds));

    const newDevice: BridgeDevice = {
      id: `dev-${Date.now()}`,
      name: deviceName.trim() || `${driverMeta.label} (${cleanAddr})`,
      protocol: effectiveDriver,
      deviceType,
      roomId: roomId || areas[0]?.id || undefined,
      ip: cleanAddr,
      port: portMap[effectiveDriver],
      online: true,
      channel: effectiveDriver === 'bridge' ? bridgeChannel : undefined,
      fw:
        effectiveDriver === 'serial' && selectedUsbBoard?.fw
          ? selectedUsbBoard.fw
          : '',
      board:
        effectiveDriver === 'serial'
          ? selectedUsbBoard?.board || 'ESP32-S2 Mini'
          : driverMeta.label,
      leds: finalLeds,
      mqttConnected: Boolean(selectedUsbBoard?.mqtt),
      pairingUntil: null,
      lampCount: 0,
      fps: driverMeta.fps,
    };

    const patch: Partial<LumiFlowSettings> = {
      driver: effectiveDriver,
      ip: cleanAddr,
      leds: finalLeds,
      ...(effectiveDriver === 'serial' ? { maxMa } : {}),
    };

    onComplete(newDevice, patch, activateNow);
  };

  const stepLabels =
    lang === 'fr'
      ? ['Connexion', 'Type d’appareil', 'Appairage']
      : ['Connection', 'Device type', 'Pairing'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4"
    >
      <div className="m3-glass-elevated rounded-[32px] w-full max-w-[740px] max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-white/12">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-slate-900/8 dark:border-white/8 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-[21px] font-semibold text-slate-900 dark:text-white leading-tight">
              {lang === 'fr' ? 'Ajouter un appareil' : 'Add a device'}
            </h2>
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              {stepLabels.map((lbl, idx) => {
                const num = (idx + 1) as 1 | 2 | 3;
                const active = step === num;
                const done = step > num;
                return (
                  <React.Fragment key={lbl}>
                    <div
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium transition-colors ${
                        active
                          ? 'bg-[#356BF5]/16 text-[#255BE6] dark:bg-[#669CFF]/20 dark:text-[#A9CAFF]'
                          : done
                            ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[10.5px] bg-current/15">
                        {done ? <Check className="w-3 h-3" /> : num}
                      </span>
                      <span>{lbl}</span>
                    </div>
                    {idx < stepLabels.length - 1 && (
                      <span className="text-slate-400/60 text-[12px]">›</span>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={flashing}
            aria-label={lang === 'fr' ? 'Fermer' : 'Close'}
            className="p-2 rounded-full text-slate-500 hover:bg-slate-900/8 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto space-y-5 flex-1">
          {/* STEP 1: CONNECTION */}
          {step === 1 && (
            <div className="space-y-4">
              <p className="text-[13.5px] text-slate-600 dark:text-slate-300">
                {lang === 'fr'
                  ? 'Comment votre éclairage se connecte-t-il à votre ordinateur ou réseau ?'
                  : 'How does your lighting connect to your computer or network?'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {CONNECTION_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = connection === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectConnection(opt.id)}
                      className={`p-4 rounded-[22px] text-left transition-all cursor-pointer border flex items-start gap-3.5 ${
                        active
                          ? 'bg-[#356BF5]/14 dark:bg-[#669CFF]/18 border-[#356BF5]/50 dark:border-[#7CAEFF]/50'
                          : 'bg-slate-900/4 dark:bg-white/4 border-transparent hover:bg-slate-900/8 dark:hover:bg-white/8'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-[#356BF5] text-white'
                            : 'bg-slate-900/8 dark:bg-white/8 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-[15px] font-semibold text-slate-900 dark:text-white">
                            {lang === 'fr' ? opt.titleFr : opt.titleEn}
                          </span>
                        </div>
                        <p className="mt-1 text-[12.5px] leading-snug text-slate-500 dark:text-slate-400">
                          {lang === 'fr' ? opt.subFr : opt.subEn}
                        </p>
                        <span className="inline-block mt-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-900/6 dark:bg-white/8 text-slate-600 dark:text-slate-300">
                          {lang === 'fr' ? opt.badgeFr : opt.badgeEn}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2: DEVICE TYPE */}
          {step === 2 && (
            <div className="space-y-4">
              <p className="text-[13.5px] text-slate-600 dark:text-slate-300">
                {lang === 'fr'
                  ? 'Quel type d’appareil souhaitez-vous configurer ?'
                  : 'What kind of device are you setting up?'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {availableTypes.map((dt) => {
                  const Icon = dt.icon;
                  const active = deviceType === dt.id;
                  return (
                    <button
                      key={dt.id}
                      type="button"
                      onClick={() => setDeviceType(dt.id)}
                      className={`p-4 rounded-[22px] text-left transition-all cursor-pointer border flex items-start gap-3.5 ${
                        active
                          ? 'bg-[#356BF5]/14 dark:bg-[#669CFF]/18 border-[#356BF5]/50 dark:border-[#7CAEFF]/50'
                          : 'bg-slate-900/4 dark:bg-white/4 border-transparent hover:bg-slate-900/8 dark:hover:bg-white/8'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-[#356BF5] text-white'
                            : 'bg-slate-900/8 dark:bg-white/8 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-[15px] font-semibold text-slate-900 dark:text-white">
                          {lang === 'fr' ? dt.titleFr : dt.titleEn}
                        </div>
                        <p className="mt-1 text-[12.5px] leading-snug text-slate-500 dark:text-slate-400">
                          {lang === 'fr' ? dt.subFr : dt.subEn}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <label className="block space-y-1.5">
                  <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                    {lang === 'fr' ? 'Nom de l’appareil (optionnel)' : 'Device name (optional)'}
                  </span>
                  <input
                    type="text"
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder={
                      lang === 'fr'
                        ? 'Ex. Ruban Écran Principal, Barre Gauche…'
                        : 'e.g. Main Monitor Strip, Left Bar…'
                    }
                    className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 text-[14px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                    {lang === 'fr' ? 'Pièce' : 'Room'}
                  </span>
                  <select
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] text-[14px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF] cursor-pointer"
                  >
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* STEP 3: DEVICE-SPECIFIC PAIRING & SETUP */}
          {step === 3 && (
            <div className="space-y-5">
              {/* USB FLOW */}
              {connection === 'serial' && (
                <>
                  <div className="rounded-[22px] bg-slate-900/4 dark:bg-white/4 p-4 space-y-3 border border-slate-900/6 dark:border-white/8">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Usb className="w-4 h-4 text-[#356BF5] dark:text-[#7AA9FF]" />
                        <span className="text-[14px] font-semibold text-slate-900 dark:text-white">
                          {lang === 'fr'
                            ? 'Détection du port USB & firmware'
                            : 'USB port detection & firmware'}
                        </span>
                      </div>
                      {desktopMode && (
                        <button
                          type="button"
                          onClick={() => void scanUsb()}
                          disabled={usbScanning || flashing}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-slate-900/6 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/16 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${usbScanning ? 'animate-spin' : ''}`}
                          />
                          <span>{lang === 'fr' ? 'Scanner USB' : 'Scan USB'}</span>
                        </button>
                      )}
                    </div>

                    {!desktopMode && (
                      <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                        {lang === 'fr'
                          ? 'La détection USB automatique et l’installation du firmware fonctionnent dans l’application Windows ou Linux.'
                          : 'Automatic USB detection and firmware flashing are available in the Windows or Linux desktop app.'}
                      </p>
                    )}

                    {desktopMode && usbBusy && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-amber-500/12 px-3.5 py-3 text-[13px] text-amber-700 dark:text-amber-300">
                        <span>
                          {lang === 'fr'
                            ? 'La synchronisation utilise actuellement le port USB.'
                            : 'Sync is currently using the USB port.'}
                        </span>
                        <button
                          type="button"
                          onClick={handlePauseAndScan}
                          className="px-3 py-1.5 rounded-full text-[12px] font-medium bg-amber-500/20 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap"
                        >
                          {lang === 'fr'
                            ? 'Mettre en veille et scanner'
                            : 'Pause & scan'}
                        </button>
                      </div>
                    )}

                    {desktopMode && !usbBusy && usbBoards.length > 0 && (
                      <div className="space-y-2">
                        {usbBoards.map((board) => {
                          const isChosen = (selectedUsbPort || address.trim()) === board.port;
                          const canInstall =
                            bundledFw !== null &&
                            (board.kind === 'new' ||
                              board.kind === 'other' ||
                              Boolean(board.update));
                          return (
                            <div
                              key={board.port}
                              className={`p-3.5 rounded-[16px] border transition-colors flex flex-wrap items-center justify-between gap-3 ${
                                isChosen
                                  ? 'bg-[#356BF5]/10 border-[#356BF5]/45'
                                  : 'bg-slate-900/4 dark:bg-white/4 border-transparent'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedUsbPort(board.port);
                                  setAddress(board.port);
                                  if (board.leds && board.leds >= 12) setLeds(board.leds);
                                  if (board.max_ma && board.max_ma >= 1000) setMaxMa(board.max_ma);
                                }}
                                className="text-left min-w-0 flex-1 cursor-pointer"
                              >
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-[13.5px] font-semibold text-slate-900 dark:text-white">
                                    {board.port}
                                  </span>
                                  {board.kind === 'lamp' && (
                                    <span className="text-[11.5px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-medium">
                                      LumiFlow v{board.fw}
                                      {board.update && bundledFw
                                        ? ` → v${bundledFw}`
                                        : lang === 'fr'
                                          ? ' · À jour'
                                          : ' · Up to date'}
                                    </span>
                                  )}
                                  {board.kind === 'new' && (
                                    <span className="text-[11.5px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium">
                                      {lang === 'fr'
                                        ? 'Mode installation prêt'
                                        : 'Install mode ready'}
                                    </span>
                                  )}
                                  {board.kind === 'other' && (
                                    <span className="text-[11.5px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 font-medium">
                                      {lang === 'fr' ? 'Autre firmware' : 'Other firmware'}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
                                  {board.kind === 'lamp'
                                    ? `${board.board || 'ESP32-S2'} · ${board.leds || '?'} LED`
                                    : board.kind === 'new'
                                      ? lang === 'fr'
                                        ? 'Cliquez sur Installer le firmware pour mettre la carte en service.'
                                        : 'Click Install firmware to provision this board.'
                                      : lang === 'fr'
                                        ? 'Maintenez 0, appuyez sur RST puis relâchez 0 avant d’installer.'
                                        : 'Hold 0, press RST, then release 0 before installing.'}
                                </div>
                              </button>

                              {canInstall && (
                                <button
                                  type="button"
                                  disabled={flashing}
                                  onClick={() => void handleFlashUsb(board.port)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>
                                    {board.kind === 'lamp'
                                      ? lang === 'fr'
                                        ? `Mettre à jour v${bundledFw}`
                                        : `Update v${bundledFw}`
                                      : lang === 'fr'
                                        ? 'Installer le firmware'
                                        : 'Install firmware'}
                                  </span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {desktopMode && !usbBusy && !usbScanning && usbBoards.length === 0 && (
                      <div className="text-[12.5px] text-slate-500 dark:text-slate-400 space-y-1">
                        <p>
                          {lang === 'fr'
                            ? 'Aucune carte ESP32 LumiFlow détectée pour le moment.'
                            : 'No LumiFlow ESP32 board detected yet.'}
                        </p>
                        <p className="text-[12px] opacity-85">
                          {lang === 'fr'
                            ? 'Astuce : utilisez un câble USB de données. Pour une carte neuve, maintenez le bouton 0, appuyez sur RST, relâchez 0, puis cliquez sur Scanner USB.'
                            : 'Tip: use a data USB cable. For a new board, hold button 0, press RST, release 0, then click Scan USB.'}
                        </p>
                      </div>
                    )}

                    {flashing && (
                      <div className="space-y-1.5 pt-1">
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

                    {flashMsg && (
                      <div className="flex items-center gap-2 text-[12.5px] text-emerald-600 dark:text-emerald-400">
                        <Check className="w-4 h-4 shrink-0" />
                        <span>{flashMsg}</span>
                      </div>
                    )}

                    {flashErr && (
                      <div className="flex items-center gap-2 text-[12.5px] text-rose-500">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{flashErr}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Port série (COM / tty)' : 'Serial port (COM / tty)'}
                      </span>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="COM3"
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>

                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Nombre de LED' : 'LED count'}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={leds}
                        onChange={(e) =>
                          setLeds(Math.max(1, Math.min(1000, parseInt(e.target.value, 10) || 60)))
                        }
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>

                    <label className="space-y-1.5">
                      <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        <Zap className="w-3.5 h-3.5 text-[#356BF5]" />
                        {lang === 'fr' ? 'Alimentation 5 V' : '5 V PSU'}
                      </span>
                      <select
                        value={maxMa}
                        onChange={(e) => setMaxMa(parseInt(e.target.value, 10))}
                        className="w-full px-3 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] font-mono text-[13px] text-slate-900 dark:text-white outline-none cursor-pointer"
                      >
                        {PSU_OPTIONS.map((opt) => (
                          <option key={opt.ma} value={opt.ma}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </>
              )}

              {/* GOVEE FLOW */}
              {connection === 'govee' && (
                <>
                  <div className="rounded-[20px] bg-[#356BF5]/8 dark:bg-[#669CFF]/10 p-4 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200 space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {lang === 'fr' ? 'Étapes dans l’application Govee Home :' : 'Steps in the Govee Home app:'}
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[12.5px] text-slate-600 dark:text-slate-300">
                      <li>
                        {lang === 'fr'
                          ? 'Ouvrez votre appareil Govee → icône Engrenage (Paramètres).'
                          : 'Open your Govee light → Settings gear icon.'}
                      </li>
                      <li>
                        {lang === 'fr'
                          ? 'Activez « Contrôle LAN » (LAN Control) sur le même Wi-Fi que ce PC.'
                          : 'Enable "LAN Control" on the same Wi-Fi network as this PC.'}
                      </li>
                      <li>
                        {lang === 'fr'
                          ? 'Relevez son adresse IP locale et indiquez-la ci-dessous (protocole UDP 4003, 28 zones max).'
                          : 'Note its local IP address and enter it below (UDP 4003, up to 28 zones).'}
                      </li>
                    </ol>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Adresse IP Govee' : 'Govee IP address'}
                      </span>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="192.168.1.74"
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Zones (max 28)' : 'Zones (max 28)'}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={28}
                        value={Math.min(28, leds)}
                        onChange={(e) =>
                          setLeds(Math.max(1, Math.min(28, parseInt(e.target.value, 10) || 28)))
                        }
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                  </div>
                </>
              )}

              {/* WLED FLOW */}
              {connection === 'wled' && (
                <>
                  <div className="rounded-[20px] bg-[#356BF5]/8 dark:bg-[#669CFF]/10 p-4 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {lang === 'fr'
                      ? 'WLED utilise le protocole DDP (UDP 4048) activé par défaut. Assurez-vous que votre contrôleur WLED est connecté au même réseau Wi-Fi et saisissez son adresse IP.'
                      : 'WLED uses DDP (UDP 4048), enabled by default. Make sure your WLED controller is on the same Wi-Fi network and enter its IP address.'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Adresse IP WLED' : 'WLED IP address'}
                      </span>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="192.168.1.58"
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Nombre de LED' : 'LED count'}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={480}
                        value={Math.min(480, leds)}
                        onChange={(e) =>
                          setLeds(Math.max(1, Math.min(480, parseInt(e.target.value, 10) || 120)))
                        }
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                  </div>
                </>
              )}

              {/* BRIDGE / RADIO FLOW */}
              {connection === 'bridge' && (
                <>
                  <div className="rounded-[20px] bg-[#356BF5]/8 dark:bg-[#669CFF]/10 p-4 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300 space-y-1">
                    {deviceType === 'bridge' ? (
                      <p>
                        {lang === 'fr'
                          ? 'Branchez votre pont LumiFlow (WT32-ETH01 / ESP32-POE) en Ethernet sur votre box, puis saisissez son adresse IP locale (UDP 4210).'
                          : 'Plug your LumiFlow bridge (WT32-ETH01 / ESP32-POE) via Ethernet, then enter its local IP address (UDP 4210).'}
                      </p>
                    ) : (
                      <p>
                        {lang === 'fr'
                          ? 'Indiquez l’adresse IP de votre pont LumiFlow. Pour appairer la lampe radio, lancez l’appairage sur le pont puis maintenez le bouton BOOT de la lampe pendant 3 secondes (elle respire en bleu puis clignote en vert).'
                          : 'Enter your LumiFlow bridge IP. To pair the wireless lamp, start pairing on the bridge and hold the lamp BOOT button for 3 seconds (breathes blue, flashes green when paired).'}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1.5 sm:col-span-2">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Adresse IP du pont' : 'Bridge IP address'}
                      </span>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="192.168.1.42"
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Canal radio' : 'Radio channel'}
                      </span>
                      <select
                        value={bridgeChannel}
                        onChange={(e) => setBridgeChannel(parseInt(e.target.value, 10))}
                        className="w-full px-3 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-[#1E2334] font-mono text-[13.5px] text-slate-900 dark:text-white outline-none cursor-pointer"
                      >
                        {[1, 6, 11, 13].map((ch) => (
                          <option key={ch} value={ch}>
                            CH {ch}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </>
              )}

              {/* DMX (E1.31 / Art-Net) FLOW */}
              {connection === 'dmx' && (
                <>
                  <div className="flex items-center gap-2">
                    {(
                      [
                        { id: 'e131' as const, label: 'E1.31 (sACN · UDP 5568)' },
                        { id: 'artnet' as const, label: 'Art-Net (DMX · UDP 6454)' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setDmxProtocol(p.id)}
                        className={`flex-1 py-2.5 px-3 rounded-[14px] text-[13px] font-medium border cursor-pointer transition-colors ${
                          dmxProtocol === p.id
                            ? 'bg-[#356BF5]/14 border-[#356BF5]/45 text-slate-900 dark:text-white'
                            : 'bg-slate-900/4 dark:bg-white/4 border-transparent text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Adresse IP contrôleur' : 'Controller IP address'}
                      </span>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="192.168.1.90"
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'fr' ? 'Nombre de LED' : 'LED count'}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={680}
                        value={Math.min(680, leds)}
                        onChange={(e) =>
                          setLeds(Math.max(1, Math.min(680, parseInt(e.target.value, 10) || 170)))
                        }
                        className="w-full px-3.5 py-2.5 rounded-[14px] bg-slate-900/5 dark:bg-white/6 font-mono text-[14px] tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
                      />
                    </label>
                  </div>
                </>
              )}

              {/* Name + Activate toggle */}
              <div className="pt-3 border-t border-slate-900/8 dark:border-white/8 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={activateNow}
                    onChange={(e) => setActivateNow(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#356BF5]"
                  />
                  <span>
                    {lang === 'fr'
                      ? 'Définir comme éclairage actif dès l’ajout'
                      : 'Set as active lighting right away'}
                  </span>
                </label>

                {running && connection === 'serial' && activateNow && (
                  <span className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    {lang === 'fr'
                      ? 'Appliqué à la prochaine relance'
                      : 'Applied on next restart'}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-900/8 dark:border-white/8 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              disabled={flashing}
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-[13.5px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{lang === 'fr' ? 'Retour' : 'Back'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-full text-[13.5px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 cursor-pointer"
            >
              {lang === 'fr' ? 'Annuler' : 'Cancel'}
            </button>
          )}

          {step === 1 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer"
            >
              <span>{lang === 'fr' ? 'Continuer' : 'Next'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {step === 2 && (
            <button
              type="button"
              onClick={handleGoToStep3}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer"
            >
              <span>{lang === 'fr' ? 'Appairer' : 'Set up'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {step === 3 && (
            <button
              type="button"
              disabled={!canFinish}
              onClick={handleFinish}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{lang === 'fr' ? 'Enregistrer l’appareil' : 'Save device'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
