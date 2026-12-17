# Firmware changelog

The firmware has its own version, independent from the desktop app's. Tags: `firmware-vX.Y.Z`.

## 0.5.3
- Activation explicite de `board_build.arduino.memory_type = qio_qspi` pour initialiser la PSRAM 2 Mo de la LOLIN S2 Mini (`ESP32-S2FN4R2`), + allocation paresseuse de `fadeFrom`/`ddpBuf` et `MAX_LEDS=400` sur le build Matter pour libérer ~9 Ko de DRAM interne supplémentaires (même sur variantes sans PSRAM).
- Appel officiel `Matter.selectNetwork(MATTER_NETWORK_WIFI, true)` avant `matterLight->begin()`.

## 0.5.2
- Correction du démarrage Matter sur ESP32-S2 (`lolin_s2_mini`) : ajout des flags linker `--wrap` officiels (`esp_matter_mem_calloc/realloc/free`) pour placer le modèle de données Matter dans la PSRAM de 2 Mo, déplacement des buffers LED/DDP/parser en PSRAM, et ordre d'initialisation `matterLight->begin()` avant les métadonnées d'identité.

## 0.5.1
- Ambilight Wi-Fi sans câble via UDP DDP (port 4048, compatible nativement avec le pilote Wi-Fi DDP / WLED de LumiFlow Studio), jusqu'à 60 FPS en parallèle de Matter (Google Home) et MQTT.
- Désactivation du mode veille modem Wi-Fi (`WiFi.setSleep(false)`) pour une latence minimale en Ambilight Wi-Fi et une réactivité instantanée sous Google Home.
- Priorité automatique : Ambilight USB > Ambilight Wi-Fi (DDP) > Google Home (Matter) / MQTT.

## 0.5.0

- **100% local Matter Color Light (`lamp_s2mini`)**: built with Arduino-ESP32 v3 (`pioarduino`) and `huge_app.csv` to expose the strip natively over local Wi-Fi as a Matter Extended Color Light (ON/OFF, brightness, RGB color) for Google Home, Apple Home, and Alexa — zero cloud, zero telemetry. USB Ambilight always retains priority when active.
- Extended `LF` info JSON with `matter`, `matter_paired`, `matter_code`, and `matter_qr` (`MT:...`), and added command `CMD_MATTER_RESET` (8) to decommission Matter fabrics.

## 0.4.1

- Home Assistant: a second entity on the same device, **Synchro Ambilight** (binary sensor,
  `lumiflow/<device>/sync`, retained), on while the USB screen sync is running. Dashboards can
  show which lights follow the screen.
- The info line tells whether the screen sync is running (`sync`) and which network settings are
  stored (`has_ssid`, `has_wifi_pass`, `has_mqtt_host`, `has_mqtt_user`, `has_mqtt_pass`), never
  their values. Lumiflow uses it to say exactly what is missing.

## 0.4.0

- New role: **radio lamp**. Paired with a Lumiflow bridge (hold the BOOT button 3 s, or command
  PAIR), the lamp leaves Wi-Fi and listens to the bridge over ESP-NOW: screen sync frames, and
  Home Assistant commands with smooth transitions. It goes back to its normal state 2 s after the
  sync stops. USB still has priority when a PC is plugged in.
- New firmware: **bridge** (WT32-ETH01, Olimex ESP32-POE). Ethernet in, ESP-NOW out; one Home
  Assistant light per lamp (MQTT discovery), entertainment areas, setup page on its IP address
  protected by a password (open only for 10 minutes after power-up until one is set).
- New board: ESP32-C3 SuperMini (`lamp_c3`).
- Commands PAIR (6) and UNPAIR (7), setting `segments` (6). Bridge protocol in `protocol.md`.
- MQTT topics now start with `lumiflow/` (`lumiflow/<device>/…`, `lumiflow/bridge/<id>/…`).

## 0.3.1

- Require username and password for MQTT broker connections; keep them in the board's NVS and never publish them.
- Give each board a MAC-based MQTT client ID and Home Assistant discovery identity; publish retained online/offline availability.
- Extend the USB setup utility with hidden password prompts and reconnects after configuration restarts.

## 0.2.1

- The board's own LED (GPIO 15 on the S2 Mini) blinks three times at power-up, then flashes
  briefly every two seconds. It shows the board has power, even with no PC: a safe way to check
  a power supply and its polarity through the board's protection diode.

## 0.2.0

- New command BOOTLOADER: the lamp restarts into the chip's built-in loader, so that Lumiflow
  can update it without touching the board's buttons.
- The build now also produces one file to flash at address 0, `lumiflow-lamp-s2mini.bin`.

## 0.1.0

First version. Role: lamp over USB, on the LOLIN S2 Mini.

- Shows AWA color frames (HyperSerialESP32 compatible), up to 1000 LEDs; adapts to the number
  of LEDs it receives.
- Power budget: dims the picture when it would draw more than `max_ma` (default 2000 mA).
- Fades to black after 5 s without a frame (PC asleep, app closed, cable unplugged).
- Settings kept in flash and changed with control frames: data pin, color order, power budget,
  idle delay. Protocol version 1.
