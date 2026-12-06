# LumiFlow Studio

Ambient screen lighting & **LumiSpace** spatial multi-bridge studio for Linux and Windows.

- **Real-time screen sync** (PipeWire / Wayland & X11 on Linux) over ESP-NOW bridges (`WT32-ETH01`), WLED (DDP), Govee LAN, E1.31, Art-Net, and USB ESP32-S2 strips.
- **LumiSpace 2D editor** to position lamps around the screen and export `lumiflow/bridge/<id>/entertainment` MQTT layouts.
- **Built-in ESP32-S2 USB flasher** (SLIP ROM bootloader) and in-app software updates (`.AppImage` / `-setup.exe`).

## Releases & Installers

Every new version in `app/src-tauri/tauri.conf.json` pushed to `main` automatically builds and publishes:
- Linux: `.AppImage`, `.deb`, `.rpm` (with bundled ESP32-S2 lamp firmware)
- Windows: `.msi`, `-setup.exe`

## Local Development

```bash
# Run the Studio UI in a browser
npm install
npm run dev

# Build the production UI bundle (consumed by Tauri at ../../dist)
npm run build

# Run Rust core unit tests
cargo test -p lumiflow-core
```
