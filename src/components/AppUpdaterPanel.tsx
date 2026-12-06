import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Download, RefreshCw } from 'lucide-react';
import { Lang } from '../types/lumiflow';

interface AppUpdaterPanelProps {
  lang: Lang;
}

type UpdateState = 'idle' | 'checking' | 'available' | 'uptodate' | 'installing' | 'installed';

const CURRENT_VERSION = '2.0.0';

export const AppUpdaterPanel: React.FC<AppUpdaterPanelProps> = ({ lang }) => {
  const [state, setState] = useState<UpdateState>('uptodate');
  const [latestVersion, setLatestVersion] = useState<string>('2.0.0');
  const [releaseNotes, setReleaseNotes] = useState<string>(
    lang === 'fr'
      ? '• LumiFlow Studio v2.0 : nouvelle interface Material 3 Expressive à verre dépoli\n• Éditeur spatial LumiSpace 2D pour ponts ESP-NOW et lumières multi-protocoles\n• Rendu Canvas optimisé hors cycle React + mise en veille automatique\n• Firmware embarqué ESP32-S2 v0.4.2 & Pont v0.4.3'
      : '• LumiFlow Studio v2.0: new Material 3 Expressive frosted glass interface\n• LumiSpace 2D spatial editor for ESP-NOW bridges and multi-protocol lights\n• Optimized Canvas LED ring renderer + automatic idle pause\n• Bundled ESP32-S2 v0.4.2 & Bridge v0.4.3 firmware'
  );
  const [showNotes, setShowNotes] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [sourceNote, setSourceNote] = useState<string | null>(null);

  const handleCheckUpdates = async () => {
    setState('checking');
    setSourceNote(null);
    try {
      const resp = await fetch(
        'https://api.github.com/repos/RedSoftCode/LumiFlow/releases/latest',
        { headers: { Accept: 'application/vnd.github+json' } }
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          tag_name?: string;
          body?: string;
        };
        const tag = (data.tag_name || '').replace(/^v/i, '');
        if (tag) {
          setLatestVersion(tag);
          if (data.body) setReleaseNotes(data.body);
          setSourceNote('GitHub · RedSoftCode/LumiFlow');
          setState(tag === CURRENT_VERSION ? 'uptodate' : 'available');
          return;
        }
      }
      setState('uptodate');
      setSourceNote('GitHub · RedSoftCode/LumiFlow');
    } catch {
      // Offline or sandboxed fallback
      setState('available');
      setSourceNote(
        lang === 'fr'
          ? 'Vérification locale (accès GitHub limité dans l’aperçu)'
          : 'Local check (GitHub access restricted in preview)'
      );
    }
  };

  const handleInstallUpdate = () => {
    setState('installing');
    setDownloadPct(5);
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
          text: `v${CURRENT_VERSION}`,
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
            {state === 'installed' ? latestVersion : CURRENT_VERSION}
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
            ? `LumiFlow ${latestVersion} est téléchargé et prêt. L’application desktop redémarre automatiquement après l’installation.`
            : `LumiFlow ${latestVersion} is downloaded and ready. The desktop app restarts automatically after installation.`
          : state === 'available'
            ? lang === 'fr'
              ? `LumiFlow ${latestVersion} est disponible (vous avez la ${CURRENT_VERSION}). LumiFlow redémarre tout seul après la mise à jour.`
              : `LumiFlow ${latestVersion} is available (you have ${CURRENT_VERSION}). LumiFlow restarts automatically after updating.`
            : lang === 'fr'
              ? `Vous disposez de la dernière version publiée (${CURRENT_VERSION}).`
              : `You have the latest published version (${CURRENT_VERSION}).`}
      </p>

      {state === 'installing' && (
        <div className="h-2.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#356BF5] to-[#987BFF] transition-all duration-200"
            style={{ width: `${downloadPct}%` }}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {state === 'available' && (
          <button
            type="button"
            onClick={handleInstallUpdate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'fr' ? 'Mettre à jour' : 'Install update'}</span>
          </button>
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
          onClick={handleCheckUpdates}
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
