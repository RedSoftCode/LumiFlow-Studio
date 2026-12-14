import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Cpu,
  Home,
  Lamp,
  Lightbulb,
  Plus,
  Radio,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  BridgeDevice,
  DeviceCategory,
  EntertainmentArea,
  LampFormFactor,
  Lang,
  LumiLamp,
  Rgb,
} from '../types/lumiflow';
import { DRIVERS } from '../data/defaults';
import { computeAutoRingArc, computeDistanceHint } from '../engine/zones';
import { buildBridgeEntertainmentPayload, rgbCss } from '../engine/colorMath';
import { TRANSLATIONS } from '../i18n/translations';
import { M3Slider } from './M3Slider';

interface LumiSpaceEditorProps {
  lang: Lang;
  running: boolean;
  areas: EntertainmentArea[];
  activeAreaId: string;
  onSelectArea: (id: string) => void;
  onCreateArea: (name: string) => void;
  onDeleteArea: (id: string) => void;
  lamps: LumiLamp[];
  bridges: BridgeDevice[];
  lampColors: Record<string, Rgb[]>;
  ringColors: Rgb[];
  onUpdateLamp: (uid: string, patch: Partial<LumiLamp>) => void;
  onAddLampToArea: (lamp: LumiLamp, areaId: string) => void;
  onRemoveLampFromArea: (uid: string, areaId: string) => void;
  onIdentifyLamp: (uid: string) => void;
  onOpenBridges: () => void;
}

const FORM_FACTOR_LABELS: Record<LampFormFactor, { fr: string; en: string }> = {
  'gradient-bar': { fr: 'Barre LED', en: 'LED Bar' },
  strip: { fr: 'Ruban LED', en: 'LED Strip' },
  bulb: { fr: 'Ampoule', en: 'Bulb' },
  'floor-lamp': { fr: 'Lampadaire', en: 'Floor Lamp' },
  ceiling: { fr: 'Plafonnier', en: 'Ceiling Light' },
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

function formFactorFromDevice(dev: BridgeDevice): LampFormFactor {
  if (
    dev.deviceType &&
    dev.deviceType !== 'bridge'
  ) {
    return dev.deviceType;
  }
  return 'strip';
}

function defaultSegmentsForForm(ff: LampFormFactor): number {
  if (ff === 'strip') return 4;
  if (ff === 'gradient-bar') return 3;
  if (ff === 'floor-lamp') return 2;
  return 1;
}

export const LumiSpaceEditor: React.FC<LumiSpaceEditorProps> = ({
  lang,
  running,
  areas,
  activeAreaId,
  onSelectArea,
  onCreateArea,
  onDeleteArea,
  lamps,
  bridges,
  lampColors,
  ringColors,
  onUpdateLamp,
  onAddLampToArea,
  onRemoveLampFromArea,
  onIdentifyLamp,
  onOpenBridges,
}) => {
  const t = (k: string) => TRANSLATIONS[lang][k] || k;
  const stageRef = useRef<HTMLDivElement | null>(null);

  const activeArea = areas.find((a) => a.id === activeAreaId) || areas[0];
  const areaLamps = useMemo(
    () => lamps.filter((l) => activeArea?.lampIds.includes(l.uid)),
    [lamps, activeArea]
  );

  const [selectedUid, setSelectedUid] = useState<string>(areaLamps[0]?.uid || '');
  const [draggingUid, setDraggingUid] = useState<string | null>(null);
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [showAddLamp, setShowAddLamp] = useState(false);
  const [showNewArea, setShowNewArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState('');

  const placedDeviceIds = useMemo(
    () => new Set(areaLamps.map((l) => l.bridgeId).filter(Boolean)),
    [areaLamps]
  );

  const sortedRegisteredDevices = useMemo(() => {
    return [...bridges].sort((a, b) => {
      const aInRoom = a.roomId === activeAreaId ? 0 : 1;
      const bInRoom = b.roomId === activeAreaId ? 0 : 1;
      if (aInRoom !== bInRoom) return aInRoom - bInRoom;
      return a.name.localeCompare(b.name);
    });
  }, [bridges, activeAreaId]);

  const selectedLamp =
    areaLamps.find((l) => l.uid === selectedUid) || areaLamps[0] || null;

  const mqttJson = useMemo(() => {
    const payload = buildBridgeEntertainmentPayload(activeAreaId, areas, lamps);
    return JSON.stringify(payload, null, 2);
  }, [activeAreaId, areas, lamps]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingUid || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(10, Math.min(88, ((e.clientY - rect.top) / rect.height) * 100));
    const lamp = lamps.find((l) => l.uid === draggingUid);
    if (!lamp) return;

    const patch: Partial<LumiLamp> = {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    };
    if (lamp.autoMap) {
      patch.ringSegments = computeAutoRingArc(x, y, lamp.segments);
    }
    onUpdateLamp(draggingUid, patch);
  };

  const handleAddRegisteredDevice = (device: BridgeDevice) => {
    if (placedDeviceIds.has(device.id)) return;
    const ff = formFactorFromDevice(device);
    const segs = defaultSegmentsForForm(ff);
    const nextId = Math.max(0, ...lamps.map((l) => l.id)) + 1;
    const x = 25 + ((nextId * 17) % 50);
    const y = 66 + ((nextId * 7) % 16);
    const uid = `lamp-${Date.now()}`;
    const created: LumiLamp = {
      id: nextId,
      uid,
      name: device.name,
      bridgeId: device.id,
      protocol: device.protocol,
      formFactor: ff,
      mac: '',
      leds: device.leds || (segs === 1 ? 12 : segs * 15),
      segments: segs,
      online: device.online,
      rssi: 0,
      x,
      y,
      autoMap: true,
      ringSegments: computeAutoRingArc(x, y, segs),
      intensity: 0.85,
      smooth: 0.3,
      enabled: true,
      haOverride: false,
      haColor: [255, 198, 130],
    };
    onAddLampToArea(created, activeAreaId);
    setSelectedUid(uid);
    setShowAddLamp(false);
  };

  const handleCreateAreaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    onCreateArea(newAreaName.trim());
    setNewAreaName('');
    setShowNewArea(false);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(mqttJson);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const topColor = ringColors[Math.floor(ringColors.length * 0.35)] || [90, 140, 255];
  const leftColor = ringColors[Math.floor(ringColors.length * 0.1)] || [120, 110, 255];
  const rightColor = ringColors[Math.floor(ringColors.length * 0.62)] || [170, 110, 255];
  const bottomColor = ringColors[Math.floor(ringColors.length * 0.86)] || [80, 140, 255];

  return (
    <div className="flex-1 flex flex-col gap-5 lg:gap-6 pb-20 lg:pb-2 w-full">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[26px] sm:text-[30px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
            {t('lumispace_title')}
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">
            {t('lumispace_sub')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddLamp((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'fr' ? 'Ajouter un appareil' : 'Add a device'}</span>
          </button>
          {lamps.length > 0 && (
            <button
              type="button"
              onClick={() => setShowJsonModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium m3-glass text-slate-800 dark:text-slate-100 hover:bg-white/90 dark:hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Code2 className="w-4 h-4 text-[#356BF5] dark:text-[#7AA9FF]" />
              <span>{t('export_mqtt')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Spaces switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 p-1 rounded-full m3-glass-subtle">
          {areas.map((area) => {
            const active = area.id === activeAreaId;
            return (
              <div key={area.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    onSelectArea(area.id);
                    const first = lamps.find((l) => area.lampIds.includes(l.uid));
                    setSelectedUid(first?.uid || '');
                  }}
                  className={`px-4 py-2 rounded-full text-[13px] font-medium transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-[#2A314A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {area.name}
                </button>
                {active && areas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteArea(area.id)}
                    title={lang === 'fr' ? 'Supprimer cet espace' : 'Delete space'}
                    className="ml-0.5 mr-1 p-1 rounded-full text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showNewArea ? (
          <form onSubmit={handleCreateAreaSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={newAreaName}
              onChange={(e) => setNewAreaName(e.target.value)}
              placeholder={lang === 'fr' ? 'Nom de la pièce…' : 'Room name…'}
              className="px-3.5 py-2 rounded-full text-[13px] m3-glass text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#4C8DFF]"
              autoFocus
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white cursor-pointer"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => setShowNewArea(false)}
              className="p-2 rounded-full text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowNewArea(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('new_area')}</span>
          </button>
        )}
      </div>

      {/* Registered Device Picker (only allows selecting already registered devices) */}
      {showAddLamp && (
        <section className="m3-glass-elevated rounded-[28px] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[16px] font-semibold text-slate-900 dark:text-white">
                {lang === 'fr'
                  ? `Choisir un appareil enregistré pour « ${activeArea?.name || ''} »`
                  : `Select a registered device for "${activeArea?.name || ''}"`}
              </h2>
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                {lang === 'fr'
                  ? 'Seuls les appareils déjà configurés dans Matériel peuvent être placés dans un espace.'
                  : 'Only devices already configured in Hardware can be placed in a space.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddLamp(false)}
              aria-label={lang === 'fr' ? 'Fermer' : 'Close'}
              className="p-2 rounded-full text-slate-500 hover:bg-slate-900/6 dark:hover:bg-white/8 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {sortedRegisteredDevices.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-slate-900/4 dark:bg-white/4 px-4 py-3.5">
              <p className="text-[13px] text-slate-600 dark:text-slate-300">
                {lang === 'fr'
                  ? 'Aucun appareil enregistré pour le moment. Ajoutez d’abord vos appareils dans Matériel.'
                  : 'No registered devices yet. Add your devices in Hardware first.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowAddLamp(false);
                  onOpenBridges();
                }}
                className="px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap"
              >
                {lang === 'fr' ? 'Ouvrir Matériel' : 'Open Hardware'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {sortedRegisteredDevices.map((dev) => {
                const alreadyPlaced = placedDeviceIds.has(dev.id);
                const cat: DeviceCategory =
                  dev.deviceType || (dev.protocol === 'bridge' ? 'bridge' : 'strip');
                const Icon = CATEGORY_ICONS[cat] || Lightbulb;
                const driverMeta = DRIVERS.find((d) => d.id === dev.protocol);
                const roomName = areas.find((a) => a.id === dev.roomId)?.name;

                return (
                  <button
                    key={dev.id}
                    type="button"
                    disabled={alreadyPlaced}
                    onClick={() => handleAddRegisteredDevice(dev)}
                    className={`p-3.5 rounded-[18px] text-left border transition-all flex items-center justify-between gap-3 ${
                      alreadyPlaced
                        ? 'bg-slate-900/3 dark:bg-white/3 border-transparent opacity-60 cursor-default'
                        : 'bg-slate-900/4 dark:bg-white/4 border-transparent hover:border-[#356BF5]/45 hover:bg-[#356BF5]/10 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-[12px] bg-[#356BF5]/14 text-[#356BF5] dark:text-[#86B4FF] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">
                          {dev.name}
                        </div>
                        <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
                          <span>{driverMeta?.label || dev.protocol}</span>
                          <span>·</span>
                          <span className="font-mono">{dev.ip}</span>
                          {roomName && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Home className="w-3 h-3" />
                                {roomName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {alreadyPlaced ? (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                        {lang === 'fr' ? 'Placé' : 'Placed'}
                      </span>
                    ) : (
                      <Plus className="w-4 h-4 text-[#356BF5] dark:text-[#86B4FF] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Room Canvas + Inspector */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_410px] gap-5 lg:gap-6 items-stretch">
        <section
          ref={stageRef}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingUid(null)}
          onPointerLeave={() => setDraggingUid(null)}
          className="m3-glass rounded-[28px] relative overflow-hidden min-h-[420px] lg:min-h-[500px] h-full select-none touch-none"
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <ellipse
              cx="50"
              cy="38"
              rx="25"
              ry="23"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.06"
              strokeWidth="0.25"
              strokeDasharray="1 1.4"
              className="text-slate-900 dark:text-white"
            />
            <ellipse
              cx="50"
              cy="38"
              rx="42"
              ry="40"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.05"
              strokeWidth="0.25"
              strokeDasharray="1 1.8"
              className="text-slate-900 dark:text-white"
            />

            {selectedLamp && (
              <line
                x1="50"
                y1="38"
                x2={selectedLamp.x}
                y2={selectedLamp.y}
                stroke={rgbCss(
                  (lampColors[selectedLamp.uid]?.[0] || [90, 145, 255]) as Rgb,
                  0.6
                )}
                strokeWidth="0.45"
                strokeDasharray="1.2 1"
              />
            )}
          </svg>

          {areaLamps.length > 0 && (
            <div className="absolute top-4 left-5 text-[12px] text-slate-500 dark:text-slate-400 pointer-events-none">
              {lang === 'fr'
                ? 'Déplacez une lumière pour ajuster la zone d’écran qu’elle suit'
                : 'Drag a light to change which side of the screen it follows'}
            </div>
          )}

          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none z-10"
            style={{ left: '50%', top: '38%', width: '28%', minWidth: '165px' }}
          >
            <div
              className="w-full aspect-[16/9] rounded-[16px] bg-[#0C101B] border border-white/18 flex flex-col items-center justify-center relative"
              style={{
                boxShadow: running
                  ? `-12px 0 32px ${rgbCss(leftColor, 0.42)}, 12px 0 32px ${rgbCss(
                      rightColor,
                      0.42
                    )}, 0 -10px 30px ${rgbCss(topColor, 0.38)}, 0 10px 30px ${rgbCss(
                      bottomColor,
                      0.32
                    )}`
                  : '0 12px 28px rgba(0,0,0,0.3)',
              }}
            >
              <span className="font-display text-[13px] font-medium text-white/85">
                {lang === 'fr' ? 'Votre écran' : 'Your screen'}
              </span>
            </div>
          </div>

          {areaLamps.map((lamp) => {
            const segs = lampColors[lamp.uid] || [[68, 108, 220]];
            const primary = segs[Math.floor(segs.length / 2)] || [68, 108, 220];
            const isSelected = selectedLamp?.uid === lamp.uid;
            const isLit = running && lamp.enabled && lamp.online;

            const gradientBg =
              segs.length > 1
                ? `linear-gradient(90deg, ${segs.map((c) => rgbCss(c)).join(', ')})`
                : rgbCss(primary);

            return (
              <div
                key={lamp.uid}
                role="button"
                tabIndex={0}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedUid(lamp.uid);
                  setDraggingUid(lamp.uid);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedUid(lamp.uid);
                }}
                style={{
                  left: `${lamp.x}%`,
                  top: `${lamp.y}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20 cursor-grab active:cursor-grabbing group focus:outline-none"
              >
                <div
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full blur-[26px] pointer-events-none transition-opacity duration-300"
                  style={{
                    background: rgbCss(primary),
                    opacity: isLit ? 0.48 * lamp.intensity : 0.05,
                  }}
                />

                <div
                  className={`relative flex flex-col items-center gap-1.5 transition-transform duration-150 ${
                    draggingUid === lamp.uid ? 'scale-110' : 'hover:scale-105'
                  }`}
                >
                  {lamp.formFactor === 'gradient-bar' || lamp.formFactor === 'strip' ? (
                    <div
                      className={`h-4 rounded-full border-2 transition-shadow ${
                        lamp.formFactor === 'strip' ? 'w-20' : 'w-14'
                      } ${
                        isSelected
                          ? 'border-white shadow-[0_0_0_4px_rgba(76,141,255,0.45)]'
                          : 'border-white/50'
                      }`}
                      style={{
                        background: isLit ? gradientBg : 'rgba(100,116,139,0.4)',
                      }}
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-shadow ${
                        isSelected
                          ? 'border-white shadow-[0_0_0_4px_rgba(76,141,255,0.45)]'
                          : 'border-white/50'
                      }`}
                      style={{
                        background: isLit ? gradientBg : 'rgba(100,116,139,0.35)',
                      }}
                    >
                      <Lightbulb className="w-4 h-4 text-white drop-shadow" />
                    </div>
                  )}

                  <div className="px-2.5 py-0.5 rounded-full bg-slate-950/75 text-white text-[11.5px] font-medium whitespace-nowrap backdrop-blur-md">
                    {lamp.name}
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        <aside className="m3-glass rounded-[28px] p-6 flex flex-col gap-5">
          {selectedLamp ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <input
                    type="text"
                    value={selectedLamp.name}
                    onChange={(e) =>
                      onUpdateLamp(selectedLamp.uid, { name: e.target.value })
                    }
                    className="w-full font-display text-[19px] font-semibold bg-transparent text-slate-900 dark:text-white outline-none focus:underline"
                  />
                  <div className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">
                    {FORM_FACTOR_LABELS[selectedLamp.formFactor][lang]} ·{' '}
                    {DRIVERS.find((d) => d.id === selectedLamp.protocol)?.label ||
                      selectedLamp.protocol}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedLamp.enabled}
                  onClick={() =>
                    onUpdateLamp(selectedLamp.uid, { enabled: !selectedLamp.enabled })
                  }
                  className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                    selectedLamp.enabled
                      ? 'bg-[#356BF5]'
                      : 'bg-slate-400/35 dark:bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      selectedLamp.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-[12.5px] text-slate-500 dark:text-slate-400">
                  {computeDistanceHint(selectedLamp.x, selectedLamp.y)[
                    lang === 'fr' ? 'zoneLabelFr' : 'zoneLabelEn'
                  ]}
                </div>
                <div className="flex gap-1 h-3 rounded-full overflow-hidden">
                  {(lampColors[selectedLamp.uid] || [[60, 100, 200]]).map((c, idx) => (
                    <div
                      key={idx}
                      className="flex-1 h-full transition-colors duration-100"
                      style={{ background: rgbCss(c) }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-4 pt-3 border-t border-slate-900/8 dark:border-white/8">
                <M3Slider
                  label={t('intensity')}
                  value={selectedLamp.intensity}
                  min={0.1}
                  max={1}
                  step={0.05}
                  displayValue={`${Math.round(selectedLamp.intensity * 100)} %`}
                  onChange={(v) => onUpdateLamp(selectedLamp.uid, { intensity: v })}
                />
                <M3Slider
                  label={t('lamp_smooth')}
                  value={selectedLamp.smooth}
                  min={0}
                  max={0.95}
                  step={0.05}
                  displayValue={`${Math.round(selectedLamp.smooth * 100)} %`}
                  accentFrom="#667BFF"
                  accentTo="#47C2A8"
                  onChange={(v) => onUpdateLamp(selectedLamp.uid, { smooth: v })}
                />
                <M3Slider
                  label={t('segments')}
                  value={selectedLamp.segments}
                  min={1}
                  max={8}
                  step={1}
                  displayValue={`${selectedLamp.segments}`}
                  onChange={(v) => {
                    const segs = Math.round(v);
                    onUpdateLamp(selectedLamp.uid, {
                      segments: segs,
                      ringSegments: computeAutoRingArc(selectedLamp.x, selectedLamp.y, segs),
                    });
                  }}
                />
              </div>

              <div className="mt-auto pt-3 border-t border-slate-900/8 dark:border-white/8 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onIdentifyLamp(selectedLamp.uid)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[16px] text-[13px] font-medium bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 text-[#4C8DFF]" />
                  <span>{t('identify_lamp')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRemoveLampFromArea(selectedLamp.uid, activeAreaId);
                    const next = areaLamps.find((l) => l.uid !== selectedLamp.uid);
                    setSelectedUid(next?.uid || '');
                  }}
                  title={t('remove_lamp')}
                  className="p-2.5 rounded-[16px] text-rose-500 hover:bg-rose-500/12 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#356BF5]/12 dark:bg-[#669CFF]/15 flex items-center justify-center">
                <Lightbulb className="w-6 h-6 text-[#356BF5] dark:text-[#7AA9FF]" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-[16px] font-semibold text-slate-900 dark:text-white">
                  {lang === 'fr' ? 'Aucune lumière placée' : 'No lights placed yet'}
                </h2>
                <p className="text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {lang === 'fr'
                    ? 'Si vous utilisez uniquement un ruban derrière l’écran, vous n’avez rien à ajouter ici. Ajoutez une lumière si vous avez des lampes d’appoint autour de l’écran.'
                    : 'If you only use a strip behind your monitor, nothing is needed here. Add a light if you also sync extra room lamps.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  sortedRegisteredDevices.length > 0
                    ? setShowAddLamp(true)
                    : onOpenBridges()
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {sortedRegisteredDevices.length > 0
                    ? lang === 'fr'
                      ? 'Ajouter un appareil'
                      : 'Add a device'
                    : lang === 'fr'
                      ? 'Configurer dans Matériel'
                      : 'Set up in Hardware'}
                </span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {showJsonModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-md"
          onClick={() => setShowJsonModal(false)}
        >
          <div
            className="m3-glass-elevated rounded-[28px] max-w-2xl w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-[20px] font-semibold text-slate-900 dark:text-white">
                  {lang === 'fr' ? 'Configuration JSON' : 'JSON Configuration'}
                </h2>
                <p className="text-[12.5px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                  lumiflow/bridge/&lt;bridge_id&gt;/entertainment
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowJsonModal(false)}
                className="p-2 rounded-full text-slate-500 hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <pre className="p-4 rounded-[18px] bg-[#090C14] text-[#D7E3FF] font-mono text-[12px] leading-relaxed overflow-auto max-h-[380px] border border-white/10">
              {mqttJson}
            </pre>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[13.5px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer"
              >
                {copiedJson ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{t('copied')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>{t('copy_json')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
