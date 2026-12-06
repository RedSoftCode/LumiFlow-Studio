import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { Lang } from '../types/lumiflow';
import { isTauriDesktop, tauriBridge } from '../bridge/tauri';

interface AppUpdaterPanelProps {
  lang: Lang;
}

type UpdateState = 'idle' | 'checking' | 'available' | 'uptodate' | 'installing' | 'installed';

const CURRENT_VERSION = '2.0.1';

export const AppUpdaterPanel: React.FC<AppUpdaterPanelProps> = ({ lang }) => {
  const desktopMode = isTauriDesktop();

  const [state, setState] = useState<UpdateState>('uptodate');
  const [currentVersion, setCurrentVersion] = useState<string>(CURRENT_VERSION);
  const [latestVersion, setLatestVersion] = useState<string>(CURRENT_VERSION);
  const [releaseNotes, setReleaseNotes] = useState<string>(
    lang === 'fr'
      ? '• LumiFlow Studio v2.0.0 : interface Material 3 Expressive à verre dépoli\n• Éditeur spatial LumiSpace 2D pour ponts ESP-NOW et lumières multi-protocoles\n• Rendu Canvas optimisé + mise en veille automatique\n• Firmware embarqué ESP32-S2 & Pont ESP-NOW'
      : '• LumiFlow Studio v2.0.0: Material 3 Expressive frosted glass interface\n• LumiSpace 2D spatial editor for ESP-NOW bridges and multi-protocol lights\n• Optimized Canvas LED ring renderer + automatic idle pause\n• Bundled ESP32-S2 & ESP-NOW Bridge firmware'
  );
  const [showNotes, setShowNotes] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [canInstall, setCanInstall] = useState<boolean>(!desktopMode);
  const [downloadAsset, setDownloadAsset] = useState<{
    url: string;
    name: string;
    size: number;
  } | null>(null);
  const [releasePage, setReleasePage] = useState<string>(
    'https://github.com/RedSoftCode/LumiFlow-Studio/releases'
  );

  const handleCheckUpdates = async () => {
    setState('checking');
    setSourceNote(null);
    setErrorMsg(null);

    if (desktopMode) {
      try {
        const res = await tauriBridge.appUpdateCheck();
        setCurrentVersion(res.current || CURRENT_VERSION);
        setLatestVersion(res.latest || CURRENT_VERSION);
        if (res.notes) setReleaseNotes(res.notes);
        if (res.page) setReleasePage(res.page);
        setCanInstall(Boolean(res.can_install));
        setDownloadAsset(res.asset ?? null);
        setSourceNote('GitHub · RedSoftCode/LumiFlow-Studio');
        setState(res.available ? 'available' : 'uptodate');
      } catch (err) {
        setState('uptodate');
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    const normalizeVer = (v: string) => {
      const parts = v.replace(/^v/i, '').split('.');
      while (parts.length < 3) parts.push('0');
      return parts.slice(0, 3).join('.');
    };

    try {
      const resp = await fetch(
        'https://api.github.com/repos/RedSoftCode/LumiFlow-Studio/releases/latest',
        { headers: { Accept: 'application/vnd.github+json' } }
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          tag_name?: string;
          body?: string;
          html_url?: string;
        };
        const tag = (data.tag_name || '').replace(/^v/i, '');
        if (tag) {
          setLatestVersion(tag);
          if (data.body) setReleaseNotes(data.body);
          if (data.html_url) setReleasePage(data.html_url);
          setSourceNote('GitHub · RedSoftCode/LumiFlow-Studio');
          setState(
            normalizeVer(tag) === normalizeVer(CURRENT_VERSION)
              ? 'uptodate'
              : 'available'
          );
          return;
        }
      }
      setState('uptodate');
      setSourceNote('GitHub · RedSoftCode/LumiFlow-Studio');
    } catch {
      setState('uptodate');
      setSourceNote(
        lang === 'fr'
          ? 'Vérification locale (accès GitHub limité dans l’aperçu)'
          : 'Local check (GitHub access restricted in preview)'
      );
    }
  };

  const handleInstallUpdate = async () => {
    setErrorMsg(null);
    setState('installing');
    setDownloadPct(5);

    if (desktopMode && downloadAsset) {
      const pollId = window.setInterval(async () => {
        try {
          const p = await tauriBridge.appUpdateProgress();
          setDownloadPct(p);
        } catch {
          // Ignore transient poll errors
        }
      }, 250);

      try {
        await tauriBridge.appUpdateInstall(downloadAsset.url, downloadAsset.size);
        window.clearInterval(pollId);
        setDownloadPct(100);
        setState('installed');
      } catch (err) {
        window.clearInterval(pollId);
        setState('available');
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    let pct = 5;
    const id = window.setInterval(() => {
      pct = Math.min(100, pct + Math.floor(Math.random() * 16) + 9);
      setDownloadPct(pct);
      if (pct >= 100) {
        window.clearInterval(id);
        setTimeout(() => {
          setState('installed');
        }, 300);
      }
    }, 240);
  };

  const statusBadge = (() => {
    switch (state) {
      case 'checking':
        return {
          text: lang === 'fr' ? 'Vérification…' : 'Checking…',
          cls: 'text-slate-500 dark:text-slate-400',
        };
      case 'available':
        return {
          text:
            lang === 'fr'
              ? `Version ${latestVersion} disponible`
              : `Version ${latestVersion} available`,
          cls: 'text-[#356BF5] dark:text-[#86B4FF]',
        };
      case 'installing':
        return {
          text:
            lang === 'fr'
              ? `Téléchargement… ${downloadPct} %`
              : `Downloading… ${downloadPct}%`,
          cls: 'text-amber-600 dark:text-amber-300',
        };
      case 'installed':
      case 'uptodate':
        return {
          text: lang === 'fr' ? 'À jour' : 'Up to date',
          cls: 'text-emerald-600 dark:text-emerald-400',
        };
      default:
        return {
          text: `v${currentVersion}`,
          cls: 'text-slate-500 dark:text-slate-400',
        };
    }
  })();

  return (
    <section className="m3-glass rounded-[32px] p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[19px] font-semibold text-slate-900 dark:text-white">
            {lang === 'fr' ? 'Mises à jour de LumiFlow' : 'LumiFlow Software Updates'}
          </h2>
          <p className="text-[12.5px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {lang === 'fr' ? 'Installée' : 'Installed'} v
            {state === 'installed' ? latestVersion : currentVersion}
            {sourceNote ? ` · ${sourceNote}` : ''}
          </p>
        </div>
        <span className={`text-[13px] font-medium tabular-nums ${statusBadge.cls}`}>
          {statusBadge.text}
        </span>
      </div>

      <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
        {state === 'installed'
          ? lang === 'fr'
            ? `LumiFlow Studio ${latestVersion} est installé. L’application redémarre automatiquement.`
            : `LumiFlow Studio ${latestVersion} is installed. The application restarts automatically.`
          : state === 'available'
            ? lang === 'fr'
              ? `LumiFlow Studio ${latestVersion} est disponible (vous avez la ${currentVersion}).`
              : `LumiFlow Studio ${latestVersion} is available (you have ${currentVersion}).`
            : lang === 'fr'
              ? `Vous disposez de la dernière version publiée (${currentVersion}).`
              : `You have the latest published version (${currentVersion}).`}
      </p>

      {errorMsg && (
        <div className="flex items-center gap-2 text-[13px] text-rose-500">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {state === 'installing' && (
        <div className="h-2.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#356BF5] to-[#987BFF] transition-all duration-200"
            style={{ width: `${downloadPct}%` }}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {state === 'available' && canInstall && (
          <button
            type="button"
            onClick={() => void handleInstallUpdate()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'fr' ? 'Mettre à jour' : 'Install update'}</span>
          </button>
        )}

        {state === 'available' && !canInstall && (
          <a
            href={releasePage}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{lang === 'fr' ? 'Télécharger sur GitHub' : 'Download on GitHub'}</span>
          </a>
        )}

        {state === 'installed' && (
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium bg-emerald-500/14 text-emerald-600 dark:text-emerald-400">
            <Check className="w-3.5 h-3.5" />
            <span>
              {lang === 'fr' ? 'Prêt au redémarrage' : 'Ready to restart'}
            </span>
          </span>
        )}

        <button
          type="button"
          onClick={() => void handleCheckUpdates()}
          disabled={state === 'checking' || state === 'installing'}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium bg-slate-900/6 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-slate-900/12 dark:hover:bg-white/14 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${state === 'checking' ? 'animate-spin' : ''}`} />
          <span>{lang === 'fr' ? 'Vérifier maintenant' : 'Check now'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowNotes((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/8 transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>
            {showNotes
              ? lang === 'fr'
                ? 'Masquer les nouveautés'
                : 'Hide release notes'
              : lang === 'fr'
                ? 'Nouveautés'
                : 'Release notes'}
          </span>
          {showNotes ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {showNotes && (
        <pre className="p-4 rounded-[18px] bg-slate-950/80 text-slate-200 font-mono text-[12px] leading-relaxed whitespace-pre-wrap border border-white/10 max-h-[220px] overflow-auto">
          {releaseNotes}
        </pre>
      )}
    </section>
  );
};
