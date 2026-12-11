import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Download,
  RefreshCw,
  Usb,
} from 'lucide-react';
import { BridgeDevice, Lang } from '../types/lumiflow';
import { isTauriDesktop, tauriBridge } from '../bridge/tauri';

type BoardKind = 'lamp' | 'new' | 'other' | 'none';

interface FirmwareFlasherPanelProps {
  lang: Lang;
  running: boolean;
  isSerialDriver: boolean;
  activePort?: string;
  onUseUsbPort?: (port: string, leds?: number) => void;
  onStopSync: () => void;
  bridges: BridgeDevice[];
  onBridgeFirmwareUpdated: (bridgeId: string, newFw: string) => void;
}

const DEFAULT_LAMP_FW = '0.4.2';
const DEFAULT_BRIDGE_FW = '0.4.3';

export const FirmwareFlasherPanel: React.FC<FirmwareFlasherPanelProps> = ({
  lang,
  running,
  isSerialDriver,
  activePort = '',
  onUseUsbPort,
  onStopSync,
  bridges,
  onBridgeFirmwareUpdated,
}) => {
  const desktopMode = isTauriDesktop();

  const [boardKind, setBoardKind] = useState<BoardKind>(desktopMode ? 'none' : 'lamp');
  const [boardFw, setBoardFw] = useState<string>(desktopMode ? '' : '0.4.1');
  const [boardPort, setBoardPort] = useState<string>(desktopMode ? '' : '/dev/ttyACM0');
  const [bundledFw, setBundledFw] = useState<string | null>(DEFAULT_LAMP_FW);
  const [desktopBusy, setDesktopBusy] = useState<boolean>(false);
  const [desktopUpdateAvailable, setDesktopUpdateAvailable] = useState<boolean>(false);

  const [scanning, setScanning] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [flashPct, setFlashPct] = useState(0);
  const [flashStage, setFlashStage] = useState<string>('');
  const [flashDoneMsg, setFlashDoneMsg] = useState<string | null>(null);
  const [flashErrorMsg, setFlashErrorMsg] = useState<string | null>(null);

  // Per-bridge OTA update progress
  const [updatingBridgeId, setUpdatingBridgeId] = useState<string | null>(null);
  const [bridgePct, setBridgePct] = useState(0);

  const usbBusy = (desktopMode ? desktopBusy : running && isSerialDriver) && !flashing;
  const activeBundledFw = bundledFw || DEFAULT_LAMP_FW;
  const needsUpdate = desktopMode
    ? boardKind === 'lamp' && desktopUpdateAvailable
    : boardKind === 'lamp' && boardFw !== activeBundledFw;

  const scanDesktopUsb = useCallback(async () => {
    if (!desktopMode || flashing) return;
    setScanning(true);
    setFlashErrorMsg(null);
    try {
      const res = await tauriBridge.lampScan();
      setDesktopBusy(Boolean(res.busy));
      if (res.busy) {
        return;
      }
      setBundledFw(res.bundled ?? null);
      const boards = res.boards || [];
      const primary =
        boards.find((b) => b.kind === 'lamp') ||
        boards.find((b) => b.kind === 'new') ||
        boards[0];
      if (!primary) {
        setBoardKind('none');
        setBoardPort('');
        setBoardFw('');
        setDesktopUpdateAvailable(false);
      } else {
        setBoardKind(primary.kind);
        setBoardPort(primary.port);
        setBoardFw(primary.fw || '');
        setDesktopUpdateAvailable(Boolean(primary.update));
        if (
          primary.kind === 'lamp' &&
          onUseUsbPort &&
          (!activePort.trim() || activePort === '/dev/ttyACM0')
        ) {
          onUseUsbPort(primary.port, primary.leds);
        }
      }
    } catch (err) {
      setFlashErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  }, [desktopMode, flashing, activePort, onUseUsbPort]);

  useEffect(() => {
    if (!desktopMode) return;
    const id = window.setTimeout(() => {
      void scanDesktopUsb();
    }, running ? 50 : 350);
    return () => window.clearTimeout(id);
  }, [desktopMode, running, scanDesktopUsb]);

  const handleStopAndScan = () => {
    onStopSync();
    if (desktopMode) {
      setDesktopBusy(false);
      window.setTimeout(() => {
        void scanDesktopUsb();
      }, 400);
    }
  };

  // Browser preview flashing animation
  useEffect(() => {
    if (desktopMode || !flashing) return;
    let pct = 0;
    const id = window.setInterval(() => {
      pct = Math.min(100, pct + Math.floor(Math.random() * 14) + 8);
      setFlashPct(pct);
      if (pct < 18) {
        setFlashStage(
          lang === 'fr'
            ? 'Redémarrage en mode Bootloader ROM (cmd 0x04)…'
            : 'Rebooting into ROM Bootloader (cmd 0x04)…'
        );
      } else if (pct < 92) {
        setFlashStage(
          lang === 'fr'
            ? `Écriture SLIP FLASH_DATA (blocs 1024 o) · ${pct} %`
            : `Writing SLIP FLASH_DATA (1024 B blocks) · ${pct}%`
        );
      } else {
        setFlashStage(
          lang === 'fr'
            ? 'Vérification et redémarrage de la carte…'
            : 'Verifying and restarting board…'
        );
      }

      if (pct >= 100) {
        window.clearInterval(id);
        setTimeout(() => {
          const wasNew = boardKind === 'new' || boardKind === 'other';
          setFlashing(false);
          setBoardKind('lamp');
          setBoardFw(activeBundledFw);
          setFlashDoneMsg(
            wasNew
              ? lang === 'fr'
                ? 'Installé. Appuyez sur le bouton RST de la carte pour la démarrer.'
                : 'Installed. Press the RST button on the board to start it.'
              : lang === 'fr'
                ? `Carte mise à jour vers le firmware ${activeBundledFw} et prête.`
                : `Board updated to firmware ${activeBundledFw} and ready.`
          );
        }, 350);
      }
    }, 260);
    return () => window.clearInterval(id);
  }, [desktopMode, flashing, boardKind, lang, activeBundledFw]);

  const handleScanUsb = () => {
    if (flashing) return;
    setFlashDoneMsg(null);
    setFlashErrorMsg(null);
    if (desktopMode) {
      void scanDesktopUsb();
      return;
    }
    setScanning(true);
    setTimeout(() => {
      setScanning(false);
    }, 450);
  };

  const handleStartFlash = async () => {
    if (usbBusy || flashing) return;
    setFlashDoneMsg(null);
    setFlashErrorMsg(null);

    if (desktopMode) {
      if (!boardPort) return;
      setFlashing(true);
      setFlashPct(2);
      setFlashStage(
        lang === 'fr'
          ? 'Préparation du Bootloader ROM ESP32-S2…'
          : 'Preparing ESP32-S2 ROM Bootloader…'
      );

      const pollId = window.setInterval(async () => {
        try {
          const p = await tauriBridge.lampProgress();
          setFlashPct(p);
          if (p > 0 && p < 100) {
            setFlashStage(
              lang === 'fr'
                ? `Écriture SLIP FLASH_DATA · ${p} %`
                : `Writing SLIP FLASH_DATA · ${p}%`
            );
          }
        } catch {
          // Ignore transient poll errors
        }
      }, 250);

      try {
        const res = await tauriBridge.lampInstall(boardPort);
        window.clearInterval(pollId);
        setFlashPct(100);
        setFlashing(false);
        setFlashDoneMsg(
          res.press_rst
            ? lang === 'fr'
              ? 'Installé. Appuyez sur le bouton RST de la carte pour la démarrer.'
              : 'Installed. Press the RST button on the board to start it.'
            : lang === 'fr'
              ? `Carte mise à jour vers le firmware ${res.fw || activeBundledFw} et prête.`
              : `Board updated to firmware ${res.fw || activeBundledFw} and ready.`
        );
        void scanDesktopUsb();
      } catch (err) {
        window.clearInterval(pollId);
        setFlashing(false);
        setFlashErrorMsg(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    setFlashPct(4);
    setFlashing(true);
  };

  const handleBridgeUpdate = (bridge: BridgeDevice) => {
    if (updatingBridgeId) return;
    setUpdatingBridgeId(bridge.id);
    setBridgePct(6);
    let pct = 6;
    const id = window.setInterval(() => {
      pct = Math.min(100, pct + Math.floor(Math.random() * 18) + 10);
      setBridgePct(pct);
      if (pct >= 100) {
        window.clearInterval(id);
        setTimeout(() => {
          onBridgeFirmwareUpdated(bridge.id, DEFAULT_BRIDGE_FW);
          setUpdatingBridgeId(null);
          setBridgePct(0);
        }, 300);
      }
    }, 240);
  };

  const espBridges = bridges.filter((b) => b.protocol === 'bridge');

  const statusInfo = (() => {
    if (flashing) {
      return {
        label: lang === 'fr' ? 'Installation en cours' : 'Installing',
        tone: 'text-amber-600 dark:text-amber-300',
        desc:
          lang === 'fr'
            ? `Installation… ${flashPct} %. Ne pas débrancher la carte.`
            : `Installing… ${flashPct}%. Do not unplug the board.`,
      };
    }
    if (usbBusy) {
      return {
        label: lang === 'fr' ? 'Utilisée par la synchro' : 'Busy (sync active)',
        tone: 'text-amber-600 dark:text-amber-300',
        desc:
          lang === 'fr'
            ? 'Arrêtez la synchro pour vérifier ou flasher la carte : elle utilise le port USB.'
            : 'Stop sync to inspect or flash the board: the USB port is in use.',
      };
    }
    if (boardKind === 'lamp') {
      return {
        label: lang === 'fr' ? 'Connectée' : 'Connected',
        tone: 'text-emerald-600 dark:text-emerald-400',
        desc:
          lang === 'fr'
            ? `ESP32-S2 Mini sur ${boardPort} · firmware ${boardFw}${
                needsUpdate
                  ? ` (version ${activeBundledFw} incluse disponible).`
                  : ' (à jour).'
              }`
            : `ESP32-S2 Mini on ${boardPort} · firmware ${boardFw}${
                needsUpdate
                  ? ` (bundled ${activeBundledFw} available).`
                  : ' (up to date).'
              }`,
      };
    }
    if (boardKind === 'new') {
      return {
        label: lang === 'fr' ? 'Carte neuve' : 'New board',
        tone: 'text-amber-600 dark:text-amber-300',
        desc:
          lang === 'fr'
            ? `Nouvelle carte ESP32-S2 sur ${boardPort || 'USB'} prête pour sa première installation (firmware ${activeBundledFw}).`
            : `Fresh ESP32-S2 board on ${boardPort || 'USB'} ready for initial flash (firmware ${activeBundledFw}).`,
      };
    }
    if (boardKind === 'other') {
      return {
        label: lang === 'fr' ? 'Firmware inconnu' : 'Unknown firmware',
        tone: 'text-rose-500',
        desc:
          lang === 'fr'
            ? 'Une carte est branchée sans LumiFlow. Pour installer : maintenez le bouton 0, appuyez et relâchez RST, puis relâchez 0.'
            : 'A board is plugged in without LumiFlow. To flash: hold button 0, press & release RST, then release 0.',
      };
    }
    return {
      label: lang === 'fr' ? 'Introuvable' : 'Not found',
      tone: 'text-slate-500 dark:text-slate-400',
      desc:
        lang === 'fr'
          ? 'Aucune carte détectée. Branchez votre ESP32-S2 Mini en USB puis relancez le scan.'
          : 'No board found. Plug your ESP32-S2 Mini via USB and scan again.',
    };
  })();

  const canFlash =
    (!desktopMode || bundledFw !== null) &&
    (needsUpdate || boardKind === 'new' || boardKind === 'other');

  return (
    <section className="m3-glass rounded-[32px] p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Usb className="w-5 h-5 text-[#4C8DFF]" />
          <div>
            <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr'
                ? 'Firmware des cartes USB & Ponts'
                : 'USB Boards & Bridges Firmware'}
            </h2>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
              {lang === 'fr'
                ? `Flash natif ROM Bootloader ESP32-S2 (SLIP) · Firmware embarqué v${activeBundledFw} / Pont v${DEFAULT_BRIDGE_FW}`
                : `Native ESP32-S2 ROM Bootloader flasher (SLIP) · Bundled v${activeBundledFw} / Bridge v${DEFAULT_BRIDGE_FW}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!desktopMode && (
            <select
              aria-label={lang === 'fr' ? 'État simulé de la carte USB' : 'USB board state'}
              value={boardKind}
              disabled={flashing}
              onChange={(e) => {
                setBoardKind(e.target.value as BoardKind);
                setFlashDoneMsg(null);
              }}
              className="px-3 py-1.5 rounded-full text-[12px] bg-slate-900/6 dark:bg-[#1E2334] text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="lamp">{lang === 'fr' ? 'Carte LumiFlow' : 'LumiFlow board'}</option>
              <option value="new">{lang === 'fr' ? 'Carte neuve' : 'Fresh board'}</option>
              <option value="other">{lang === 'fr' ? 'Firmware inconnu' : 'Unknown FW'}</option>
              <option value="none">{lang === 'fr' ? 'Débranchée' : 'Unplugged'}</option>
            </select>
          )}

          <button
            type="button"
            onClick={handleScanUsb}
            disabled={flashing || scanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{lang === 'fr' ? 'Scanner USB' : 'Scan USB'}</span>
          </button>
        </div>
      </div>

      {/* USB Board Status & Flash Bar */}
      <div className="pt-4 border-t border-slate-900/8 dark:border-white/8 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-medium text-slate-900 dark:text-white">
            <Cpu className="w-4 h-4 text-[#7C72FF]" />
            <span>{lang === 'fr' ? 'Carte USB (Ruban / Lampe)' : 'USB Board (Strip / Lamp)'}</span>
          </div>
          <span className={`text-[13px] font-medium ${statusInfo.tone}`}>
            {statusInfo.label}
          </span>
        </div>

        <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
          {statusInfo.desc}
        </p>

        {flashing && (
          <div className="space-y-2 pt-1">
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

        {flashDoneMsg && (
          <div className="flex items-center gap-2 text-[13px] text-emerald-600 dark:text-emerald-400">
            <Check className="w-4 h-4 shrink-0" />
            <span>{flashDoneMsg}</span>
          </div>
        )}

        {flashErrorMsg && (
          <div className="flex items-center gap-2 text-[13px] text-rose-500">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{flashErrorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {usbBusy ? (
            <button
              type="button"
              onClick={handleStopAndScan}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium bg-amber-500/18 text-amber-700 dark:text-amber-300 hover:bg-amber-500/26 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {lang === 'fr'
                  ? 'Arrêter la synchro pour flasher'
                  : 'Stop sync to flash'}
              </span>
            </button>
          ) : (
            canFlash && (
              <button
                type="button"
                onClick={() => void handleStartFlash()}
                disabled={flashing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {boardKind === 'lamp'
                    ? lang === 'fr'
                      ? `Mettre à jour vers ${activeBundledFw}`
                      : `Update board to ${activeBundledFw}`
                    : lang === 'fr'
                      ? 'Installer LumiFlow sur la carte'
                      : 'Install LumiFlow on board'}
                </span>
              </button>
            )
          )}
          {boardKind === 'lamp' && boardPort && onUseUsbPort && (!isSerialDriver || activePort !== boardPort) && (
            <button
              type="button"
              onClick={() => onUseUsbPort(boardPort)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium bg-emerald-500/16 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/24 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Usb className="w-3.5 h-3.5" />
              <span>
                {lang === 'fr'
                  ? `Utiliser ${boardPort} pour la synchro USB`
                  : `Use ${boardPort} for USB sync`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ESP-NOW Bridges Firmware Row */}
      {espBridges.length > 0 && (
        <div className="pt-4 border-t border-slate-900/8 dark:border-white/8 space-y-3">
          <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
            {lang === 'fr'
              ? 'Firmware des Ponts ESP-NOW (Ethernet / OTA)'
              : 'ESP-NOW Bridges Firmware (Ethernet / OTA)'}
          </div>
          <div className="divide-y divide-slate-900/8 dark:divide-white/8">
            {espBridges.map((br) => {
              const isUpdating = updatingBridgeId === br.id;
              const upToDate = br.fw === DEFAULT_BRIDGE_FW;
              return (
                <div
                  key={br.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-slate-900 dark:text-white truncate">
                      {br.name}
                    </div>
                    <div className="text-[12px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {br.ip} · {br.board} · fw {br.fw}
                    </div>
                  </div>

                  {isUpdating ? (
                    <div className="flex items-center gap-3 min-w-[180px]">
                      <div className="flex-1 h-2 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#356BF5] transition-all duration-200"
                          style={{ width: `${bridgePct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[12px] tabular-nums text-slate-600 dark:text-slate-300">
                        {bridgePct} %
                      </span>
                    </div>
                  ) : upToDate ? (
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="w-3.5 h-3.5" />
                      <span>{lang === 'fr' ? 'À jour' : 'Up to date'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleBridgeUpdate(br)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium bg-[#356BF5]/14 dark:bg-[#669CFF]/18 text-[#1E4FD6] dark:text-[#CBE0FF] hover:bg-[#356BF5]/22 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'fr'
                          ? `Mettre à jour (${DEFAULT_BRIDGE_FW})`
                          : `Update (${DEFAULT_BRIDGE_FW})`}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
