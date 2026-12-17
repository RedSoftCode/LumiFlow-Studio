// Lumiflow lamp firmware: USB Ambilight (AWA), Home Assistant over Wi-Fi/MQTT, or radio lamp
// paired with a Lumiflow bridge (ESP-NOW). See protocol.md.
#include <Arduino.h>
#include <Adafruit_NeoPixel.h>
#include <Preferences.h>
#ifdef LF_MATTER
#include <Network.h>
#endif
#include <WiFi.h>
#include <WiFiUdp.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#ifndef LF_MATTER
#include <esp_now.h>
#include <esp_wifi.h>
#endif
#include <esp_idf_version.h>
#include <esp_heap_caps.h>
#if ESP_IDF_VERSION_MAJOR >= 5
#include <esp_chip_info.h>
#else
#include <esp_system.h>
#endif
#include <new>

#ifdef LF_MATTER
#include <Matter.h>
#endif

#include "lf_power.h"
#include "lf_protocol.h"
#include "lf_radio.h"
#include "version.h"

#if CONFIG_TINYUSB_ENABLED
#include "esp32-hal-tinyusb.h" // usb_persist_restart()
#endif

#ifndef LF_BOARD
#define LF_BOARD "unknown"
#endif
#ifndef LF_DEFAULT_PIN
#define LF_DEFAULT_PIN 16
#endif
#ifndef LF_STATUS_LED
#define LF_STATUS_LED -1
#endif
#ifndef LF_BUTTON
#define LF_BUTTON -1 // hold 3 s: look for a bridge (pairing)
#endif

namespace R = lf::radio;

struct Order {
  const char *name;
  neoPixelType type;
};
static const Order ORDERS[] = {
  {"GRB", NEO_GRB}, {"RGB", NEO_RGB}, {"BRG", NEO_BRG},
  {"RBG", NEO_RBG}, {"GBR", NEO_GBR}, {"BGR", NEO_BGR},
};
static const uint8_t ORDER_COUNT = sizeof(ORDERS) / sizeof(ORDERS[0]);

struct Config {
  uint16_t leds;
  uint8_t pin;
  uint8_t order;
  uint16_t maxMa;
  uint16_t idleMs;
  uint16_t mqttPort;
  uint8_t segments;
};
static const Config DEFAULTS = {60, LF_DEFAULT_PIN, 0, 2000, 5000, 1883, 1};

static Config cfg = DEFAULTS;
static String wifiSsid, wifiPass, mqttHost, mqttUser, mqttPass;

static Preferences prefs;
static Adafruit_NeoPixel *strip = nullptr;
static lf::Parser *parser = nullptr;
static WiFiClient espClient;
static PubSubClient mqtt(espClient);

static uint8_t *shown = nullptr;
static bool lit = false;
static uint32_t lastFrame = 0, lastDdpFrame = 0, lastFade = 0, lastMqttTry = 0;
static bool ledsDirty = false;
static uint32_t ledsDirtySince = 0;
static bool statusLed = false;

// Ambilight Wi-Fi temps réel (UDP DDP port 4048, 100 % local, même protocole que WLED)
static const uint16_t DDP_PORT = 4048;
static const size_t DDP_BUF_SIZE = 1500;
static WiFiUDP *ddpUdp = nullptr;
static uint8_t *ddpBuf = nullptr;
static bool ddpStarted = false;
static uint32_t ddpMaxByte = 0;

// État Home Assistant / Matter (utilisé quand l'Ambilight USB est inactif)
static bool haState = false;
static uint8_t haBrightness = 180;
static uint8_t haR = 255, haG = 180, haB = 80;

#if defined(LF_MATTER) && defined(CONFIG_ESP_MATTER_ENABLE_DATA_MODEL)
// 100% local Matter Color Light (Google Home / Apple Home / Alexa over local Wi-Fi)
static MatterColorLight *matterLight = nullptr;
static bool matterStarted = false;
static bool matterAttempted = false;
static uint8_t matterStage = 0; // 0=waiting Wi-Fi, 1=light.begin failed, 2=Matter.begin failed, 3=started
static uint32_t matterWifiUpAt = 0;
static volatile bool matterDirty = false;
static volatile bool matterOn = false;
static volatile uint8_t matterR = 255, matterG = 180, matterB = 80;

static bool onMatterChange(bool state, espHsvColor_t colorHSV) {
  espRgbColor_t rgb = espHsvColorToRgbColor(colorHSV);
  matterOn = state;
  matterR = rgb.r;
  matterG = rgb.g;
  matterB = rgb.b;
  matterDirty = true;
  return true;
}

static String matterQrPayload() {
  if (!matterStarted) return "";
  String url = Matter.getOnboardingQRCodeUrl();
  int idx = url.indexOf("data=");
  String raw = idx >= 0 ? url.substring(idx + 5) : url;
  int amp = raw.indexOf('&');
  if (amp >= 0) raw = raw.substring(0, amp);
  // Decode %XX sequences (e.g. MT%3A... -> MT:...)
  String out;
  out.reserve(raw.length());
  for (size_t i = 0; i < raw.length(); i++) {
    if (raw[i] == '%' && i + 2 < raw.length()) {
      auto hex = [](char c) -> int {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'A' && c <= 'F') return 10 + c - 'A';
        if (c >= 'a' && c <= 'f') return 10 + c - 'a';
        return -1;
      };
      int hi = hex(raw[i + 1]);
      int lo = hex(raw[i + 2]);
      if (hi >= 0 && lo >= 0) {
        out += char((hi << 4) | lo);
        i += 2;
        continue;
      }
    }
    out += raw[i];
  }
  return out;
}
#endif

// Radio lamp (paired with a bridge)
static bool paired = false, pairing = false;
static uint8_t bridgeMac[6] = {};
static uint8_t lampId = 0, radioChannel = 1;
static uint32_t pairUntil = 0, pairHop = 0, lastStream = 0, lastStateSent = 0;
static uint8_t pairChannel = 1;
static bool radioStreaming = false, stateDirty = false;
static uint32_t buttonSince = 0;
struct RxPacket {
  uint8_t mac[6];
  uint8_t len;
  uint8_t data[R::MAX_PACKET];
};
static QueueHandle_t rxQueue = nullptr;

// Fade between two pictures (Home Assistant transitions)
static uint8_t *fadeFrom = nullptr;
static uint8_t fadeTo[3];
static uint32_t fadeStart = 0, fadeMs = 0;
static bool fading = false;

static String deviceId() {
  String mac = WiFi.macAddress();
  mac.replace(":", "");
  mac.toLowerCase();
  return "lumiflow_" + mac;
}
static String baseTopic() { return "lumiflow/" + deviceId(); }
static String discoveryTopic() { return "homeassistant/light/" + deviceId() + "/config"; }
static String syncDiscoveryTopic() { return "homeassistant/binary_sensor/" + deviceId() + "_sync/config"; }

static bool isUsbActive() {
  if (lastFrame == 0) return false;
  uint32_t timeout = cfg.idleMs ? cfg.idleMs : 3000;
  return (millis() - lastFrame) < timeout;
}

static bool isDdpActive() {
  if (lastDdpFrame == 0) return false;
  uint32_t timeout = cfg.idleMs ? cfg.idleMs : 3000;
  return (millis() - lastDdpFrame) < timeout;
}

static bool isSyncActive() {
  return isUsbActive() || isDdpActive();
}

static void statusTick() {
  if (!statusLed) return;
  digitalWrite(LF_STATUS_LED, millis() % 2000 < 60 ? HIGH : LOW);
}

static bool pinUsable(uint16_t pin) {
  #if CONFIG_IDF_TARGET_ESP32S2
  return (pin >= 1 && pin <= 18) || pin == 21 || (pin >= 33 && pin <= 40);
  #else
  return pin <= 48;
  #endif
}

static void loadConfig() {
  prefs.begin("lumiflow", false);
  cfg.leds = prefs.getUShort("leds", DEFAULTS.leds);
  cfg.pin = prefs.getUChar("pin", DEFAULTS.pin);
  cfg.order = prefs.getUChar("order", DEFAULTS.order);
  cfg.maxMa = prefs.getUShort("max_ma", DEFAULTS.maxMa);
  cfg.idleMs = prefs.getUShort("idle_ms", DEFAULTS.idleMs);
  cfg.mqttPort = prefs.getUShort("mqtt_port", DEFAULTS.mqttPort);
  cfg.segments = prefs.getUChar("segments", DEFAULTS.segments);
  if (cfg.segments < 1 || cfg.segments > R::MAX_SEGMENTS) cfg.segments = 1;
  paired = prefs.getBytes("br_mac", bridgeMac, 6) == 6;
  lampId = prefs.getUChar("lamp_id", 0);
  radioChannel = prefs.getUChar("channel", 1);
  if (!lampId || radioChannel < 1 || radioChannel > 13) paired = false;
  wifiSsid = prefs.getString("wifi_ssid", "");
  wifiPass = prefs.getString("wifi_pass", "");
  mqttHost = prefs.getString("mqtt_host", "");
  mqttUser = prefs.getString("mqtt_user", "");
  mqttPass = prefs.getString("mqtt_pass", "");
  if (cfg.leds < 1 || cfg.leds > lf::MAX_LEDS) cfg.leds = DEFAULTS.leds;
  if (!pinUsable(cfg.pin)) cfg.pin = DEFAULTS.pin;
  if (cfg.order >= ORDER_COUNT) cfg.order = DEFAULTS.order;
  if (cfg.mqttPort == 0) cfg.mqttPort = DEFAULTS.mqttPort;
}

static void sendInfo() {
  String ip = WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "";
  bool mEnabled = false;
  bool mPaired = false;
  uint8_t mStage = 0;
  String mCode;
  String mQr;
  #if defined(LF_MATTER) && defined(CONFIG_ESP_MATTER_ENABLE_DATA_MODEL)
  mEnabled = matterStarted;
  mStage = matterStage;
  if (matterStarted) {
    mPaired = Matter.isDeviceCommissioned();
    if (!mPaired) {
      mCode = Matter.getManualPairingCode();
      mQr = matterQrPayload();
    }
  }
  #endif
  uint32_t heapInt = heap_caps_get_free_size(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  uint32_t maxBlk = heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  uint32_t heapPsram = heap_caps_get_free_size(MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  esp_chip_info_t ci = {};
  esp_chip_info(&ci);
  #ifdef CHIP_FEATURE_EMB_PSRAM
  bool embPsram = (ci.features & CHIP_FEATURE_EMB_PSRAM) != 0;
  #else
  bool embPsram = false;
  #endif
  Serial.printf(
    "LF {\"role\":\"lamp\",\"fw\":\"%s\",\"proto\":%d,\"board\":\"%s\",\"leds\":%u,"
    "\"pin\":%u,\"order\":\"%s\",\"max_ma\":%u,\"idle_ms\":%u,\"dropped\":%lu,"
    "\"wifi\":%s,\"mqtt\":%s,\"ip\":\"%s\",\"segments\":%u,\"paired\":%s,\"pairing\":%s,"
    "\"lamp_id\":%u,\"channel\":%u,\"sync\":%s,\"has_ssid\":%s,\"has_wifi_pass\":%s,"
    "\"has_mqtt_host\":%s,\"has_mqtt_user\":%s,\"has_mqtt_pass\":%s,"
    "\"matter\":%s,\"matter_paired\":%s,\"matter_stage\":%u,\"heap_int\":%lu,\"max_blk\":%lu,\"psram\":%lu,\"emb_psram\":%s,"
    "\"matter_code\":\"%s\",\"matter_qr\":\"%s\"}\n",
    LF_FW_VERSION, LF_PROTO_VERSION, LF_BOARD, (unsigned)cfg.leds, (unsigned)cfg.pin,
                ORDERS[cfg.order].name, (unsigned)cfg.maxMa, (unsigned)cfg.idleMs,
                (unsigned long)(parser ? parser->dropped() : 0), WiFi.status() == WL_CONNECTED ? "true" : "false",
                mqtt.connected() ? "true" : "false", ip.c_str(), (unsigned)cfg.segments,
                paired ? "true" : "false", pairing ? "true" : "false", (unsigned)lampId,
                (unsigned)radioChannel, isSyncActive() ? "true" : "false",
                wifiSsid.isEmpty() ? "false" : "true", wifiPass.isEmpty() ? "false" : "true",
                mqttHost.isEmpty() ? "false" : "true", mqttUser.isEmpty() ? "false" : "true",
                mqttPass.isEmpty() ? "false" : "true",
                mEnabled ? "true" : "false", mPaired ? "true" : "false",
                (unsigned)mStage, (unsigned long)heapInt, (unsigned long)maxBlk, (unsigned long)heapPsram,
                embPsram ? "true" : "false",
                mCode.c_str(), mQr.c_str());
}

static void sendError(const char *what) { Serial.printf("LF {\"error\":\"%s\"}\n", what); }

static void restartSoon() {
  Serial.flush();
  delay(200);
  ESP.restart();
}

static void push(uint16_t n) {
  for (uint16_t i = 0; i < n; i++) {
    const uint8_t *p = shown + i * 3;
    strip->setPixelColor(i, p[0], p[1], p[2]);
  }
  strip->show();
}

static void applyHaLight() {
  uint16_t n = strip->numPixels();
  if (!haState) {
    memset(shown, 0, size_t(n) * 3);
    push(n);
    lit = false;
    return;
  }
  uint8_t r = uint16_t(haR) * haBrightness / 255;
  uint8_t g = uint16_t(haG) * haBrightness / 255;
  uint8_t b = uint16_t(haB) * haBrightness / 255;
  for (uint16_t i = 0; i < n; i++) {
    shown[i * 3] = r;
    shown[i * 3 + 1] = g;
    shown[i * 3 + 2] = b;
  }
  lf::limitCurrent(shown, n, cfg.maxMa);
  push(n);
  lit = true;
}

// Same as applyHaLight, but fades from what the LEDs show now.
static void *allocPreferPsram(size_t sz);

static void fadeToHa(uint32_t ms) {
  if (ms == 0 || !strip) return applyHaLight();
  if (!fadeFrom) fadeFrom = static_cast<uint8_t *>(allocPreferPsram(lf::MAX_LEDS * 3));
  if (!fadeFrom) return applyHaLight();
  uint16_t n = strip->numPixels();
  memcpy(fadeFrom, shown, size_t(n) * 3);
  if (haState) {
    fadeTo[0] = uint16_t(haR) * haBrightness / 255;
    fadeTo[1] = uint16_t(haG) * haBrightness / 255;
    fadeTo[2] = uint16_t(haB) * haBrightness / 255;
  } else {
    fadeTo[0] = fadeTo[1] = fadeTo[2] = 0;
  }
  fadeStart = millis();
  fadeMs = ms;
  fading = true;
}

static void fadeTick() {
  if (!fading) return;
  uint32_t el = millis() - fadeStart;
  if (el >= fadeMs) {
    fading = false;
    applyHaLight();
    return;
  }
  static uint32_t last = 0;
  if (millis() - last < 15) return;
  last = millis();
  uint16_t n = strip->numPixels();
  uint32_t k = el * 256 / fadeMs; // 0-255
  for (size_t i = 0; i < size_t(n) * 3; i++) {
    int a = fadeFrom[i], b = fadeTo[i % 3];
    shown[i] = uint8_t(a + (b - a) * int(k) / 256);
  }
  lf::limitCurrent(shown, n, cfg.maxMa);
  push(n);
  lit = true;
}

static void publishHaState() {
  if (!mqtt.connected()) return;
  JsonDocument doc;
  String stateTopic = baseTopic() + "/state";
  doc["state"] = haState ? "ON" : "OFF";
  doc["brightness"] = haBrightness;
  doc["color_mode"] = "rgb";
  JsonObject color = doc["color"].to<JsonObject>();
  color["r"] = haR;
  color["g"] = haG;
  color["b"] = haB;

  char buf[256];
  serializeJson(doc, buf);
  mqtt.publish(stateTopic.c_str(), buf, true);
}

// Tells Home Assistant whether the screen sync (USB Ambilight) is running.
static void publishSync(bool on) {
  if (!mqtt.connected()) return;
  mqtt.publish((baseTopic() + "/sync").c_str(), on ? "ON" : "OFF", true);
}

static void publishSyncDiscovery(const String &displayName) {
  JsonDocument doc;
  String id = deviceId();
  String base = baseTopic();
  doc["name"] = "Synchro Ambilight";
  doc["unique_id"] = id + "_sync";
  doc["state_topic"] = base + "/sync";
  doc["payload_on"] = "ON";
  doc["payload_off"] = "OFF";
  doc["device_class"] = "running";
  doc["icon"] = "mdi:television-ambient-light";
  doc["availability_topic"] = base + "/availability";
  doc["payload_available"] = "online";
  doc["payload_not_available"] = "offline";
  JsonObject dev = doc["device"].to<JsonObject>();
  dev["identifiers"][0] = id; // same device as the light
  dev["name"] = displayName;
  char buf[640];
  serializeJson(doc, buf);
  mqtt.publish(syncDiscoveryTopic().c_str(), buf, true);
}

static void publishHaDiscovery() {
  JsonDocument doc;
  String id = deviceId();
  String base = baseTopic();
  String configTopic = discoveryTopic();
  String setTopic = base + "/set";
  String stateTopic = base + "/state";
  String availabilityTopic = base + "/availability";
  String displayName = "Bande LED " + id.substring(id.length() - 4);
  doc["name"] = displayName;
  doc["unique_id"] = id;
  doc["schema"] = "json";
  doc["state_topic"] = stateTopic;
  doc["command_topic"] = setTopic;
  doc["availability_topic"] = availabilityTopic;
  doc["payload_available"] = "online";
  doc["payload_not_available"] = "offline";
  doc["brightness"] = true;
  JsonArray modes = doc["supported_color_modes"].to<JsonArray>();
  modes.add("rgb");

  JsonObject dev = doc["device"].to<JsonObject>();
  dev["identifiers"][0] = id;
  dev["name"] = displayName;
  dev["manufacturer"] = "LumiFlow";
  dev["model"] = LF_BOARD;
  dev["sw_version"] = LF_FW_VERSION;

  char buf[768];
  serializeJson(doc, buf);
  mqtt.publish(configTopic.c_str(), buf, true);
  publishSyncDiscovery(displayName);
}

static void mqttCallback(char *topic, byte *payload, unsigned int length) {
  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) return;

  if (doc["state"].is<const char *>()) {
    haState = (strcmp(doc["state"], "ON") == 0);
  }
  if (doc["brightness"].is<int>()) {
    haBrightness = doc["brightness"];
  }
  if (doc["color"].is<JsonObject>()) {
    haR = doc["color"]["r"] | haR;
    haG = doc["color"]["g"] | haG;
    haB = doc["color"]["b"] | haB;
  }

  if (!isSyncActive()) applyHaLight();
  publishHaState();
}

static void startNetwork() {
  if (paired || wifiSsid.isEmpty()) return; // a radio lamp talks to its bridge only
  WiFi.mode(WIFI_STA);
  #if defined(LF_MATTER) && CONFIG_LWIP_IPV6
  WiFi.enableIPv6(true);
  #endif
  WiFi.begin(wifiSsid.c_str(), wifiPass.c_str());
  WiFi.setSleep(false); // faible latence pour Ambilight Wi-Fi (DDP) et Matter
  if (!mqttHost.isEmpty()) {
    mqtt.setServer(mqttHost.c_str(), cfg.mqttPort);
    mqtt.setBufferSize(1024);
    mqtt.setSocketTimeout(1);
    mqtt.setCallback(mqttCallback);
  }
}

static void ddpTick() {
  if (paired || pairing || wifiSsid.isEmpty()) return;
  if (WiFi.status() != WL_CONNECTED) return;
  #if defined(LF_MATTER) && defined(CONFIG_ESP_MATTER_ENABLE_DATA_MODEL)
  if (!matterAttempted) return; // Laisser Matter démarrer en priorité avec toute la DRAM interne
  #endif
  if (!ddpStarted) {
    if (!ddpBuf) ddpBuf = static_cast<uint8_t *>(allocPreferPsram(DDP_BUF_SIZE));
    if (!ddpUdp) ddpUdp = new WiFiUDP();
    if (ddpUdp->begin(DDP_PORT)) ddpStarted = true;
    else return;
  }
  if (!ddpBuf || !shown || !strip) return;
  for (int iter = 0; iter < 8; iter++) {
    int pktLen = ddpUdp->parsePacket();
    if (pktLen <= 0) break;
    int nread = ddpUdp->read(ddpBuf, DDP_BUF_SIZE);
    if (nread < 10) continue;
    // L'Ambilight USB garde toujours la priorité si branché et actif
    if (isUsbActive()) continue;
    uint8_t flags = ddpBuf[0];
    if ((flags & 0xC0) != 0x40) continue; // DDP v1
    uint32_t offset = (uint32_t(ddpBuf[4]) << 24) | (uint32_t(ddpBuf[5]) << 16) |
                      (uint32_t(ddpBuf[6]) << 8) | uint32_t(ddpBuf[7]);
    uint16_t dlen = (uint16_t(ddpBuf[8]) << 8) | uint16_t(ddpBuf[9]);
    size_t avail = size_t(nread - 10);
    if (dlen > avail) dlen = uint16_t(avail);
    const size_t maxBytes = size_t(lf::MAX_LEDS) * 3;
    if (offset < maxBytes && dlen > 0) {
      size_t copyLen = dlen;
      if (offset + copyLen > maxBytes) copyLen = maxBytes - offset;
      memcpy(shown + offset, ddpBuf + 10, copyLen);
      if (offset + copyLen > ddpMaxByte) ddpMaxByte = offset + copyLen;
    }
    if (flags & 0x01) { // bit PUSH : afficher la trame complète
      uint16_t n = uint16_t(ddpMaxByte / 3);
      ddpMaxByte = 0;
      if (n >= 1 && n <= lf::MAX_LEDS) {
        if (n != strip->numPixels()) {
          strip->clear();
          strip->show();
          strip->updateLength(n);
          cfg.leds = n;
          ledsDirty = true;
          ledsDirtySince = millis();
        }
        lf::limitCurrent(shown, n, cfg.maxMa);
        push(n);
        fading = false;
        lastDdpFrame = millis();
        lit = true;
      }
    }
  }
}

static void networkTick() {
  if (paired || pairing || wifiSsid.isEmpty() || mqttHost.isEmpty() || mqttUser.isEmpty() ||
      mqttPass.isEmpty())
    return;
  if (WiFi.status() != WL_CONNECTED) return;

  if (!mqtt.connected()) {
    // Ne tente jamais de reconnexion bloquante pendant que la synchro Ambilight tourne
    if (!isSyncActive() && millis() - lastMqttTry > 5000) {
      lastMqttTry = millis();
      String clientId = deviceId();
      String setTopic = baseTopic() + "/set";
      String availabilityTopic = baseTopic() + "/availability";
      if (mqtt.connect(clientId.c_str(), mqttUser.c_str(), mqttPass.c_str(), availabilityTopic.c_str(), 1, true, "offline")) {
        mqtt.subscribe(setTopic.c_str());
        mqtt.publish(availabilityTopic.c_str(), "online", true);
        publishHaDiscovery();
        publishHaState();
        publishSync(isSyncActive());
      }
    }
  } else {
    mqtt.loop();
  }
}

#if defined(LF_MATTER) && defined(CONFIG_ESP_MATTER_ENABLE_DATA_MODEL)
static void startMatterIfReady() {
  if (matterAttempted || paired || wifiSsid.isEmpty()) return;
  if (WiFi.status() != WL_CONNECTED) {
    matterWifiUpAt = 0;
    return;
  }
  // Laisser ~1.5 s après connexion Wi-Fi pour que l'adresse IPv6 link-local soit active
  if (matterWifiUpAt == 0) {
    matterWifiUpAt = millis();
    return;
  }
  if (millis() - matterWifiUpAt < 1500) return;
  matterAttempted = true;
  Matter.selectNetwork(MATTER_NETWORK_WIFI, true);
  if (!matterLight) matterLight = new MatterColorLight();
  if (!matterLight->begin(haState, {0, 254, 180})) {
    matterStage = 1;
    return;
  }
  matterLight->onChange(onMatterChange);
  Matter.setVendorName("LumiFlow");
  Matter.setProductName("LumiFlow LED Strip");
  Matter.setDeviceName("LumiFlow LED");
  Matter.begin();
  matterStarted = Matter.isStackStarted();
  matterStage = matterStarted ? 3 : 2;
}

static void matterTick() {
  startMatterIfReady();
  if (!matterDirty) return;
  matterDirty = false;
  haState = matterOn;
  haR = matterR;
  haG = matterG;
  haB = matterB;
  haBrightness = 255;
  if (!isSyncActive()) applyHaLight();
  publishHaState();
}
#endif

// ------------------------------------------------------------------ radio lamp
#ifndef LF_MATTER
#if ESP_IDF_VERSION_MAJOR >= 5
static void onRadio(const esp_now_recv_info_t *info, const uint8_t *data, int len) {
  if (!info || !rxQueue || len <= 0 || len > int(R::MAX_PACKET)) return;
  RxPacket p;
  memcpy(p.mac, info->src_addr, 6);
  p.len = uint8_t(len);
  memcpy(p.data, data, len);
  xQueueSend(rxQueue, &p, 0);
}
#else
static void onRadio(const uint8_t *mac, const uint8_t *data, int len) {
  if (!rxQueue || len <= 0 || len > int(R::MAX_PACKET)) return;
  RxPacket p;
  memcpy(p.mac, mac, 6);
  p.len = uint8_t(len);
  memcpy(p.data, data, len);
  xQueueSend(rxQueue, &p, 0);
}
#endif

static void addPeer(const uint8_t *mac) {
  if (esp_now_is_peer_exist(mac)) return;
  esp_now_peer_info_t p = {};
  memcpy(p.peer_addr, mac, 6);
  p.channel = 0;
  p.ifidx = WIFI_IF_STA;
  esp_now_add_peer(&p);
}

static void startRadio(uint8_t ch) {
  static bool up = false;
  if (!up) {
    rxQueue = xQueueCreate(8, sizeof(RxPacket));
    mqtt.disconnect();
    WiFi.disconnect();
    WiFi.mode(WIFI_STA);
    esp_wifi_set_ps(WIFI_PS_NONE);
    if (esp_now_init() != ESP_OK) return;
    esp_now_register_recv_cb(onRadio);
    static const uint8_t bc[6] = {0xff, 0xff, 0xff, 0xff, 0xff, 0xff};
    addPeer(bc);
    up = true;
  }
  esp_wifi_set_channel(ch, WIFI_SECOND_CHAN_NONE);
}

static void sendState() {
  if (!paired) return;
  uint8_t buf[16];
  R::State st = {uint8_t(haState), {haR, haG, haB}, haBrightness, 0, uint8_t(radioStreaming)};
  size_t n = R::buildState(buf, st);
  esp_now_send(bridgeMac, buf, n);
  lastStateSent = millis();
  stateDirty = false;
}

static void startPairing() {
  pairing = true;
  pairUntil = millis() + 120000;
  pairHop = 0;
  pairChannel = 1;
  startRadio(pairChannel);
}

static void blink(uint8_t r, uint8_t g, uint8_t b, int times) {
  uint16_t n = strip->numPixels();
  for (int k = 0; k < times; k++) {
    for (uint16_t i = 0; i < n; i++) strip->setPixelColor(i, r, g, b);
    strip->show();
    delay(180);
    strip->clear();
    strip->show();
    delay(180);
  }
  push(n); // back to what was shown
}

static void pairingTick() {
  if (!pairing) return;
  uint32_t now = millis();
  if (now > pairUntil) {
    pairing = false;
    if (paired) startRadio(radioChannel);
    else ESP.restart(); // back to the normal (USB / Wi-Fi) mode
    return;
  }
  // soft blue breathing while looking for a bridge
  if (!isUsbActive()) {
    uint16_t n = strip->numPixels();
    uint8_t v = uint8_t(20 + 60 * (0.5f + 0.5f * sinf(now / 400.0f)));
    for (uint16_t i = 0; i < n; i++) strip->setPixelColor(i, 0, v / 3, v);
    strip->show();
  }
  if (now - pairHop < 220) return;
  pairHop = now;
  pairChannel = pairChannel % 13 + 1;
  esp_wifi_set_channel(pairChannel, WIFI_SECOND_CHAN_NONE);
  uint8_t buf[32];
  R::Hello h = {};
  h.leds = strip->numPixels();
  h.segments = cfg.segments;
  strlcpy(h.fw, LF_FW_VERSION, sizeof h.fw);
  strlcpy(h.board, LF_BOARD, sizeof h.board);
  size_t len = R::buildHello(buf, h);
  static const uint8_t bc[6] = {0xff, 0xff, 0xff, 0xff, 0xff, 0xff};
  esp_now_send(bc, buf, len);
}

static void handleRadioPacket(const RxPacket &p) {
  uint8_t type = R::packetType(p.data, p.len);
  bool fromBridge = paired && memcmp(p.mac, bridgeMac, 6) == 0;

  if (type == R::T_WELCOME && (pairing || fromBridge)) {
    R::Welcome w;
    if (!R::parseWelcome(p.data, p.len, w)) return;
    bool fresh = !paired;
    memcpy(bridgeMac, p.mac, 6);
    lampId = w.lampId;
    radioChannel = w.channel;
    prefs.putBytes("br_mac", bridgeMac, 6);
    prefs.putUChar("lamp_id", lampId);
    prefs.putUChar("channel", radioChannel);
    paired = true;
    pairing = false;
    addPeer(bridgeMac);
    startRadio(radioChannel);
    if (fresh) blink(0, 120, 40, 2);
    else applyHaLight();
    sendState();
    return;
  }
  if (!fromBridge) return;

  switch (type) {
  case R::T_STREAM: {
    if (isUsbActive()) return; // a PC plugged in has priority
    const uint8_t *cols = nullptr;
    uint8_t n = R::findInStream(p.data, p.len, lampId, cols);
    if (!n) return;
    uint16_t leds = strip->numPixels();
    R::interpolate(cols, n, shown, leds);
    lf::limitCurrent(shown, leds, cfg.maxMa);
    push(leds);
    fading = false;
    lit = true;
    lastStream = millis();
    if (!radioStreaming) {
      radioStreaming = true;
      stateDirty = true;
    }
    break;
  }
  case R::T_SET: {
    R::Set s;
    if (!R::parseSet(p.data, p.len, s)) return;
    haState = s.on;
    haR = s.color.r;
    haG = s.color.g;
    haB = s.color.b;
    haBrightness = s.bri;
    radioStreaming = false;
    if (!isUsbActive()) fadeToHa(s.transitionMs);
    sendState();
    break;
  }
  case R::T_IDENTIFY:
    blink(255, 255, 255, 3);
    break;
  case R::T_FORGET:
    prefs.remove("br_mac");
    prefs.remove("lamp_id");
    restartSoon();
    break;
  }
}

static void radioTick() {
  if (!rxQueue) return;
  RxPacket p;
  while (xQueueReceive(rxQueue, &p, 0) == pdTRUE) handleRadioPacket(p);
  if (!paired || pairing) return;
  uint32_t now = millis();
  if (radioStreaming && now - lastStream > 2000) { // stream stopped: back to the normal state
    radioStreaming = false;
    stateDirty = true;
    if (!isUsbActive()) fadeToHa(600);
  }
  if (stateDirty || now - lastStateSent > 10000) sendState();
}

static void buttonTick() {
  if (LF_BUTTON < 0) return;
  if (digitalRead(LF_BUTTON) == LOW) {
    if (!buttonSince) buttonSince = millis();
    if (millis() - buttonSince > 3000 && !pairing) {
      startPairing();
      buttonSince = 0xffffffff; // wait for release
    }
  } else {
    buttonSince = 0;
  }
}
#else
static void startRadio(uint8_t) {}
static void addPeer(const uint8_t *) {}
static void startPairing() {}
static void pairingTick() {}
static void radioTick() {}
static void buttonTick() {}
#endif

static void showFrame() {
  uint16_t n = parser->leds();
  if (n != strip->numPixels()) {
    strip->clear();
    strip->show();
    strip->updateLength(n);
    cfg.leds = n;
    ledsDirty = true;
    ledsDirtySince = millis();
  }
  memcpy(shown, parser->rgb(), size_t(n) * 3);
  lf::limitCurrent(shown, n, cfg.maxMa);
  push(n);
  lastFrame = millis();
  lit = true;
}

static void handleControl() {
  const uint8_t *p = parser->payload();
  switch (parser->cmd()) {
    case lf::CMD_HELLO:
      sendInfo();
      break;
    case lf::CMD_SET: {
      if (parser->payloadLen() != 3) return sendError("bad length");
      uint16_t value = uint16_t(p[1]) | (uint16_t(p[2]) << 8);
      bool restart = false;
      switch (p[0]) {
        case lf::KEY_PIN:
          if (!pinUsable(value)) return sendError("pin not usable on this board");
          restart = value != cfg.pin;
        cfg.pin = uint8_t(value);
        prefs.putUChar("pin", cfg.pin);
        break;
        case lf::KEY_ORDER:
          if (value >= ORDER_COUNT) return sendError("unknown color order");
          restart = value != cfg.order;
        cfg.order = uint8_t(value);
        prefs.putUChar("order", cfg.order);
        break;
        case lf::KEY_MAX_MA:
          cfg.maxMa = value;
          prefs.putUShort("max_ma", cfg.maxMa);
          if (!isSyncActive() && haState) applyHaLight();
          break;
        case lf::KEY_IDLE_MS:
          cfg.idleMs = value;
          prefs.putUShort("idle_ms", cfg.idleMs);
          break;
        case lf::KEY_SEGMENTS:
          if (value < 1 || value > R::MAX_SEGMENTS) return sendError("segments: 1-32");
          cfg.segments = uint8_t(value);
          prefs.putUChar("segments", cfg.segments);
          break;
        case lf::KEY_MQTT_PORT:
          cfg.mqttPort = value ? value : 1883;
          prefs.putUShort("mqtt_port", cfg.mqttPort);
          restart = true;
          break;
        default:
          return sendError("unknown setting");
      }
      sendInfo();
      if (restart) restartSoon();
      break;
    }
        case lf::CMD_SET_STR: {
          if (parser->payloadLen() < 1) return sendError("bad length");
          String val;
          for (uint8_t i = 1; i < parser->payloadLen(); i++) val += char(p[i]);
          switch (p[0]) {
            case lf::KEY_WIFI_SSID:
              wifiSsid = val;
              prefs.putString("wifi_ssid", wifiSsid);
              break;
            case lf::KEY_WIFI_PASS:
              wifiPass = val;
              prefs.putString("wifi_pass", wifiPass);
              break;
            case lf::KEY_MQTT_HOST:
              mqttHost = val;
              prefs.putString("mqtt_host", mqttHost);
              break;
            case lf::KEY_MQTT_USER:
              mqttUser = val;
              prefs.putString("mqtt_user", mqttUser);
              break;
            case lf::KEY_MQTT_PASS:
              mqttPass = val;
              prefs.putString("mqtt_pass", mqttPass);
              break;
            default:
              return sendError("unknown string setting");
          }
          sendInfo();
          restartSoon();
          break;
        }
            case lf::CMD_PAIR:
              #ifndef LF_MATTER
              sendInfo();
              startPairing();
              #else
              sendError("radio pairing disabled on Matter firmware");
              #endif
              break;
            case lf::CMD_UNPAIR:
              prefs.remove("br_mac");
              prefs.remove("lamp_id");
              paired = false;
              sendInfo();
              restartSoon();
              break;
            case lf::CMD_MATTER_RESET:
              #if defined(LF_MATTER) && defined(CONFIG_ESP_MATTER_ENABLE_DATA_MODEL)
              if (matterStarted) {
                Matter.decommission();
              }
              sendInfo();
              restartSoon();
              #else
              sendError("matter not supported on this board");
              #endif
              break;
            case lf::CMD_RESET:
              prefs.clear();
              cfg = DEFAULTS;
              sendInfo();
              restartSoon();
              break;
            case lf::CMD_BOOTLOADER:
              #if CONFIG_TINYUSB_ENABLED
              sendInfo();
              strip->clear();
              strip->show();
              Serial.flush();
              delay(200);
              usb_persist_restart(RESTART_BOOTLOADER);
              #else
              sendError("not supported on this board");
              #endif
              break;
            default:
              sendError("unknown command");
  }
}

static void idleTick() {
  if (!lit || cfg.idleMs == 0 || haState || radioStreaming || fading || pairing || isSyncActive()) return;
  uint32_t now = millis();
  if (now - lastFade < 20) return;
  lastFade = now;
  uint16_t n = strip->numPixels();
  bool any = false;
  for (size_t i = 0; i < size_t(n) * 3; i++) {
    shown[i] = uint8_t(shown[i] * 7 / 8);
    any = any || shown[i];
  }
  push(n);
  lit = any;
}

static void *allocPreferPsram(size_t sz) {
  #if defined(BOARD_HAS_PSRAM) || defined(CONFIG_SPIRAM)
  void *p = heap_caps_calloc(1, sz, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (p) return p;
  #endif
  return calloc(1, sz);
}

void setup() {
  Serial.setRxBufferSize(1024);
  Serial.begin(2000000);
  shown = static_cast<uint8_t *>(allocPreferPsram(lf::MAX_LEDS * 3));
  void *parserMem = allocPreferPsram(sizeof(lf::Parser));
  parser = parserMem ? new (parserMem) lf::Parser() : new lf::Parser();
  loadConfig();
  strip = new Adafruit_NeoPixel(cfg.leds, cfg.pin, ORDERS[cfg.order].type + NEO_KHZ800);
  strip->begin();
  strip->clear();
  strip->show();
  statusLed = LF_STATUS_LED >= 0 && LF_STATUS_LED != cfg.pin;
  if (statusLed) {
    pinMode(LF_STATUS_LED, OUTPUT);
    for (int i = 0; i < 3; i++) {
      digitalWrite(LF_STATUS_LED, HIGH);
      delay(120);
      digitalWrite(LF_STATUS_LED, LOW);
      delay(120);
    }
  }
  if (LF_BUTTON >= 0) pinMode(LF_BUTTON, INPUT_PULLUP);
  if (paired) {
    startRadio(radioChannel);
    addPeer(bridgeMac);
    stateDirty = true;
  }
  startNetwork();
}

void loop() {
  bool busy = false;
  while (Serial.available() > 0) {
    int b = Serial.read();
    if (b < 0) break;
    busy = true;
    switch (parser->feed(uint8_t(b))) {
      case lf::Event::Frame:
        showFrame();
        break;
      case lf::Event::Control:
        handleControl();
        break;
      default:
        break;
    }
  }

  static bool wasSyncActive = false;
  bool syncNow = isSyncActive();
  if (wasSyncActive && !syncNow && haState) {
    applyHaLight(); // Restaure l'état Home Assistant / Matter quand l'Ambilight s'arrête
  }
  if (syncNow != wasSyncActive) publishSync(syncNow); // badge « Ambilight » côté domotique
  wasSyncActive = syncNow;

  idleTick();
  fadeTick();
  radioTick();
  pairingTick();
  buttonTick();
  ddpTick();
  networkTick();
  #if defined(LF_MATTER) && defined(CONFIG_ESP_MATTER_ENABLE_DATA_MODEL)
  matterTick();
  #endif
  statusTick();

  if (ledsDirty && millis() - ledsDirtySince > 3000) {
    prefs.putUShort("leds", cfg.leds);
    ledsDirty = false;
  }
  if (!busy) delay(1);
}
