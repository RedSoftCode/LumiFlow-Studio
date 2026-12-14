import { useEffect, useState, useCallback, useRef } from 'react';
import {
  LumiLamp,
  BridgeDevice,
  EntertainmentArea,
  Lang,
  LumiFlowSettings,
  NavTab,
  PresetId,
  Rgb,
  SceneSourceId,
  SyncMode,
} from './types/lumiflow';
import {
  DEFAULT_AREAS,
  DEFAULT_BRIDGES,
  DEFAULT_LAMPS,
  DEFAULT_SETTINGS,
  DRIVERS,
} from './data/defaults';
import { hexToRgb, PRESET_VALUES } from './engine/colorMath';
import { useLumiFlowEngine } from './engine/useLumiFlowEngine';
import {
  isTauriDesktop,
  mapRawSettingsToStudio,
  mapStudioSettingsToRaw,
  tauriBridge,
} from './bridge/tauri';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { NavigationRail } from './components/NavigationRail';
import { SyncStudio } from './components/SyncStudio';
import { LumiSpaceEditor } from './components/LumiSpaceEditor';
import { BridgesHub } from './components/BridgesHub';
import { SettingsView } from './components/SettingsView';
import { DebugConsole } from './components/DebugConsole';

const STORAGE_KEY = 'lumiflow_studio_v2_state';

const LEGACY_DEMO_BRIDGE_IDS = new Set([
  'br-espnow-01',
  'br-wled-02',
  'br-govee-03',
  'br-usb-04',
]);

const LEGACY_DEMO_LAMP_IDS = new Set([
  'lamp-bar-left',
  'lamp-bar-right',
  'lamp-desk-strip',
  'lamp-floor-left',
  'lamp-bulb-right',
  'lamp-ceiling',
]);

const LEGACY_DEMO_AREA_IDS = new Set([
  'bureau',
  'salon-cinema',
  'gaming-pro',
]);

interface PersistedState {
  schemaVersion?: number;
  lang: Lang;
  dark: boolean;
  glassBlur: number;
  debugMode?: boolean;
  settings: LumiFlowSettings;
  bridges: BridgeDevice[];
  lamps: LumiLamp[];
  areas: EntertainmentArea[];
  activeAreaId: string;
}

function loadState(): Partial<PersistedState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedState>;

    // Strip legacy fictional demo hardware from versions <= 2.0.5
    const cleanedBridges = Array.isArray(parsed.bridges)
      ? parsed.bridges.filter((b) => b && !LEGACY_DEMO_BRIDGE_IDS.has(b.id))
      : [];

    const cleanedLamps = Array.isArray(parsed.lamps)
      ? parsed.lamps.filter((l) => l && !LEGACY_DEMO_LAMP_IDS.has(l.uid))
      : [];

    const validLampIds = new Set(cleanedLamps.map((l) => l.uid));

    let cleanedAreas: EntertainmentArea[] = [];
    if (Array.isArray(parsed.areas)) {
      cleanedAreas = parsed.areas
        .map((a) => ({
          ...a,
          lampIds: Array.isArray(a.lampIds)
            ? a.lampIds.filter((id) => validLampIds.has(id))
            : [],
        }))
        .filter((a) => !LEGACY_DEMO_AREA_IDS.has(a.id) || a.lampIds.length > 0);
    }
    if (cleanedAreas.length === 0) {
      cleanedAreas = DEFAULT_AREAS;
    }

    const activeAreaId =
      parsed.activeAreaId && cleanedAreas.some((a) => a.id === parsed.activeAreaId)
        ? parsed.activeAreaId
        : cleanedAreas[0].id;

    let cleanedSettings = parsed.settings
      ? { ...DEFAULT_SETTINGS, ...parsed.settings }
      : { ...DEFAULT_SETTINGS };

    if ((parsed.schemaVersion ?? 1) < 2) {
      if (cleanedSettings.wifiSsid === 'Maison-IoT-24') cleanedSettings.wifiSsid = '';
      if (cleanedSettings.mqttHost === '192.168.1.10') cleanedSettings.mqttHost = '';
      if (cleanedSettings.mqttUser === 'lumiflow') cleanedSettings.mqttUser = '';
      if (cleanedSettings.bridgeIp === '192.168.1.42') cleanedSettings.bridgeIp = '';
      const isWin =
        typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent);
      if (
        cleanedSettings.ip === '/dev/ttyACM0' &&
        (isWin || cleanedSettings.driver !== 'serial')
      ) {
        cleanedSettings.ip = '';
      }
    }

    return {
      ...parsed,
      schemaVersion: 2,
      settings: cleanedSettings,
      bridges: cleanedBridges,
      lamps: cleanedLamps,
      areas: cleanedAreas,
      activeAreaId,
    };
  } catch {
    return {};
  }
}

export default function App() {
  const initial = loadState();
  const desktopMode = isTauriDesktop();

  const [activeTab, setActiveTab] = useState<NavTab>('sync');
  const [lang, setLang] = useState<Lang>(initial.lang || 'fr');
  const [dark, setDark] = useState<boolean>(initial.dark ?? true);
  const [glassBlur, setGlassBlur] = useState<number>(initial.glassBlur ?? 30);
  const [debugMode, setDebugMode] = useState<boolean>(Boolean(initial.debugMode));

  const [running, setRunning] = useState<boolean>(!desktopMode);
  const [mode, setMode] = useState<SyncMode>('sync');
  const [source, setSource] = useState<SceneSourceId>('aurora');
  const [askCloseModal, setAskCloseModal] = useState<boolean>(false);
  const [rememberClose, setRememberClose] = useState<boolean>(false);
  const [desktopRingColors, setDesktopRingColors] = useState<Rgb[] | null>(null);
  const [desktopFps, setDesktopFps] = useState<number | null>(null);
  const [desktopError, setDesktopError] = useState<{ code: string; msg: string } | null>(null);

  const desktopHydratedRef = useRef(false);
  const lastDesktopErrorRef = useRef<string>('');

  const [settings, setSettings] = useState<LumiFlowSettings>({
    ...DEFAULT_SETTINGS,
    ...(initial.settings || {}),
  });
  const [bridges, setBridges] = useState<BridgeDevice[]>(
    initial.bridges ?? DEFAULT_BRIDGES
  );
  const [lamps, setLamps] = useState<LumiLamp[]>(
    initial.lamps ?? DEFAULT_LAMPS
  );
  const [areas, setAreas] = useState<EntertainmentArea[]>(
    initial.areas && initial.areas.length > 0 ? initial.areas : DEFAULT_AREAS
  );
  const [activeAreaId, setActiveAreaId] = useState<string>(
    initial.activeAreaId || DEFAULT_AREAS[0].id
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.setProperty('--glass-blur', `${glassBlur}px`);
  }, [dark, glassBlur]);

  useEffect(() => {
    if (!desktopMode) return;
    void tauriBridge.debugSetEnabled(debugMode).catch(() => {});
  }, [desktopMode, debugMode]);

  useEffect(() => {
    try {
      const data: PersistedState = {
        schemaVersion: 2,
        lang,
        dark,
        glassBlur,
        debugMode,
        settings,
        bridges,
        lamps,
        areas,
        activeAreaId,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Storage unavailable
    }
  }, [lang, dark, glassBlur, debugMode, settings, bridges, lamps, areas, activeAreaId]);

  // Hydrate and poll native Rust/Tauri state when running inside the desktop app
  useEffect(() => {
    if (!desktopMode) return;
    let alive = true;

    const hydrate = async () => {
      try {
        const snap = await tauriBridge.getState();
        if (!alive) return;
        setSettings((prev) => mapRawSettingsToStudio(snap.settings, prev));
        if (snap.settings.lang === 'fr' || snap.settings.lang === 'en') {
          setLang(snap.settings.lang);
        }
        setRunning(Boolean(snap.running));
        setAskCloseModal(Boolean(snap.ask_close));
        if (snap.colors && snap.colors.length > 0) {
          setDesktopRingColors(snap.colors.map(hexToRgb));
        }
        if (typeof snap.fps === 'number') {
          setDesktopFps(snap.fps);
        }
        desktopHydratedRef.current = true;
      } catch {
        desktopHydratedRef.current = true;
      }
    };

    void hydrate();

    const pollId = window.setInterval(async () => {
      try {
        const snap = await tauriBridge.getState();
        if (!alive) return;
        setRunning(Boolean(snap.running));
        setAskCloseModal(Boolean(snap.ask_close));
        if (snap.running && snap.colors && snap.colors.length > 0) {
          setDesktopRingColors(snap.colors.map(hexToRgb));
        } else if (!snap.running) {
          setDesktopRingColors(null);
        }
        if (typeof snap.fps === 'number') {
          setDesktopFps(snap.running ? snap.fps : 0);
        }
        if (snap.state.v === 'error' && snap.state.msg) {
          setDesktopError({ code: snap.state.code || 'error', msg: snap.state.msg });
          if (snap.state.msg !== lastDesktopErrorRef.current) {
            lastDesktopErrorRef.current = snap.state.msg;
            showToast(snap.state.msg);
          }
        } else if (snap.state.v !== 'error') {
          lastDesktopErrorRef.current = '';
          setDesktopError(null);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 250);

    return () => {
      alive = false;
      window.clearInterval(pollId);
    };
  }, [desktopMode, showToast]);

  // Sync Studio settings back to Rust config.json (debounced)
  useEffect(() => {
    if (!desktopMode || !desktopHydratedRef.current) return;
    const id = window.setTimeout(() => {
      void tauriBridge
        .saveSettings(mapStudioSettingsToRaw(settings, lang))
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(id);
  }, [desktopMode, settings, lang]);

  const toTauriMode = useCallback(
    (m: SyncMode): string => {
      if (m === 'ambient') {
        const [r, g, b] = settings.ambientColor;
        const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        return `#${hex(r)}${hex(g)}${hex(b)}`;
      }
      return m;
    },
    [settings.ambientColor]
  );

  const startDesktopWithLatestSettings = useCallback(
    (targetMode: SyncMode) => {
      void tauriBridge
        .saveSettings(mapStudioSettingsToRaw(settings, lang))
        .catch(() => {})
        .finally(() => {
          void tauriBridge.start(toTauriMode(targetMode)).catch(() => {});
        });
    },
    [settings, lang, toTauriMode]
  );

  const handleToggleRunning = useCallback(() => {
    if (desktopMode) {
      if (running) {
        setRunning(false);
        setDesktopError(null);
        void tauriBridge.stop().catch(() => {});
      } else {
        setRunning(true);
        setDesktopError(null);
        startDesktopWithLatestSettings(mode);
      }
      return;
    }
    setRunning((r) => !r);
  }, [desktopMode, running, mode, startDesktopWithLatestSettings]);

  const handleChangeMode = useCallback(
    (nextMode: SyncMode) => {
      setMode(nextMode);
      if (desktopMode && running) {
        startDesktopWithLatestSettings(nextMode);
      }
    },
    [desktopMode, running, startDesktopWithLatestSettings]
  );

  const handleEnsureRunning = useCallback(() => {
    if (desktopMode && !running) {
      setRunning(true);
      startDesktopWithLatestSettings(mode);
      return;
    }
    setRunning(true);
  }, [desktopMode, running, mode, startDesktopWithLatestSettings]);

  const handleStopSync = useCallback(() => {
    setRunning(false);
    if (desktopMode) {
      void tauriBridge.stop().catch(() => {});
    }
  }, [desktopMode]);

  const handleWindowAction = useCallback(
    (action: 'hide' | 'quit' | 'cancel') => {
      setAskCloseModal(false);
      if (desktopMode) {
        void tauriBridge.windowAction(action, rememberClose).catch(() => {});
      }
    },
    [desktopMode, rememberClose]
  );

  const handleForgetScreen = useCallback(() => {
    if (!desktopMode) return;
    void tauriBridge.forgetScreen().catch(() => {});
    showToast(
      lang === 'fr'
        ? 'Sélection d’écran réinitialisée.'
        : 'Screen selection reset.'
    );
  }, [desktopMode, lang, showToast]);

  const engine = useLumiFlowEngine(
    running,
    mode,
    source,
    settings,
    lamps,
    setSource,
    desktopRingColors,
    desktopFps
  );

  const handleUpdateSettings = useCallback((patch: Partial<LumiFlowSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectPreset = useCallback((preset: PresetId) => {
    const vals = PRESET_VALUES[preset];
    setSettings((prev) => ({
      ...prev,
      preset,
      smooth: vals.smooth,
      attack: vals.attack,
    }));
  }, []);

  const handleUpdateLamp = useCallback(
    (uid: string, patch: Partial<LumiLamp>) => {
      setLamps((prev) =>
        prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l))
      );
    },
    []
  );

  const handleAddLampToArea = useCallback(
    (lamp: LumiLamp, areaId: string) => {
      setLamps((prev) => [...prev, lamp]);
      setAreas((prev) =>
        prev.map((a) =>
          a.id === areaId ? { ...a, lampIds: [...a.lampIds, lamp.uid] } : a
        )
      );
      setBridges((prev) =>
        prev.map((b) =>
          b.id === lamp.bridgeId ? { ...b, lampCount: b.lampCount + 1 } : b
        )
      );
      showToast(
        lang === 'fr'
          ? `« ${lamp.name} » ajoutée.`
          : `Added "${lamp.name}".`
      );
    },
    [lang, showToast]
  );

  const handleRemoveLampFromArea = useCallback(
    (uid: string, areaId: string) => {
      setAreas((prev) => {
        const nextAreas = prev.map((a) =>
          a.id === areaId
            ? { ...a, lampIds: a.lampIds.filter((id) => id !== uid) }
            : a
        );
        const stillUsed = nextAreas.some((a) => a.lampIds.includes(uid));
        if (!stillUsed) {
          setLamps((curr) => curr.filter((l) => l.uid !== uid));
        }
        return nextAreas;
      });
    },
    []
  );

  const handleIdentifyLamp = useCallback(
    (uid: string) => {
      const until = Date.now() + 1800;
      setLamps((prev) =>
        prev.map((l) => (l.uid === uid ? { ...l, identifyingUntil: until } : l))
      );
      const found = lamps.find((l) => l.uid === uid);
      if (found) {
        showToast(
          lang === 'fr'
            ? `Clignotement envoyé à « ${found.name} ».`
            : `Blink sent to "${found.name}".`
        );
      }
    },
    [lamps, lang, showToast]
  );

  const handleCreateArea = useCallback(
    (name: string) => {
      const slug =
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `espace-${Date.now()}`;
      const id = areas.some((a) => a.id === slug) ? `${slug}-${Date.now()}` : slug;
      const newArea: EntertainmentArea = {
        id,
        name,
        roomType: 'living',
        lampIds: [],
      };
      setAreas((prev) => [...prev, newArea]);
      setActiveAreaId(id);
      showToast(
        lang === 'fr' ? `Espace « ${name} » créé.` : `Created space "${name}".`
      );
    },
    [areas, lang, showToast]
  );

  const handleDeleteArea = useCallback(
    (areaId: string) => {
      if (areas.length <= 1) return;
      const fallbackId = areas.find((a) => a.id !== areaId)?.id || '';
      setAreas((prev) => {
        const next = prev.filter((a) => a.id !== areaId);
        if (activeAreaId === areaId && next[0]) {
          setActiveAreaId(next[0].id);
        }
        return next;
      });
      setBridges((prev) =>
        prev.map((b) =>
          b.roomId === areaId ? { ...b, roomId: fallbackId || undefined } : b
        )
      );
    },
    [areas, activeAreaId]
  );

  const handleAddBridge = useCallback(
    (bridge: BridgeDevice) => {
      setBridges((prev) => [...prev, bridge]);
      showToast(
        lang === 'fr'
          ? `Appareil « ${bridge.name} » enregistré.`
          : `Saved device "${bridge.name}".`
      );
    },
    [lang, showToast]
  );

  const handleUpdateBridge = useCallback(
    (bridgeId: string, patch: Partial<BridgeDevice>) => {
      setBridges((prev) =>
        prev.map((b) => (b.id === bridgeId ? { ...b, ...patch } : b))
      );
    },
    []
  );

  const handleRemoveBridge = useCallback(
    (bridgeId: string) => {
      setBridges((prev) => prev.filter((b) => b.id !== bridgeId));
    },
    []
  );

  const handleResetDefaults = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    setBridges(DEFAULT_BRIDGES);
    setLamps(DEFAULT_LAMPS);
    setAreas(DEFAULT_AREAS);
    setActiveAreaId(DEFAULT_AREAS[0].id);
    setGlassBlur(30);
    localStorage.removeItem(STORAGE_KEY);
    showToast(
      lang === 'fr' ? 'Configuration réinitialisée.' : 'Configuration reset.'
    );
  }, [lang, showToast]);

  const activeDriverLabel =
    DRIVERS.find((d) => d.id === settings.driver)?.label || settings.driver;
  const outputSummary = settings.ip.trim()
    ? activeDriverLabel
    : lang === 'fr'
      ? 'Non configuré'
      : 'Not set up';

  return (
    <div className="min-h-screen relative flex bg-[#F4F6FB] dark:bg-[#0B0D14] text-slate-900 dark:text-slate-100 transition-colors duration-300">
      <AmbientBackdrop glow={engine.edgeGlow} running={running} dark={dark} />

      <NavigationRail
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lang={lang}
        dark={dark}
        onToggleTheme={() => setDark((d) => !d)}
        running={running}
        outputSummary={outputSummary}
      />

      <main className="relative z-10 flex-1 min-w-0 min-h-screen flex flex-col px-4 sm:px-6 lg:px-8 xl:px-10 py-5 lg:py-7 w-full max-w-[1920px] mx-auto">
        {activeTab === 'sync' && (
          <SyncStudio
            lang={lang}
            running={running}
            onToggleRunning={handleToggleRunning}
            mode={mode}
            onChangeMode={handleChangeMode}
            source={source}
            onChangeSource={setSource}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onSelectPreset={handleSelectPreset}
            effectiveLayout={engine.effectiveLayout}
            lampColors={engine.lampColors}
            areas={areas}
            activeAreaId={activeAreaId}
            onSelectArea={setActiveAreaId}
            lamps={lamps}
            measuredFps={engine.measuredFps}
            screenStreamActive={engine.screenStreamActive}
            screenError={engine.screenError}
            onStartScreenCapture={engine.startScreenCapture}
            onStopScreenCapture={engine.stopScreenCapture}
            attachPreviewCanvas={engine.attachPreviewCanvas}
            attachRingCanvas={engine.attachRingCanvas}
            onOpenLumiSpace={() => setActiveTab('lumispace')}
            onOpenBridges={() => setActiveTab('bridges')}
            desktopMode={desktopMode}
            desktopError={desktopError}
            onForgetScreen={handleForgetScreen}
          />
        )}

        {activeTab === 'lumispace' && (
          <LumiSpaceEditor
            lang={lang}
            running={running}
            areas={areas}
            activeAreaId={activeAreaId}
            onSelectArea={setActiveAreaId}
            onCreateArea={handleCreateArea}
            onDeleteArea={handleDeleteArea}
            lamps={lamps}
            bridges={bridges}
            lampColors={engine.lampColors}
            ringColors={engine.ringColors}
            onUpdateLamp={handleUpdateLamp}
            onAddLampToArea={handleAddLampToArea}
            onRemoveLampFromArea={handleRemoveLampFromArea}
            onIdentifyLamp={handleIdentifyLamp}
            onOpenBridges={() => setActiveTab('bridges')}
          />
        )}

        {activeTab === 'bridges' && (
          <BridgesHub
            lang={lang}
            areas={areas}
            onCreateArea={handleCreateArea}
            onDeleteArea={handleDeleteArea}
            bridges={bridges}
            onAddBridge={handleAddBridge}
            onUpdateBridge={handleUpdateBridge}
            onRemoveBridge={handleRemoveBridge}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            effectiveLayout={engine.effectiveLayout}
            ringColors={engine.ringColors}
            mode={mode}
            onChangeMode={handleChangeMode}
            running={running}
            onEnsureRunning={handleEnsureRunning}
            onStopSync={handleStopSync}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            lang={lang}
            onChangeLang={setLang}
            dark={dark}
            onToggleTheme={setDark}
            glassBlur={glassBlur}
            onChangeGlassBlur={setGlassBlur}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onResetDefaults={handleResetDefaults}
            activeAreaId={activeAreaId}
            areas={areas}
            lamps={lamps}
            debugMode={debugMode}
            onToggleDebugMode={setDebugMode}
          />
        )}
      </main>

      {debugMode && (
        <DebugConsole
          lang={lang}
          settings={settings}
          running={running}
          desktopError={desktopError}
          onClose={() => setDebugMode(false)}
        />
      )}

      {askCloseModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-md p-4"
        >
          <div className="m3-glass-elevated rounded-[32px] p-6 max-w-md w-full space-y-5 shadow-2xl">
            <div className="space-y-1.5">
              <h2 className="font-display text-[20px] font-semibold text-slate-900 dark:text-white">
                {lang === 'fr' ? 'Fermer LumiFlow Studio ?' : 'Close LumiFlow Studio?'}
              </h2>
              <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                {lang === 'fr'
                  ? 'Voulez-vous laisser la synchronisation tourner dans la barre des tâches ou quitter complètement ?'
                  : 'Keep ambient sync running in the system tray or quit completely?'}
              </p>
            </div>

            <label className="flex items-center gap-2.5 text-[13px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberClose}
                onChange={(e) => setRememberClose(e.target.checked)}
                className="w-4 h-4 rounded accent-[#356BF5]"
              />
              <span>
                {lang === 'fr' ? 'Mémoriser mon choix' : 'Remember my choice'}
              </span>
            </label>

            <div className="flex flex-wrap justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleWindowAction('cancel')}
                className="px-4 py-2 rounded-full text-[13px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 cursor-pointer"
              >
                {lang === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleWindowAction('quit')}
                className="px-4 py-2 rounded-full text-[13px] font-medium bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-500/24 cursor-pointer"
              >
                {lang === 'fr' ? 'Quitter' : 'Quit'}
              </button>
              <button
                type="button"
                onClick={() => handleWindowAction('hide')}
                className="px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] cursor-pointer"
              >
                {lang === 'fr' ? 'Réduire dans le tray' : 'Minimize to tray'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 m3-glass-elevated rounded-full px-5 py-2.5 text-[13.5px] font-medium text-slate-900 dark:text-white shadow-xl"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
