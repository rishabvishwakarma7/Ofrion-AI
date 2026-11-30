import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Search } from 'lucide-react';

export interface HeroTile {
  label: string;
  tab: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface RoleHeroBannerProps {
  firstName: string;
  subtitle: string;
  commandPlaceholder: string;
  quickChips: { label: string; tab: string }[];
  tiles: HeroTile[];
  highlightCallout?: {
    title: string;
    actionLabel: string;
    tab: string;
  } | null;
  onNavigate: (tab: string) => void;
}

export const RoleHeroBanner: React.FC<RoleHeroBannerProps> = ({
  firstName,
  subtitle,
  commandPlaceholder,
  quickChips,
  tiles,
  highlightCallout,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const handleCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim().toLowerCase();
    if (!q) return;
    const matchTile = tiles.find((t) => t.label.toLowerCase().includes(q));
    if (matchTile) {
      onNavigate(matchTile.tab);
      setQuery('');
      return;
    }
    const matchChip = quickChips.find((c) => c.label.toLowerCase().includes(q));
    if (matchChip) {
      onNavigate(matchChip.tab);
      setQuery('');
      return;
    }
    if (tiles[0]) {
      onNavigate(tiles[0].tab);
      setQuery('');
    }
  };

  return (
    <section className="glass-hero rounded-2xl p-6 sm:p-7 space-y-5">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-center">
        <div className="xl:col-span-7 space-y-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight font-display text-slate-900">
              {greeting}, {firstName}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">{subtitle}</p>
          </div>

          <form
            onSubmit={handleCommand}
            className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/90 p-1.5 max-w-xl focus-within:ring-2 focus-within:ring-[#1e3a6e]/40 focus-within:border-[#1e3a6e]"
          >
            <Search className="h-4 w-4 text-slate-500 ml-2 shrink-0" aria-hidden="true" />
            <label htmlFor="role-hero-command" className="sr-only">
              Quick command or jump to workspace section
            </label>
            <input
              id="role-hero-command"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={commandPlaceholder}
              className="flex-1 bg-transparent px-2 py-1 text-xs sm:text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none min-w-0"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162d57] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Go →
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {quickChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => onNavigate(chip.tab)}
                className="rounded-lg border border-slate-200/80 bg-white/75 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-white hover:text-[#1e3a6e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {tiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.label}
                type="button"
                onClick={() => onNavigate(tile.tab)}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200/75 bg-white/70 px-3 py-4 text-center hover:bg-white hover:border-[#1e3a6e]/30 transition-colors cursor-pointer backdrop-blur-md"
              >
                <Icon className="h-5 w-5 text-[#1e3a6e] shrink-0" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-800 whitespace-nowrap truncate max-w-full">
                  {tile.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {highlightCallout && (
        <div className="glass-highlight rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-800 min-w-0">
            <AlertCircle className="h-4 w-4 text-[#1e3a6e] shrink-0" aria-hidden="true" />
            <span>{highlightCallout.title}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(highlightCallout.tab)}
            className="rounded-lg bg-[#1e3a6e] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162d57] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {highlightCallout.actionLabel}
          </button>
        </div>
      )}
    </section>
  );
};

interface KpiSparkCardProps {
  label: string;
  value: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
  chartType: 'bars' | 'dots' | 'sparkline' | 'progress';
  accent?: 'blue' | 'emerald' | 'amber' | 'slate';
  progressPct?: number;
}

export const KpiSparkCard: React.FC<KpiSparkCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  chartType,
  accent = 'blue',
  progressPct = 76,
}) => {
  const iconTone =
    accent === 'emerald'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
      : accent === 'amber'
      ? 'bg-amber-50 text-amber-700 border-amber-200/70'
      : 'bg-white/90 text-[#1e3a6e] border-slate-200/80';

  const valueTone =
    accent === 'emerald'
      ? 'text-emerald-700'
      : accent === 'amber'
      ? 'text-amber-700'
      : 'text-slate-900';

  return (
    <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-slate-600">{label}</p>
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${iconTone}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-2xl font-bold tracking-tight tabular-nums ${valueTone}`}>{value}</p>
          <p className="mt-1 text-xs text-slate-600 truncate">{sublabel}</p>
        </div>

        {chartType === 'bars' && (
          <svg width="46" height="28" viewBox="0 0 46 28" aria-hidden="true" className="shrink-0">
            <rect x="2" y="12" width="6" height="16" rx="2" fill="#CBD5E1" />
            <rect x="11" y="6" width="6" height="22" rx="2" fill="#475569" />
            <rect x="20" y="14" width="6" height="14" rx="2" fill="#94A3B8" />
            <rect x="29" y="4" width="6" height="24" rx="2" fill="#1E3A6E" />
            <rect x="38" y="9" width="6" height="19" rx="2" fill="#64748B" />
          </svg>
        )}

        {chartType === 'dots' && (
          <svg width="46" height="28" viewBox="0 0 46 28" aria-hidden="true" className="shrink-0">
            {[0, 1, 2, 3, 4].map((col) =>
              [0, 1, 2].map((row) => (
                <circle
                  key={`${col}-${row}`}
                  cx={5 + col * 9}
                  cy={5 + row * 9}
                  r="2.6"
                  fill={col === 4 && row === 0 ? '#D97706' : col === 4 && row === 2 ? '#CBD5E1' : '#334155'}
                />
              ))
            )}
          </svg>
        )}

        {chartType === 'sparkline' && (
          <svg width="52" height="26" viewBox="0 0 52 26" fill="none" aria-hidden="true" className="shrink-0">
            <path
              d="M2 20L12 15L21 17L32 9L41 11L50 4"
              stroke="#1E3A6E"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}

        {chartType === 'progress' && (
          <div className="w-16 shrink-0 pb-1">
            <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600"
                style={{ width: `${Math.min(100, Math.max(12, progressPct))}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export interface AttentionItem {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  tab: string;
  urgency: 'high' | 'medium' | 'normal';
}

export interface TimelineItem {
  id: string;
  badgeTop: string;
  badgeBottom: string;
  title: string;
  meta: string;
  tab?: string;
}

export interface QuickActionItem {
  label: string;
  sublabel: string;
  tab: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const RoleActionAndTimeline: React.FC<{
  attentionTitle?: string;
  attentionCountLabel: string;
  attentionItems: AttentionItem[];
  timelineTitle: string;
  timelineLinkLabel: string;
  timelineLinkTab: string;
  timelineItems: TimelineItem[];
  quickActions: QuickActionItem[];
  onNavigate: (tab: string) => void;
}> = ({
  attentionTitle = 'Needs attention',
  attentionCountLabel,
  attentionItems,
  timelineTitle,
  timelineLinkLabel,
  timelineLinkTab,
  timelineItems,
  quickActions,
  onNavigate,
}) => {
  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">{attentionTitle}</h2>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {attentionCountLabel}
            </span>
          </div>

          <div className="divide-y divide-slate-200/60">
            {attentionItems.map((item) => (
              <div
                key={item.id}
                className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{item.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{item.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className={`self-start sm:self-center rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    item.urgency === 'high'
                      ? 'bg-[#1e3a6e] text-white hover:bg-[#162d57]'
                      : 'border border-slate-200 bg-white/90 text-slate-800 hover:bg-white'
                  }`}
                >
                  {item.actionLabel}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">{timelineTitle}</h2>
            <button
              type="button"
              onClick={() => onNavigate(timelineLinkTab)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1e3a6e] hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>{timelineLinkLabel}</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-slate-200/60">
            {timelineItems.map((item) => (
              <div key={item.id} className="flex items-center gap-3.5 py-3 first:pt-0 last:pb-0">
                <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-white/90 border border-slate-200/80 text-slate-800">
                  <span className="text-[10px] font-semibold uppercase leading-none text-slate-600">
                    {item.badgeTop}
                  </span>
                  <span className="mt-0.5 text-xs font-bold leading-none tabular-nums">
                    {item.badgeBottom}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600 truncate">{item.meta}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Quick Actions Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {quickActions.map((qa) => {
          const Icon = qa.icon;
          return (
            <button
              key={qa.label}
              type="button"
              onClick={() => onNavigate(qa.tab)}
              className="glass-panel rounded-2xl p-4 text-left hover:border-[#1e3a6e]/30 transition-colors cursor-pointer flex items-center gap-3.5"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/90 border border-slate-200/80 text-[#1e3a6e]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{qa.label}</p>
                <p className="text-xs text-slate-600 truncate">{qa.sublabel}</p>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
};
