import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  RefreshCw,
  Usb,
} from 'lucide-react';
import { Lang } from '../types/lumiflow';
import { isTauriDesktop, tauriBridge } from '../bridge/tauri';

type BoardKind = 'lamp' | 'new' | 'other' | 'none';

interface FirmwareFlasherPanelProps {
  lang: Lang;
  running: boolean;
  isSerialDriver: boolean;
  activePort?: string;
  onUseUsbPort?: (port: string, leds?: number) => void;
  onStopSync: () => void;
}

export const FirmwareFlasherPanel: React.FC<FirmwareFlasherPanelProps> = ({
  lang,
  running,
  isSerialDriver,
  activePort = '',
  onUseUsbPort,
  onStopSync,
}) => {
  const desktopMode = isTauriDesktop();

  const [boardKind, setBoardKind] = useState<BoardKind>('none');
  const [boardFw, setBoardFw] = useState<string>('');
  const [boardPort, setBoardPort] = useState<string>('');
  const [bundledFw, setBundledFw] = useState<string | null>(null);
  const [desktopBusy, setDesktopBusy] = useState<boolean>(false);
  const [desktopUpdateAvailable, setDesktopUpdateAvailable] = useState<boolean>(false);

  const [scanning, setScanning] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [flashPct, setFlashPct] = useState(0);
  const [flashStage, setFlashStage] = useState<string>('');
  const [flashDoneMsg, setFlashDoneMsg] = useState<string | null>(null);
  const [flashErrorMsg, setFlashErrorMsg] = useState<string | null>(null);

  const usbBusy = desktopBusy && !flashing;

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
          !activePort.trim()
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
    }, running ? 80 : 350);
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

  const handleStartFlash = async () => {
    if (!desktopMode || usbBusy || flashing || !boardPort) return;
    setFlashDoneMsg(null);
    setFlashErrorMsg(null);
    setFlashing(true);
    setFlashPct(2);
    setFlashStage(
      lang === 'fr'
        ? 'Préparation de la carte…'
        : 'Preparing board…'
    );

    const pollId = window.setInterval(async () => {
      try {
        const p = await tauriBridge.lampProgress();
        setFlashPct(p);
        if (p > 0 && p < 100) {
          setFlashStage(
            lang === 'fr'
              ? `Installation en cours · ${p} %`
              : `Installing · ${p}%`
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
            ? `Carte mise à jour (v${res.fw || bundledFw || ''}) et prête.`
            : `Board updated (v${res.fw || bundledFw || ''}) and ready.`
      );
      void scanDesktopUsb();
    } catch (err) {
      window.clearInterval(pollId);
      setFlashing(false);
      setFlashErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const statusInfo = (() => {
    if (!desktopMode) {
      return {
        label: lang === 'fr' ? 'Application bureau requise' : 'Desktop app required',
        tone: 'text-slate-500 dark:text-slate-400',
        desc:
          lang === 'fr'
            ? 'La détection automatique des ports USB et la mise à jour de la carte LumiFlow fonctionnent dans l’application Windows ou Linux.'
            : 'Automatic USB detection and LumiFlow board updates are available in the Windows or Linux desktop app.',
      };
    }
    if (flashing) {
      return {
        label: lang === 'fr' ? 'Installation en cours' : 'Installing',
        tone: 'text-amber-600 dark:text-amber-300',
        desc:
          lang === 'fr'
            ? `Installation… ${flashPct} %. Ne débranchez pas la carte.`
            : `Installing… ${flashPct}%. Do not unplug the board.`,
      };
    }
    if (usbBusy) {
      return {
        label: lang === 'fr' ? 'En cours d’utilisation' : 'In use by sync',
        tone: 'text-amber-600 dark:text-amber-300',
        desc:
          lang === 'fr'
            ? 'La synchronisation utilise actuellement le port USB. Mettez-la en veille pour vérifier ou mettre à jour la carte.'
            : 'Sync is currently using the USB port. Pause sync to inspect or update the board.',
      };
    }
    if (boardKind === 'lamp') {
      return {
        label: lang === 'fr' ? 'Détectée' : 'Detected',
        tone: 'text-emerald-600 dark:text-emerald-400',
        desc:
          lang === 'fr'
            ? `Carte LumiFlow détectée sur ${boardPort} (version ${boardFw}${
                desktopUpdateAvailable && bundledFw
                  ? ` — mise à jour ${bundledFw} disponible`
                  : ', à jour'
              }).`
            : `LumiFlow board detected on ${boardPort} (version ${boardFw}${
                desktopUpdateAvailable && bundledFw
                  ? ` — update ${bundledFw} available`
                  : ', up to date'
              }).`,
      };
    }
    if (boardKind === 'new') {
      return {
        label: lang === 'fr' ? 'Carte neuve' : 'New board',
        tone: 'text-amber-600 dark:text-amber-300',
        desc:
          lang === 'fr'
            ? `Carte neuve détectée sur ${boardPort || 'USB'}, prête à recevoir le programme LumiFlow.`
            : `New board detected on ${boardPort || 'USB'}, ready to install LumiFlow.`,
      };
    }
    if (boardKind === 'other') {
      return {
        label: lang === 'fr' ? 'Autre programme' : 'Other firmware',
        tone: 'text-rose-500',
        desc:
          lang === 'fr'
            ? 'Une carte USB est branchée sans LumiFlow. Maintenez le bouton 0, appuyez sur RST puis relâchez 0 avant d’installer.'
            : 'A USB board is plugged in without LumiFlow. Hold button 0, press RST, then release 0 before installing.',
      };
    }
    return {
      label: lang === 'fr' ? 'Aucune carte USB' : 'No USB board',
      tone: 'text-slate-500 dark:text-slate-400',
      desc:
        lang === 'fr'
          ? 'Branchez votre carte LumiFlow avec un câble USB de données puis cliquez sur Détecter.'
          : 'Plug in your LumiFlow board with a data USB cable, then click Detect.',
    };
  })();

  const canFlash =
    desktopMode &&
    bundledFw !== null &&
    (desktopUpdateAvailable || boardKind === 'new' || boardKind === 'other');

  return (
    <section className="m3-glass rounded-[28px] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Usb className="w-5 h-5 text-[#356BF5] dark:text-[#7AA9FF]" />
          <div>
            <h2 className="font-display text-[17px] font-semibold text-slate-900 dark:text-white">
              {lang === 'fr' ? 'Carte USB LumiFlow' : 'LumiFlow USB Board'}
            </h2>
            <p className={`text-[12.5px] font-medium ${statusInfo.tone}`}>
              {statusInfo.label}
            </p>
          </div>
        </div>

        {desktopMode && (
          <button
            type="button"
            onClick={() => void scanDesktopUsb()}
            disabled={flashing || scanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{lang === 'fr' ? 'Détecter en USB' : 'Detect USB'}</span>
          </button>
        )}
      </div>

      <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
        {statusInfo.desc}
      </p>

      {flashing && (
        <div className="space-y-2">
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

      {(usbBusy || canFlash || (boardKind === 'lamp' && boardPort && onUseUsbPort && (!isSerialDriver || activePort !== boardPort))) && (
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {usbBusy ? (
            <button
              type="button"
              onClick={handleStopAndScan}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium bg-amber-500/18 text-amber-700 dark:text-amber-300 hover:bg-amber-500/26 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {lang === 'fr' ? 'Mettre en veille pour vérifier' : 'Pause sync to inspect'}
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
                      ? `Mettre à jour (v${bundledFw})`
                      : `Update board (v${bundledFw})`
                    : lang === 'fr'
                      ? 'Installer LumiFlow'
                      : 'Install LumiFlow'}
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
              <Check className="w-3.5 h-3.5" />
              <span>
                {lang === 'fr'
                  ? `Utiliser ${boardPort}`
                  : `Use ${boardPort}`}
              </span>
            </button>
          )}
        </div>
      )}
    </section>
  );
};
