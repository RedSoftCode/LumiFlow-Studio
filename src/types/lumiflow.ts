export type Rgb = [number, number, number];

export type Lang = 'fr' | 'en';

export type NavTab = 'sync' | 'lumispace' | 'bridges' | 'settings';

export type PresetId = 'responsive' | 'balanced' | 'soft';

export type DriverId = 'serial' | 'bridge' | 'wled' | 'govee' | 'e131' | 'artnet';

export type SyncMode = 'sync' | 'ambient' | 'rainbow' | 'edges';

export type SceneSourceId = 'aurora' | 'cinema' | 'gaming' | 'fireplace' | 'screen';

export type LampFormFactor = 'strip' | 'gradient-bar' | 'bulb' | 'floor-lamp' | 'ceiling';

export type DeviceCategory = 'strip' | 'bridge' | 'gradient-bar' | 'bulb' | 'floor-lamp' | 'ceiling';

export interface DriverMeta {
  id: DriverId;
  label: string;
  protocol: string;
  defaultLeds: number;
  maxLeds: number;
  fps: number;
  portLabel: string;
  noteFr: string;
  noteEn: string;
}

export interface BridgeDevice {
  id: string;
  name: string;
  protocol: DriverId;
  deviceType?: DeviceCategory;
  roomId?: string;
  ip: string;
  port: number;
  online: boolean;
  channel?: number;
  fw: string;
  board: string;
  leds?: number;
  mqttConnected: boolean;
  pairingUntil?: number | null;
  lampCount: number;
  fps: number;
}

export interface LumiLamp {
  id: number;
  uid: string;
  name: string;
  bridgeId: string;
  protocol: DriverId;
  formFactor: LampFormFactor;
  mac: string;
  leds: number;
  segments: number; // 1 for bulb, 3-12 for gradient bar / strip
  online: boolean;
  rssi: number;
  // Spatial room coordinates (0..100, where monitor sits centered at x:50, y:36)
  x: number;
  y: number;
  // Auto-computed or manual screen ring arcs [from, to] in 0..1
  autoMap: boolean;
  ringSegments: [number, number][];
  intensity: number; // 0..1
  smooth: number; // 0..1
  enabled: boolean;
  haOverride: boolean; // Home Assistant took over during sync
  haColor: Rgb;
  identifyingUntil?: number;
}

export interface EntertainmentArea {
  id: string;
  name: string;
  roomType: 'desk' | 'living' | 'studio';
  lampIds: string[];
}

export interface LumiFlowSettings {
  driver: DriverId;
  ip: string;
  bridgeIp: string;
  leds: number;
  layoutMode: 'auto' | 'manual';
  layout: [number, number, number, number]; // [left, top, right, bottom]
  corner: 0 | 1 | 2 | 3; // 0 BL, 1 TL, 2 TR, 3 BR
  reverse: boolean;
  rotate: number;
  preset: PresetId;
  smooth: number;
  attack: number;
  brightness: number; // 1..100
  saturation: number; // 0..3
  warmth: number; // -1..1
  gamma: number; // 0.5..3
  blackFloor: number; // 0..60
  wb: [number, number, number]; // per-channel RGB white balance (0.2..1.0)
  vividSampling: boolean; // chroma-weighted border sampling
  autoCrop: boolean; // automatic 21:9 letterbox / 4:3 pillarbox detection
  hdrBoost: boolean; // Windows HDR SDR-capture compensation
  depth: number; // 0.05..0.5
  singleColor: boolean;
  autostart: boolean;
  loginStart: boolean;
  offOnExit: boolean;
  closeAction: 'ask' | 'hide' | 'quit';
  maxMa: number; // PSU limit in mA
  gpioPin: number;
  colorOrder: 'GRB' | 'RGB' | 'BRG' | 'RBG' | 'GBR' | 'BGR';
  idleMs: number;
  wifiSsid: string;
  mqttHost: string;
  mqttPort: number;
  mqttUser: string;
  ambientColor: Rgb;
  ambientSecondary: Rgb;
}
