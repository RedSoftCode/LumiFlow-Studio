import { DriverId, LumiFlowSettings, PresetId } from '../types/lumiflow';

interface TauriCore {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriGlobal {
  core?: TauriCore;
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
  }
}

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI__?.core?.invoke === 'function';
}

async function invoke<T = unknown>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  const fn = window.__TAURI__?.core?.invoke;
  if (!fn) {
    throw new Error('Desktop runtime unavailable');
  }
  return fn<T>(cmd, args);
}

export interface TauriEngineState {
  v: string;
  code: string;
  msg: string;
  mode: string;
  leds: number;
}

export interface TauriRawSettings {
  driver: string;
  ip: string;
  bridge: string;
  leds: number;
  layout: [number, number, number, number];
  layout_manual: boolean;
  corner: number;
  depth: number;
  reverse: boolean;
  rotate: number;
  fps: number;
  smooth: number;
  attack: number;
  saturation: number;
  gain: number;
  brightness: number;
  black: number;
  gamma: number;
  warmth: number;
  wb?: [number, number, number];
  vivid_sampling?: boolean;
  auto_crop?: boolean;
  hdr_boost?: boolean;
  single: boolean;
  off_on_exit: boolean;
  autostart: boolean;
  login: boolean;
  preset: string;
  lang: string;
  close_action: string;
}

export interface TauriAppSnapshot {
  state: TauriEngineState;
  colors: string[];
  fps: number;
  running: boolean;
  settings: TauriRawSettings;
  version: string;
  backend: string;
  ask_close: boolean;
  tray: boolean;
  screen_saved: boolean;
}

export interface TauriUsbBoard {
  port: string;
  kind: 'lamp' | 'new' | 'other';
  fw?: string;
  board?: string;
  leds?: number;
  max_ma?: number;
  order?: number;
  idle_ms?: number;
  wifi?: boolean;
  mqtt?: boolean;
  ip?: string;
  paired?: boolean;
  sync?: boolean;
  network?: boolean;
  update?: boolean;
  stored?: {
    ssid: boolean;
    wifi_pass: boolean;
    mqtt_host: boolean;
    mqtt_user: boolean;
    mqtt_pass: boolean;
  } | null;
  matter?: boolean;
  matter_paired?: boolean;
  matter_code?: string;
  matter_qr?: string;
}

export interface TauriLampScanResult {
  busy: boolean;
  boards?: TauriUsbBoard[];
  bundled?: string | null;
}

export interface TauriLampInstallResult {
  port?: string;
  fw?: string;
  press_rst: boolean;
}

export interface TauriUpdateCheckResult {
  current: string;
  latest: string;
  available: boolean;
  notes: string;
  page: string;
  can_install: boolean;
  asset?: {
    url: string;
    name: string;
    size: number;
  } | null;
}

const VALID_DRIVERS: DriverId[] = ['bridge', 'wled', 'govee', 'e131', 'artnet', 'serial'];
const VALID_PRESETS: PresetId[] = ['responsive', 'balanced', 'soft'];

export function mapRawSettingsToStudio(
  raw: Partial<TauriRawSettings>,
  fallback: LumiFlowSettings
): LumiFlowSettings {
  const driver = VALID_DRIVERS.includes(raw.driver as DriverId)
    ? (raw.driver as DriverId)
    : fallback.driver;
  const preset = VALID_PRESETS.includes(raw.preset as PresetId)
    ? (raw.preset as PresetId)
    : fallback.preset;
  const corner =
    typeof raw.corner === 'number' && raw.corner >= 0 && raw.corner <= 3
      ? (raw.corner as 0 | 1 | 2 | 3)
      : fallback.corner;
  const closeAction =
    raw.close_action === 'hide' || raw.close_action === 'quit' || raw.close_action === 'ask'
      ? raw.close_action
      : fallback.closeAction;

  return {
    ...fallback,
    driver,
    ip: typeof raw.ip === 'string' ? raw.ip : fallback.ip,
    bridgeIp: typeof raw.bridge === 'string' ? raw.bridge : fallback.bridgeIp,
    leds: typeof raw.leds === 'number' && raw.leds > 0 ? raw.leds : fallback.leds,
    layout:
      Array.isArray(raw.layout) && raw.layout.length === 4
        ? [raw.layout[0], raw.layout[1], raw.layout[2], raw.layout[3]]
        : fallback.layout,
    layoutMode: raw.layout_manual ? 'manual' : 'auto',
    corner,
    depth: typeof raw.depth === 'number' ? raw.depth : fallback.depth,
    reverse: typeof raw.reverse === 'boolean' ? raw.reverse : fallback.reverse,
    rotate: typeof raw.rotate === 'number' ? raw.rotate : fallback.rotate,
    smooth: typeof raw.smooth === 'number' ? raw.smooth : fallback.smooth,
    attack: typeof raw.attack === 'number' ? raw.attack : fallback.attack,
    saturation: typeof raw.saturation === 'number' ? raw.saturation : fallback.saturation,
    brightness: typeof raw.brightness === 'number' ? raw.brightness : fallback.brightness,
    blackFloor: typeof raw.black === 'number' ? raw.black : fallback.blackFloor,
    gamma: typeof raw.gamma === 'number' ? raw.gamma : fallback.gamma,
    warmth: typeof raw.warmth === 'number' ? raw.warmth : fallback.warmth,
    wb:
      Array.isArray(raw.wb) && raw.wb.length === 3
        ? [
            Number(raw.wb[0]) || fallback.wb[0],
            Number(raw.wb[1]) || fallback.wb[1],
            Number(raw.wb[2]) || fallback.wb[2],
          ]
        : fallback.wb,
    vividSampling:
      typeof raw.vivid_sampling === 'boolean' ? raw.vivid_sampling : fallback.vividSampling,
    autoCrop:
      typeof raw.auto_crop === 'boolean' ? raw.auto_crop : fallback.autoCrop,
    hdrBoost:
      typeof raw.hdr_boost === 'boolean' ? raw.hdr_boost : fallback.hdrBoost,
    singleColor: typeof raw.single === 'boolean' ? raw.single : fallback.singleColor,
    offOnExit: typeof raw.off_on_exit === 'boolean' ? raw.off_on_exit : fallback.offOnExit,
    autostart: typeof raw.autostart === 'boolean' ? raw.autostart : fallback.autostart,
    loginStart: typeof raw.login === 'boolean' ? raw.login : fallback.loginStart,
    preset,
    closeAction,
  };
}

export function mapStudioSettingsToRaw(
  settings: LumiFlowSettings,
  lang: 'fr' | 'en'
): Record<string, unknown> {
  return {
    driver: settings.driver,
    ip: settings.ip,
    bridge: settings.bridgeIp,
    leds: settings.leds,
    layout: settings.layout,
    layout_manual: settings.layoutMode === 'manual',
    corner: settings.corner,
    depth: settings.depth,
    reverse: settings.reverse,
    rotate: settings.rotate,
    fps: 30,
    smooth: settings.smooth,
    attack: settings.attack,
    saturation: settings.saturation,
    gain: 1.0,
    brightness: settings.brightness,
    black: settings.blackFloor,
    gamma: settings.gamma,
    warmth: settings.warmth,
    wb: settings.wb,
    vivid_sampling: settings.vividSampling,
    auto_crop: settings.autoCrop,
    hdr_boost: settings.hdrBoost,
    single: settings.singleColor,
    off_on_exit: settings.offOnExit,
    autostart: settings.autostart,
    login: settings.loginStart,
    preset: settings.preset,
    lang,
    close_action: settings.closeAction,
  };
}

export const tauriBridge = {
  getState: () => invoke<TauriAppSnapshot>('get_state'),
  saveSettings: (settings: Record<string, unknown>) =>
    invoke<void>('save_settings', { settings }),
  start: (mode?: string) => invoke<void>('start', { mode: mode ?? 'sync' }),
  stop: () => invoke<void>('stop'),
  windowAction: (action: 'hide' | 'quit' | 'cancel', remember: boolean) =>
    invoke<void>('window_action', { action, remember }),
  forgetScreen: () => invoke<void>('forget_screen'),
  quitApp: () => invoke<void>('quit_app'),

  lampScan: () => invoke<TauriLampScanResult>('lamp_scan'),
  lampSet: (port: string, key: 'max_ma' | 'order' | 'pin' | 'idle_ms', value: number) =>
    invoke<Record<string, number>>('lamp_set', { port, key, value }),
  lampProgress: () => invoke<number>('lamp_progress'),
  lampInstall: (port: string) => invoke<TauriLampInstallResult>('lamp_install', { port }),
  lampNetwork: (payload: {
    port: string;
    wifiSsid?: string;
    wifiPass?: string;
    mqttHost?: string;
    mqttPort?: number;
    mqttUser?: string;
    mqttPass?: string;
  }) =>
    invoke<{
      port: string;
      wifi: boolean;
      mqtt: boolean;
      ip: string;
      matter?: boolean;
      matter_paired?: boolean;
      matter_code?: string;
      matter_qr?: string;
    }>('lamp_network', {
      port: payload.port,
      wifiSsid: payload.wifiSsid?.trim() || null,
      wifiPass: payload.wifiPass || null,
      mqttHost: payload.mqttHost?.trim() || null,
      mqttPort: payload.mqttPort ?? null,
      mqttUser: payload.mqttUser?.trim() || null,
      mqttPass: payload.mqttPass || null,
    }),
  lampNetworkProgress: () =>
    invoke<{ done: number; total: number }>('lamp_network_progress'),
  lampMatterReset: (port: string) =>
    invoke<{
      port: string;
      wifi: boolean;
      ip: string;
      matter?: boolean;
      matter_paired?: boolean;
      matter_code?: string;
      matter_qr?: string;
    }>('lamp_matter_reset', { port }),

  appUpdateCheck: () => invoke<TauriUpdateCheckResult>('app_update_check'),
  appUpdateProgress: () => invoke<number>('app_update_progress'),
  appUpdateInstall: (url: string, size: number) =>
    invoke<void>('app_update_install', { url, size }),

  debugGetLogs: (since?: number) =>
    invoke<TauriDebugSnapshot>('debug_get_logs', { since: since ?? 0 }),
  debugSetEnabled: (enabled: boolean) =>
    invoke<void>('debug_set_enabled', { enabled }),
  debugClear: () => invoke<void>('debug_clear'),
  debugUsbProbe: () => invoke<Record<string, unknown>>('debug_usb_probe'),
};

export interface TauriDebugEntry {
  id: number;
  ts: string;
  level: string;
  cat: string;
  msg: string;
}

export interface TauriDebugSnapshot {
  enabled: boolean;
  os: string;
  arch: string;
  version: string;
  log_file: string;
  config_path?: string;
  bundled_fw?: string;
  bundled_fw_bytes?: number;
  last_id: number;
  entries: TauriDebugEntry[];
}
