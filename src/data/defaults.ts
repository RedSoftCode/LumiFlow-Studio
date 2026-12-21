import { LumiLamp, BridgeDevice, DriverMeta, EntertainmentArea, LumiFlowSettings } from '../types/lumiflow';

export const DRIVERS: DriverMeta[] = [
  {
    id: 'serial',
    label: 'Ruban USB',
    protocol: 'Câble USB',
    defaultLeds: 120,
    maxLeds: 1000,
    fps: 60,
    portLabel: 'Port USB',
    noteFr: 'Branchez directement votre ruban ou carte LumiFlow en USB sur votre ordinateur.',
    noteEn: 'Plug your LumiFlow strip or board directly into your computer via USB.',
  },
  {
    id: 'wled',
    label: 'Wi-Fi (DDP / WLED)',
    protocol: 'Réseau local',
    defaultLeds: 120,
    maxLeds: 1000,
    fps: 60,
    portLabel: 'Adresse IP Wi-Fi',
    noteFr: 'Ambilight sans câble en Wi-Fi (UDP DDP 4048) pour cartes LumiFlow ESP32 (fw 0.5.1+) et contrôleurs WLED.',
    noteEn: 'Wireless Wi-Fi Ambilight (UDP DDP 4048) for LumiFlow ESP32 boards (fw 0.5.1+) and WLED controllers.',
  },
  {
    id: 'govee',
    label: 'Govee (Wi-Fi)',
    protocol: 'Contrôle LAN',
    defaultLeds: 28,
    maxLeds: 28,
    fps: 30,
    portLabel: 'Adresse IP Govee',
    noteFr: 'Activez « Contrôle LAN » dans l’application Govee Home, puis indiquez son adresse IP.',
    noteEn: 'Turn on "LAN Control" in the Govee Home app, then enter its IP address.',
  },
  {
    id: 'bridge',
    label: 'Pont LumiFlow',
    protocol: 'Sans fil',
    defaultLeds: 120,
    maxLeds: 256,
    fps: 60,
    portLabel: 'Adresse IP du pont',
    noteFr: 'Synchronise plusieurs lampes sans fil reliées à un pont LumiFlow sur votre réseau.',
    noteEn: 'Syncs multiple wireless lights connected to a LumiFlow bridge on your network.',
  },
  {
    id: 'e131',
    label: 'E1.31 (sACN)',
    protocol: 'Réseau',
    defaultLeds: 170,
    maxLeds: 680,
    fps: 30,
    portLabel: 'Adresse IP sACN',
    noteFr: 'Pour les contrôleurs LED réseau compatibles sACN (univers 1 et suivants).',
    noteEn: 'For network LED controllers supporting sACN (universe 1+).',
  },
  {
    id: 'artnet',
    label: 'Art-Net',
    protocol: 'DMX réseau',
    defaultLeds: 170,
    maxLeds: 680,
    fps: 30,
    portLabel: 'Adresse IP Art-Net',
    noteFr: 'Pour les éclairages DMX compatibles Art-Net sur votre réseau local.',
    noteEn: 'For Art-Net DMX lighting controllers on your local network.',
  },
];

export const DEFAULT_BRIDGES: BridgeDevice[] = [];

export const DEFAULT_LAMPS: LumiLamp[] = [];

export const DEFAULT_AREAS: EntertainmentArea[] = [
  {
    id: 'mon-espace',
    name: 'Mon espace',
    roomType: 'desk',
    lampIds: [],
  },
];

export const DEFAULT_SETTINGS: LumiFlowSettings = {
  driver: 'serial',
  ip: '',
  bridgeIp: '',
  leds: 120,
  layoutMode: 'auto',
  layout: [24, 40, 24, 32],
  corner: 0,
  reverse: false,
  rotate: 0,
  preset: 'balanced',
  smooth: 0.7,
  attack: 0.9,
  brightness: 88,
  saturation: 1.45,
  warmth: 0.0,
  gamma: 1.35,
  blackFloor: 10,
  wb: [1.0, 1.0, 1.0],
  vividSampling: true,
  autoCrop: true,
  hdrBoost: false,
  depth: 0.16,
  singleColor: false,
  autostart: false,
  loginStart: false,
  offOnExit: true,
  closeAction: 'ask',
  maxMa: 4000,
  gpioPin: 16,
  colorOrder: 'GRB',
  idleMs: 5000,
  wifiSsid: '',
  mqttHost: '',
  mqttPort: 1883,
  mqttUser: '',
  ambientColor: [94, 146, 255],
  ambientSecondary: [192, 128, 255],
};

export const AMBIENT_PALETTES: Array<{
  id: string;
  nameFr: string;
  nameEn: string;
  primary: [number, number, number];
  secondary: [number, number, number];
}> = [
  { id: 'sapphire', nameFr: 'Brume Saphir', nameEn: 'Sapphire Mist', primary: [78, 134, 255], secondary: [164, 122, 255] },
  { id: 'sunset', nameFr: 'Crépuscule Ambre', nameEn: 'Amber Dusk', primary: [255, 138, 76], secondary: [232, 92, 146] },
  { id: 'forest', nameFr: 'Canopée Boréale', nameEn: 'Boreal Canopy', primary: [52, 206, 152], secondary: [72, 156, 255] },
  { id: 'warm', nameFr: 'Bougie 2400K', nameEn: 'Candle 2400K', primary: [255, 174, 92], secondary: [255, 132, 64] },
  { id: 'focus', nameFr: 'Lumière du Jour', nameEn: 'Daylight Focus', primary: [224, 236, 255], secondary: [152, 190, 255] },
];
