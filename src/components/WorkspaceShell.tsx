import React, { useState } from 'react';
import {
  Bell,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  Compass,
  FileCheck2,
  FileText,
  Home,
  KeyRound,
  LayoutDashboard,
  MessageSquareCode,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import type { PortalRole, UserAccount } from '../types/offertrust';

export interface NavItem {
  id: string;
  label: string;
  group?: string;
  highlighted?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

export interface PersonaOption {
  id: string;
  name: string;
  email: string;
  title: string;
  avatarUrl: string;
  roles: PortalRole[];
  primaryRole: PortalRole;
}

interface WorkspaceShellProps {
  user: UserAccount;
  activeRole: PortalRole;
  activeTab: string;
  personas: PersonaOption[];
  unreadNotificationsCount?: number;
  awaitingInterviewsCount?: number;
  onSelectTab: (tabId: string) => void;
  onSwitchPersona: (userId: string, role?: PortalRole) => void;
  onExitToLanding: () => void;
  children: React.ReactNode;
}

const NAV_BY_ROLE: Record<PortalRole, NavItem[]> = {
  candidate: [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'jobs', label: 'Find Jobs', group: 'Job Manager', icon: Compass },
    { id: 'applications', label: 'My Applications', group: 'Job Manager', icon: Briefcase },
    { id: 'saved-jobs', label: 'Saved Jobs', group: 'Job Manager', icon: Bookmark },
    { id: 'interviews', label: 'Interviews', group: 'Job Manager', icon: Calendar },
    { id: 'notifications', label: 'Notifications', group: 'Job Manager', icon: Bell },
    { id: 'career-studio', label: 'Career Studio', group: 'Career Prep', icon: FileText },
    { id: 'ats-analyzer', label: 'ATS Analyzer', group: 'Career Prep', icon: Target },
    { id: 'interview-coach', label: 'AI Interview Coach', group: 'Career Prep', icon: MessageSquareCode },
    { id: 'integrity-detector', label: 'Fake & Duplicate Offers', group: 'Core Trust Pillars', highlighted: true, icon: FileCheck2 },
    { id: 'offer-passport', label: 'Consent CTC Sharing', group: 'Core Trust Pillars', highlighted: true, icon: KeyRound },
    { id: 'ecosystem-transparency', label: 'Transparent Ecosystem', group: 'Core Trust Pillars', highlighted: true, icon: Scale },
    { id: 'fraud-blacklist', label: 'Fraud & Blacklist', group: 'Core Trust Pillars', highlighted: true, icon: ShieldAlert },
  ],
  hr: [
    { id: 'dashboard', label: 'HR Overview', icon: LayoutDashboard },
    { id: 'pipeline', label: 'Jobs & Pipeline', group: 'Recruitment', icon: Users },
    { id: 'offers', label: 'Offer Issuance', group: 'Recruitment', icon: FileText },
    { id: 'offer-integrity', label: 'Fake & Duplicate Offers', group: 'Core Trust Pillars', highlighted: true, icon: FileCheck2 },
    { id: 'offer-proof', label: 'Consent CTC Sharing', group: 'Core Trust Pillars', highlighted: true, icon: ShieldCheck },
    { id: 'ecosystem-transparency', label: 'Transparent Ecosystem', group: 'Core Trust Pillars', highlighted: true, icon: Scale },
    { id: 'fraud-blacklist', label: 'Fraud & Blacklist', group: 'Core Trust Pillars', highlighted: true, icon: ShieldAlert },
  ],
  company_admin: [
    { id: 'company-overview', label: 'Organization & Keys', icon: Building2 },
    { id: 'issuers', label: 'Authorized Issuers', group: 'Corporate Registry', icon: KeyRound },
    { id: 'offer-registry', label: 'Offer Registry', group: 'Corporate Registry', icon: FileCheck2 },
    { id: 'integrity-detector', label: 'Fake & Duplicate Offers', group: 'Core Trust Pillars', highlighted: true, icon: FileCheck2 },
    { id: 'consent-sharing', label: 'Consent CTC Sharing', group: 'Core Trust Pillars', highlighted: true, icon: KeyRound },
    { id: 'ecosystem-transparency', label: 'Transparent Ecosystem', group: 'Core Trust Pillars', highlighted: true, icon: Scale },
    { id: 'fraud-blacklist', label: 'Fraud & Blacklist', group: 'Core Trust Pillars', highlighted: true, icon: ShieldAlert },
  ],
  platform_admin: [
    { id: 'admin-orgs', label: 'Organization Approvals', icon: Building2 },
    { id: 'integrity-detector', label: 'Fake & Duplicate Offers', group: 'Core Trust Pillars', highlighted: true, icon: FileCheck2 },
    { id: 'consent-sharing', label: 'Consent CTC Sharing', group: 'Core Trust Pillars', highlighted: true, icon: KeyRound },
    { id: 'admin-audit', label: 'Transparent Ecosystem', group: 'Core Trust Pillars', highlighted: true, icon: Scale },
    { id: 'admin-fraud', label: 'Fraud & Blacklist', group: 'Core Trust Pillars', highlighted: true, icon: ShieldAlert },
  ],
};

const ROLE_LABEL: Record<PortalRole, string> = {
  candidate: 'Candidate Portal',
  hr: 'HR & Recruiter',
  company_admin: 'Company Admin',
  platform_admin: 'Platform Governance',
};

const QUICK_ROLES: { label: string; userId: string; role: PortalRole }[] = [
  { label: 'Candidate', userId: 'user-aarav', role: 'candidate' },
  { label: 'HR', userId: 'user-priya', role: 'hr' },
  { label: 'Company', userId: 'user-rohan', role: 'company_admin' },
  { label: 'Governance', userId: 'user-ananya', role: 'platform_admin' },
];

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  user,
  activeRole,
  activeTab,
  personas,
  unreadNotificationsCount = 0,
  awaitingInterviewsCount = 0,
  onSelectTab,
  onSwitchPersona,
  onExitToLanding,
  children,
}) => {
  const [navSearch, setNavSearch] = useState('');
  const navItems = NAV_BY_ROLE[activeRole];
  const currentNav = navItems.find((n) => n.id === activeTab) || navItems[0];

  const handleHeaderJump = (e: React.FormEvent) => {
    e.preventDefault();
    const q = navSearch.trim().toLowerCase();
    if (!q) return;
    const match = navItems.find(
      (n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)
    );
    if (match) {
      onSelectTab(match.id);
      setNavSearch('');
    }
  };

  let lastGroup: string | undefined;

  return (
    <div className="min-h-screen trust-ambient-bg flex flex-col lg:flex-row">
      {/* Frosted Glass Sidebar */}
      <aside className="no-print w-full lg:w-[256px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200/80 glass-nav flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70">
            <button
              type="button"
              onClick={onExitToLanding}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1e3a6e] text-white shadow-sm">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-bold tracking-tight text-slate-900 font-display leading-none">
                  OFRION
                </span>
                <span className="block mt-0.5 text-[11px] text-slate-500 truncate">
                  {ROLE_LABEL[activeRole]}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={onExitToLanding}
              aria-label="Return to landing overview"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100/80 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="px-4 py-3 border-b border-slate-200/60">
            <label
              htmlFor="persona-switcher"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Switch Role / Demo Account
            </label>
            <select
              id="persona-switcher"
              value={`${user.id}::${activeRole}`}
              onChange={(e) => {
                const [uid, r] = e.target.value.split('::');
                onSwitchPersona(uid, r as PortalRole);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white/90 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {personas.map((p) =>
                p.roles.map((r) => (
                  <option key={`${p.id}::${r}`} value={`${p.id}::${r}`}>
                    {p.name} ({ROLE_LABEL[r]})
                  </option>
                ))
              )}
            </select>
          </div>

          <nav aria-label="Workspace navigation" className="p-3 space-y-1">
            {navItems
              .filter((item) => !item.highlighted)
              .map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeTab;
                const showGroup = item.group && item.group !== lastGroup;
                if (item.group) {
                  lastGroup = item.group;
                }
                const count =
                  item.id === 'notifications' && unreadNotificationsCount > 0
                    ? unreadNotificationsCount
                    : item.id === 'interviews' && awaitingInterviewsCount > 0
                    ? awaitingInterviewsCount
                    : 0;

                return (
                  <React.Fragment key={item.id}>
                    {showGroup && (
                      <p className="px-3 pt-3 pb-1 text-[11px] font-medium text-slate-400">
                        {item.group}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectTab(item.id)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'nova-nav-active'
                          : 'text-slate-600 hover:bg-white/85 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-200/80 text-slate-800'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  </React.Fragment>
                );
              })}

            {/* Highlighted Core Trust Pillars Section */}
            <div className="mt-3 rounded-xl border border-[#1e3a6e]/15 bg-slate-100/80 p-2 space-y-1">
              <p className="px-2 pt-0.5 pb-1 text-[11px] font-semibold text-[#1e3a6e]">
                Core Trust Pillars
              </p>
              {navItems
                .filter((item) => item.highlighted)
                .map((item) => {
                  const Icon = item.icon;
                  const isActive = item.id === activeTab;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectTab(item.id)}
                      className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'nova-nav-active'
                          : 'text-slate-700 hover:bg-white/90 hover:text-[#1e3a6e]'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-white' : 'text-[#1e3a6e]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </nav>
        </div>

        <div className="hidden lg:flex p-4 border-t border-slate-200/70 items-center gap-3">
          <img
            src={user.avatarUrl}
            alt={user.name}
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-[11px] text-slate-500 truncate">{ROLE_LABEL[activeRole]}</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print glass-nav border-b border-slate-200/75 px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
            <span className="font-medium text-slate-600 whitespace-nowrap">
              {ROLE_LABEL[activeRole]}
            </span>
            <span aria-hidden="true">›</span>
            <span className="font-semibold text-slate-900 truncate">{currentNav.label}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Quick Role Switcher Bar (Candidate, HR, Company, Governance) */}
            <div
              role="group"
              aria-label="Quick role switch"
              className="hidden sm:flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/75 p-1"
            >
              {QUICK_ROLES.map((qr) => {
                const isSelected = activeRole === qr.role;
                return (
                  <button
                    key={qr.role}
                    type="button"
                    onClick={() => onSwitchPersona(qr.userId, qr.role)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-[#1e3a6e] text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                    }`}
                  >
                    {qr.label}
                  </button>
                );
              })}
            </div>

            {activeRole === 'candidate' && (
              <button
                type="button"
                onClick={() => onSelectTab('notifications')}
                aria-label={`Notifications (${unreadNotificationsCount} unread)`}
                className="relative inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/85 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                {unreadNotificationsCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-[#1e3a6e] tabular-nums">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            <form
              onSubmit={handleHeaderJump}
              className="hidden md:flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5"
            >
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <label htmlFor="workspace-quick-search" className="sr-only">
                Jump to workspace tool
              </label>
              <input
                id="workspace-quick-search"
                type="text"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder="Jump to tool..."
                className="w-32 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </form>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
