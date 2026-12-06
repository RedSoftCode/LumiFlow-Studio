import React from 'react';
import { Layers, Radio, SlidersHorizontal, Sparkles, Sun, Moon } from 'lucide-react';
import { Lang, NavTab } from '../types/lumiflow';
import { TRANSLATIONS } from '../i18n/translations';
import { LumiFlowLogo } from './LumiFlowLogo';

interface NavigationRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  lang: Lang;
  dark: boolean;
  onToggleTheme: () => void;
  running: boolean;
  activeLampCount: number;
}

export const NavigationRail: React.FC<NavigationRailProps> = ({
  activeTab,
  onSelectTab,
  lang,
  dark,
  onToggleTheme,
  running,
  activeLampCount,
}) => {
  const t = (k: string) => TRANSLATIONS[lang][k] || k;

  const items: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'sync', label: t('nav_sync'), icon: Sparkles },
    { id: 'lumispace', label: t('nav_lumispace'), icon: Layers },
    { id: 'bridges', label: t('nav_bridges'), icon: Radio },
    { id: 'settings', label: t('nav_settings'), icon: SlidersHorizontal },
  ];

  return (
    <>
      {/* Desktop M3 Expressive Floating Glass Navigation Rail */}
      <aside className="hidden lg:flex flex-col w-[240px] shrink-0 h-screen sticky top-0 p-4 z-20">
        <div className="m3-glass rounded-[28px] h-full flex flex-col p-4">
          <div className="flex items-center gap-3 px-2 pt-2 pb-6">
            <LumiFlowLogo size={42} active={running} />
            <div className="min-w-0">
              <div className="font-display font-semibold text-[18px] tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                LumiFlow
              </div>
              <div className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                Studio v2.0
              </div>
            </div>
          </div>

          {/* Primary Navigation Items */}
          <nav className="flex flex-col gap-1.5" aria-label="Navigation principale">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`group relative flex items-center gap-3.5 px-4 py-3.5 rounded-[20px] text-[14px] font-medium transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 text-left ${
                    isActive
                      ? 'bg-[#356BF5]/14 dark:bg-[#669CFF]/18 text-[#1E4FD6] dark:text-[#CBE0FF]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-[19px] h-[19px] shrink-0 transition-transform duration-200 ${
                      isActive ? 'scale-105 text-[#356BF5] dark:text-[#86B4FF]' : 'opacity-75 group-hover:opacity-100'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Bottom Summary & Theme Switch */}
          <div className="mt-auto pt-4 border-t border-slate-900/8 dark:border-white/8 space-y-3">
            <div className="px-2.5 flex items-center justify-between text-[12.5px] text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">
                {running ? (lang === 'fr' ? 'Actif' : 'Live') : (lang === 'fr' ? 'Veille' : 'Idle')} · {activeLampCount}{' '}
                {lang === 'fr' ? 'lampes' : 'lights'}
              </span>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile / Tablet Compact Floating Bottom Navigation Bar */}
      <nav
        aria-label="Navigation mobile"
        className="lg:hidden fixed bottom-3 left-3 right-3 z-30 m3-glass-elevated rounded-[24px] px-2 py-1.5 flex items-center justify-around"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-[18px] min-w-[68px] transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#356BF5]/15 dark:bg-[#669CFF]/20 text-[#1E4FD6] dark:text-[#CBE0FF]'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
