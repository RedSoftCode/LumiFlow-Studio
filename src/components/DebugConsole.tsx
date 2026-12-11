import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bug,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Trash2,
  Usb,
  X,
} from 'lucide-react';
import { Lang, LumiFlowSettings } from '../types/lumiflow';
import {
  isTauriDesktop,
  tauriBridge,
  TauriDebugEntry,
  TauriDebugSnapshot,
} from '../bridge/tauri';

interface DebugConsoleProps {
  lang: Lang;
  settings: LumiFlowSettings;
  running: boolean;
  desktopError: { code: string; msg: string } | null;
  onClose: () => void;
}

type LogFilter = 'all' | 'error' | 'usb' | 'sync';

export const DebugConsole: React.FC<DebugConsoleProps> = ({
  lang,
  settings,
  running,
  desktopError,
  onClose,
}) => {
  const desktopMode = isTauriDesktop();
  const [expanded, setExpanded] = useState(true);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [entries, setEntries] = useState<TauriDebugEntry[]>([]);
  const [meta, setMeta] = useState<Omit<TauriDebugSnapshot, 'entries'> | null>(null);
  const [probing, setProbing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);

  const lastIdRef = useRef(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const appendLocal = useCallback((level: string, cat: string, msg: string) => {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
      2,
      '0'
    )}:${String(now.getSeconds()).padStart(2, '0')}.${String(now.getMilliseconds()).padStart(
      3,
      '0'
    )}`;
    setEntries((prev) => [
      ...prev.slice(-499),
      { id: Date.now() + Math.random(), ts, level, cat, msg },
    ]);
  }, []);

  // Poll live backend logs from Rust ring buffer
  useEffect(() => {
    if (!desktopMode) {
      appendLocal(
        'INFO',
        'WEB',
        `Aperçu navigateur actif | driver=${settings.driver} ip='${settings.ip}' leds=${settings.leds}`
      );
      return;
    }

    let alive = true;
    const poll = async () => {
      try {
        const snap = await tauriBridge.debugGetLogs(lastIdRef.current);
        if (!alive) return;
        const { entries: fresh, ...rest } = snap;
        setMeta(rest);
        if (fresh && fresh.length > 0) {
          lastIdRef.current = fresh[fresh.length - 1].id;
          setEntries((prev) => [...prev, ...fresh].slice(-500));
        }
      } catch (err) {
        if (!alive) return;
        appendLocal(
          'ERROR',
          'UI',
          `debug_get_logs failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    };

    void poll();
    const id = window.setInterval(() => void poll(), 400);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [desktopMode, appendLocal, settings.driver, settings.ip, settings.leds]);

  // Capture unhandled browser/WebView2 JS errors while Debug Mode is open
  useEffect(() => {
    const onError = (ev: ErrorEvent) => {
      appendLocal('ERROR', 'JS', `${ev.message} (${ev.filename}:${ev.lineno})`);
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      appendLocal('ERROR', 'JS', `Unhandled promise: ${String(ev.reason)}`);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [appendLocal]);

  useEffect(() => {
    if (autoScroll && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [entries, autoScroll, expanded, filter]);

  const handleUsbProbe = async () => {
    if (!desktopMode) {
      appendLocal('WARN', 'USB', 'Scan USB natif disponible uniquement dans l’application desktop.');
      return;
    }
    setProbing(true);
    try {
      await tauriBridge.debugUsbProbe();
    } catch (err) {
      appendLocal(
        'ERROR',
        'USB',
        `debug_usb_probe error: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setProbing(false);
    }
  };

  const handleClear = async () => {
    setEntries([]);
    lastIdRef.current = 0;
    if (desktopMode) {
      try {
        await tauriBridge.debugClear();
      } catch {
        // Ignore clear errors
      }
    }
  };

  const filtered = entries.filter((e) => {
    if (filter === 'error') return e.level === 'ERROR' || e.level === 'WARN';
    if (filter === 'usb') return e.cat === 'USB';
    if (filter === 'sync') return e.cat === 'SYNC' || e.cat === 'CAP';
    return true;
  });

  const handleCopyAll = async () => {
    const header = [
      `=== LumiFlow Studio Debug Report ===`,
      `Version: ${meta?.version || '2.0.5'} | OS: ${meta?.os || 'web'}/${meta?.arch || 'js'}`,
      `Active UI config: driver=${settings.driver} ip='${settings.ip}' bridge='${settings.bridgeIp}' leds=${settings.leds} running=${running}`,
      desktopError ? `Active UI error: [${desktopError.code}] ${desktopError.msg}` : `Active UI error: none`,
      meta?.config_path ? `Config file: ${meta.config_path}` : null,
      meta?.log_file ? `Log file: ${meta.log_file}` : null,
      typeof meta?.bundled_fw_bytes === 'number'
        ? `Bundled firmware: ${meta.bundled_fw || 'none'} (${meta.bundled_fw_bytes} bytes)`
        : null,
      `--- Logs (${entries.length}) ---`,
    ]
      .filter(Boolean)
      .join('\n');

    const body = entries
      .map((e) => `[${e.ts}] [${e.level}] [${e.cat}] ${e.msg}`)
      .join('\n');

    try {
      await navigator.clipboard.writeText(`${header}\n${body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      appendLocal('WARN', 'UI', 'Impossible d’accéder au presse-papiers.');
    }
  };

  const errorCount = entries.filter((e) => e.level === 'ERROR').length;

  if (!expanded) {
    return (
      <div className="fixed bottom-4 right-4 z-50">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#111524]/92 text-white border border-white/15 shadow-2xl backdrop-blur-xl text-[13px] font-medium hover:bg-[#192038] transition-colors cursor-pointer"
        >
          <Bug className="w-4 h-4 text-[#7AA9FF]" />
          <span>Debug ({entries.length})</span>
          {errorCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-rose-500/25 text-rose-300">
              {errorCount} err
            </span>
          )}
          <ChevronUp className="w-4 h-4 text-slate-400" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 left-4 lg:left-[268px] z-50 rounded-[26px] bg-[#0D111E]/94 text-slate-100 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl overflow-hidden flex flex-col max-h-[48vh]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Bug className="w-4 h-4 text-[#7AA9FF] shrink-0" />
          <span className="font-display text-[14.5px] font-semibold text-white whitespace-nowrap">
            {lang === 'fr' ? 'Mode Debug · Journal en direct' : 'Debug Mode · Live Log'}
          </span>
          <span className="hidden sm:inline font-mono text-[11.5px] text-slate-400 truncate">
            {meta ? `${meta.os}/${meta.arch} · v${meta.version}` : 'web'} · {settings.driver} →{' '}
            {settings.ip || '(vide)'}
            {typeof meta?.bundled_fw_bytes === 'number'
              ? ` · fw=${meta.bundled_fw_bytes}o`
              : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={probing}
            onClick={() => void handleUsbProbe()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-[#356BF5] text-white hover:bg-[#2A5DE0] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Usb className="w-3.5 h-3.5" />
            <span>
              {probing
                ? lang === 'fr'
                  ? 'Sonde USB…'
                  : 'Probing…'
                : lang === 'fr'
                  ? 'Diagnostiquer USB'
                  : 'Probe USB'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyAll()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-white/10 text-white hover:bg-white/18 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>
              {copied
                ? lang === 'fr'
                  ? 'Copié !'
                  : 'Copied!'
                : lang === 'fr'
                  ? 'Copier tout'
                  : 'Copy all'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleClear()}
            title={lang === 'fr' ? 'Effacer' : 'Clear'}
            className="p-1.5 rounded-full text-slate-300 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setExpanded(false)}
            title={lang === 'fr' ? 'Réduire' : 'Minimize'}
            className="p-1.5 rounded-full text-slate-300 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title={lang === 'fr' ? 'Désactiver le Mode Debug' : 'Disable Debug Mode'}
            className="p-1.5 rounded-full text-slate-300 hover:bg-rose-500/25 hover:text-rose-300 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter & File Path Bar */}
      <div className="px-4 py-2 border-b border-white/8 flex flex-wrap items-center justify-between gap-2 text-[11.5px] bg-black/20">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'all' as const, fr: 'Tous', en: 'All' },
              { id: 'error' as const, fr: 'Erreurs / Warn', en: 'Errors / Warn' },
              { id: 'usb' as const, fr: 'USB', en: 'USB' },
              { id: 'sync' as const, fr: 'Synchro / Écran', en: 'Sync / Screen' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === f.id
                  ? 'bg-white/18 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {lang === 'fr' ? f.fr : f.en}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-slate-400 font-mono truncate max-w-full">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-sans">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="accent-[#356BF5]"
            />
            <span>Auto-scroll</span>
          </label>
          {meta?.log_file && (
            <span className="truncate hidden md:inline" title={meta.log_file}>
              {meta.log_file}
            </span>
          )}
        </div>
      </div>

      {/* Live Monospace Log Stream */}
      <div
        ref={listRef}
        className="flex-1 overflow-y-auto p-3.5 font-mono text-[12px] leading-relaxed space-y-1 select-text"
      >
        {filtered.length === 0 ? (
          <div className="text-slate-400 py-4 text-center">
            {lang === 'fr'
              ? 'Aucun log dans cette catégorie. Lance la synchro ou clique sur « Diagnostiquer USB ».'
              : 'No log lines in this filter. Start sync or click "Probe USB".'}
          </div>
        ) : (
          filtered.map((entry) => {
            const levelCls =
              entry.level === 'ERROR'
                ? 'text-rose-400'
                : entry.level === 'WARN'
                  ? 'text-amber-300'
                  : 'text-emerald-400';
            return (
              <div key={entry.id} className="break-all">
                <span className="text-slate-500">[{entry.ts}]</span>{' '}
                <span className={`font-semibold ${levelCls}`}>[{entry.level}]</span>{' '}
                <span className="text-[#8EB6FF]">[{entry.cat}]</span>{' '}
                <span className="text-slate-200">{entry.msg}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
