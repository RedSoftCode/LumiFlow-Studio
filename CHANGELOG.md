# Changelog (LumiFlow Studio)

The desktop application and the board firmware maintain independent version numbers.
Firmware history: [`firmware/CHANGELOG.md`](firmware/CHANGELOG.md).

## 2.2.0

- **Précision des couleurs & bords (moteur `lumiflow-core`)** :
  - Saturation perceptuelle Rec.709 préservant la teinte exacte (l'orange, le jaune et le violet ne dérivent plus) et plancher de noir proportionnel sans casser les teintes sombres.
  - **Échantillonnage intelligent des bords** (`vivid_sampling`) pondéré par la chrominance pour que les accents colorés en bordure ne soient plus délavés par les fonds gris/sombres, combiné à un léger lissage spatial sur 3 LEDs.
  - **Détection automatique des bandes noires cinéma 21:9 / 4:3** (`auto_crop`) avec hystérésis pour échantillonner directement le vrai bord de l'image.
  - **Balance des blancs par canal R/V/B** (`wb`) avec préréglages 1 clic (**Neutre**, **WS2812B**, **SK6812**) et **Compensation HDR Windows** (`hdr_boost`) dans **Réglages → Précision des couleurs & bords**.
- **Calibration en direct (hot-reload)** : tous les curseurs couleur, gamma, balance des blancs, HDR, saturation et fluidité s'appliquent instantanément sur le ruban LED pendant la synchro, sans reconnexion USB ni clignotement.

## 2.1.4

- **Firmware `0.5.3` (ESP32-S2 Matter)** : activation du profil mémoire `qio_qspi` pour initialiser la PSRAM 2 Mo de la LOLIN S2 Mini, appel `Matter.selectNetwork(MATTER_NETWORK_WIFI, true)`, et réduction de l'empreinte DRAM interne (~9 Ko libérés via buffers paresseux et `MAX_LEDS=400` sur le build Matter) afin de garantir le démarrage complet de la pile Matter et la génération du QR code Google Home.

## 2.1.3

- **Firmware `0.5.2` (ESP32-S2 Matter)** : ajout des flags linker `--wrap` officiels Espressif pour allouer le modèle de données Matter et les buffers LED/DDP dans la **PSRAM de 2 Mo** de la LOLIN S2 Mini, corrigeant le démarrage Matter (`matter: false`) et permettant la génération immédiate du QR code Google Home.
- Ajout d'un bouton **« Actualiser »** directement dans la carte **Google Home · Matter** des paramètres de la carte USB.

## 2.1.2

- Correction de l'erreur `Nothing to save.` lors de l'envoi des identifiants Wi-Fi / MQTT à la carte USB (noms de paramètres camelCase attendus par Tauri v2 sur `lamp_network`).
- Évite un redémarrage inutile de la carte lorsque seul le Wi-Fi est configuré (sans serveur MQTT).

## 2.1.1

- **Ambilight Wi-Fi sans câble (UDP DDP · port 4048)** intégré au firmware ESP32 `0.5.1` : votre bande LED peut désormais synchroniser l'écran à 60 FPS directement en Wi-Fi (sans câble USB relié au PC, juste alimentée en 5 V) en parallèle de Google Home (Matter).
- **Bascule en 1 clic** dans les paramètres de la carte USB (*« Passer en Ambilight Wi-Fi »*) dès que l'IP locale de la carte est connue.
- Pilote réseau Wi-Fi (DDP / WLED) passé à 60 FPS et jusqu'à 1 000 LEDs, avec priorité automatique `USB > Wi-Fi DDP > Google Home (Matter) / MQTT`.

## 2.1.0

- **100% local Google Home / Matter integration (zero telemetry)**: bundled ESP32-S2 firmware `0.5.0` with native `MatterColorLight` over local Wi-Fi (On-Network Commissioning — works with Google Home, Apple Home, and Alexa with zero third-party cloud or telemetry).
- **Offline Matter QR code & Wi-Fi setup in Device Settings**: added Wi-Fi & MQTT password fields (stored directly on the board's NVS, never in browser storage), offline locally-rendered Matter QR code + 11-digit manual pairing code, and 1-click Matter pairing reset (`CMD_MATTER_RESET`).

## 2.0.9

- **Espaces — registered devices only**: replaced the free-form add-light form with a picker listing only devices already registered in Matériel (prioritizing the current room, flagging already-placed devices, and offering a direct shortcut to Matériel when empty).
- **Consistent responsive layouts across all window sizes**: unified headers (title left, actions right without awkward wrapping), breakpoints (`lg:` two-column split with compact `208px` sidebar on medium windows), card radii (`28px`), and stage heights across Synchro, Espaces, Matériel, and Réglages.

## 2.0.8

- **Per-device Settings modal**: moved "Disposition autour de l’écran" (4-corner layout, LED sides, calibration tests) into each LED strip's own settings panel, and moved USB board options (5 V power budget, color order, Wi-Fi/MQTT, firmware updates) into each USB device's settings panel.
- **Room sorting & management in Matériel**: added a room filter bar with inline room creation ("Nouvelle pièce"), room deletion (safely reassigning devices), room-grouped device sections, and a room selector in both the "Add a device" wizard and each device's settings modal.

## 2.0.7

- **Windows DXGI purple flicker fix**: switched Windows screen capture to `capture_frame_components_with_metadata()` to skip pointer-only DXGI updates (`last_present_time == 0`) that returned stale/corrupted violet frames on mouse movement (especially with Windows 11 HDR/MPO), and respected padded row strides.
- **Guided "Add a device" pairing wizard & per-device cards**: added a 3-step setup flow (Connection type → Device type → Tailored pairing & COM/IP setup with built-in USB firmware install/update), plus a connected devices card list allowing direct firmware updates and quick settings per device.
- **Full-screen & large-window responsive layout**: removed restrictive fixed width caps and expanded Synchro, Espaces, and Matériel to scale cleanly across 1080p, 1440p, and 4K maximized windows.
- **LED ring preview accuracy**: fixed manual LED layout preview truncation above 120 LEDs so strips like 207 LEDs display all 4 sides accurately.

## 2.0.6

- **Renamed & redesigned "Matériel" (Hardware) page**: replaced technical multi-bridge jargon with a clear, beginner-friendly step-by-step layout (1. Lighting connection, 2. Strip layout around the screen, 3. USB LumiFlow board detection & update, plus collapsible Advanced options).
- **Zero fictional/demo hardware**: removed all pre-populated fake bridges, fake rooms, fake lamps, fake Wi-Fi/MQTT credentials, and fake pairing/OTA simulations — with automatic migration stripping legacy demo entries from existing user storage.
- **Lighter Synchro & Espaces views**: clean guided setup prompt when no lighting is configured yet, honest empty states with no fake lamp counters or simulated sliders, and automatic cleanup of stale Linux `/dev/*` paths on Windows startup.

## 2.0.5

- **Live Debug Mode (Journal en direct)**: added a toggleable real-time diagnostic console in Settings (off by default) that streams live Rust backend logs for startup config, USB/COM port enumeration (raw VID/PID + open/hello results), Windows DXGI screen capture, sync engine state changes, and updates — with 1-click **Diagnostiquer USB**, **Copier tout**, and automatic disk logging to `%TEMP%\lumiflow-studio-debug.log`.

## 2.0.4

- **Complete Windows 11 ↔ Linux parity**: bundled the ESP32-S2 Mini board firmware directly inside the Windows build as well as Linux, so 1-click USB ROM bootloader flashing and board updates work natively on Windows 11.
- **Native Windows USB / COM board support**: added Windows COM port detection (ESP32-S2 VID/PID identification, settings, Wi-Fi/MQTT provisioning, and firmware bootloader support) and 60 FPS USB LED streaming over `COMx` ports.
- **Direct Output Selector in Ponts & LED**: added an active sync output bar (driver, COM port / IP address, optional ESP-NOW bridge IP), 1-click "Utiliser" on bridge cards, automatic USB port binding, and immediate settings flush before starting sync.
- **Windows desktop polish**: automatic relaunch on passive NSIS self-updates (`/P /UPDATE /R`), full French/English system tray menu relabeling, resilient Windows `config.json` writes, and session-login autostart / close-action controls in Settings.

## 2.0.3

- **Native Windows 10/11 screen capture**: implemented hardware-accelerated real-time display capture on Windows via DXGI Desktop Duplication (supporting multi-monitor cycling via "Changer d’écran") so screen sync works natively for Govee LAN, WLED, ESP-NOW bridges, E1.31, and Art-Net on Windows.
- **Clear sync error diagnostics**: added a persistent error banner in Synchro with a direct shortcut to "Ponts & LED" when an IP address or driver issue stops sync, and prevented empty desktop configs from inheriting Linux `/dev/ttyACM0` defaults.

## 2.0.2

- **Windows 11 startup & window visibility fix**: open the main window visible by default (fixing a Windows 11 WebView2 race where starting hidden prevented the window from appearing) and ensure focus once the event loop starts.
- **Resilient system tray initialization**: tray icon setup is now non-fatal so a Windows notification-area error never blocks application launch; close behavior adapts cleanly when the tray is unavailable.
- **Startup diagnostics**: added automatic error and panic logging to `%TEMP%\lumiflow-studio-error.log` for troubleshooting silent desktop launch issues.

## 2.0.1

- **WebKitGTK Linux rendering fix**: replaced unsupported Canvas `ctx.filter` blur with radial-gradient light blooms around the screen preview so the LED ring and ambient halo render smoothly with aligned corners on Linux AppImage.
- **Dark-mode dropdowns & sliders**: styled native `<select>` elements and rebuilt tactile M3 sliders with cross-platform HTML tracks for crisp contrast on Linux WebKitGTK.
- **Synchro & USB flasher polish**: removed horizontal scrollbar on active lamp chips, added native "Changer d’écran" action on desktop, streamed real Rust colors/FPS to the preview, and auto-rescanned the USB board after stopping sync.

## 2.0.0

- **LumiFlow Studio V2**: redesigned Material 3 Expressive desktop interface with translucent frosted-glass surfaces, adaptive ambient backdrop, and Light / Dark themes.
- **LumiSpace 2D Spatial Studio**: interactive room editor for multi-bridge ESP-NOW, WLED (DDP), Govee LAN, E1.31, Art-Net, and USB ESP32 lights with automatic `[from, to]` ring-arc mapping, per-lamp tuning, IDENTIFY blink, and Home Assistant MQTT export.
- **Native Desktop Integration**: direct Tauri v2 IPC bridge for real-time screen capture, hardware USB ESP32-S2 ROM bootloader flashing, Wi-Fi / MQTT board provisioning, system tray control, and in-app AppImage / Windows self-updates.
- **Performance**: hardware-accelerated Canvas LED ring & halo renderer with idle pause and delta-skipped redraws.
- **New V2 Emblem**: chromatic ring vector icon bundled for Linux AppImage, desktop menu entries, and Windows installers.
