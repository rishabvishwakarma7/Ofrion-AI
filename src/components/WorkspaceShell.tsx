import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  ClipboardCheck,
  Compass,
  FileCheck2,
  FileText,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareCode,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  UserCheck,
  UserCircle2,
  Users,
  X,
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
  isDemoSession?: boolean;
  personas: PersonaOption[];
  unreadNotificationsCount?: number;
  awaitingInterviewsCount?: number;
  onSelectTab: (tabId: string) => void;
  onSwitchPersona: (userId: string, role?: PortalRole) => void;
  onExitToLanding: () => void;
  onOpenSignIn?: () => void;
  children: React.ReactNode;
}

const NAV_BY_ROLE: Record<PortalRole, NavItem[]> = {
  candidate: [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'my-profile', label: 'My Profile', icon: UserCircle2 },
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
    { id: 'talent-directory', label: 'Candidate Profiles', group: 'Recruitment', icon: UserCheck },
    { id: 'feedback', label: 'Feedback & Reviews', group: 'Recruitment', icon: ClipboardCheck },
    { id: 'offers', label: 'Offer Issuance', group: 'Recruitment', icon: FileText },
    { id: 'offer-integrity', label: 'Offer Verification', group: 'Core Trust Pillars', highlighted: true, icon: FileCheck2 },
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
  isDemoSession = false,
  personas,
  unreadNotificationsCount = 0,
  awaitingInterviewsCount = 0,
  onSelectTab,
  onSwitchPersona,
  onExitToLanding,
  onOpenSignIn,
  children,
}) => {
  const [navSearch, setNavSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const navItems = NAV_BY_ROLE[activeRole];
  const currentNav = navItems.find((n) => n.id === activeTab) || navItems[0];

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const rafId = window.requestAnimationFrame(() => {
      mobileDrawerRef.current?.focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown);
      if (mobileMenuButtonRef.current?.isConnected) {
        mobileMenuButtonRef.current.focus();
      }
    };
  }, [mobileMenuOpen]);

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
      setMobileMenuOpen(false);
    }
  };

  const handleTabPick = (id: string) => {
    onSelectTab(id);
    setMobileMenuOpen(false);
  };

  let lastGroup: string | undefined;

  const sidebarContent = (
    <>
      <div>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/60">
          <button
            type="button"
            onClick={onExitToLanding}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1e3a6e] text-white">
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
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onExitToLanding}
              aria-label="Return to landing overview"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-white/80 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-white/80 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="px-4 py-3 border-b border-slate-200/50">
          <label
            htmlFor="persona-switcher"
            className="block text-[11px] font-medium text-slate-500 mb-1"
          >
            Switch Account / Role
          </label>
          <select
            id="persona-switcher"
            value={`${user.id}::${activeRole}`}
            onChange={(e) => {
              const [uid, r] = e.target.value.split('::');
              onSwitchPersona(uid, r as PortalRole);
              setMobileMenuOpen(false);
            }}
            className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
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
                    <p className="px-3 pt-3 pb-1 text-[11px] font-semibold text-slate-600">
                      {item.group}
                    </p>
                  )}
                  <button
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleTabPick(item.id)}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'nova-nav-active'
                        : 'text-slate-600 hover:bg-white/80 hover:text-slate-900'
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
          <div className="mt-3 glass-highlight rounded-xl p-2 space-y-1">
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
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleTabPick(item.id)}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

      <div className="p-4 border-t border-slate-200/60 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            if (activeRole === 'candidate') handleTabPick('my-profile');
          }}
          className={`w-full flex items-center gap-3 text-left rounded-xl p-1.5 transition-colors ${
            activeRole === 'candidate' ? 'hover:bg-white/80 cursor-pointer' : ''
          }`}
        >
          <img
            src={user.avatarUrl}
            alt={user.name}
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-[11px] text-slate-500 truncate">
              {activeRole === 'candidate' ? 'Edit Job Profile →' : ROLE_LABEL[activeRole]}
            </p>
          </div>
        </button>

        {onOpenSignIn && (
          <button
            type="button"
            onClick={onOpenSignIn}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/75 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white hover:text-slate-900 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out / Switch Login</span>
          </button>
        )}
      </div>
    </>
  );

  return (
    <div className="min-h-screen trust-ambient-bg flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#1e3a6e] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Mobile Compact Header Bar */}
      <div className="no-print lg:hidden glass-nav border-b border-slate-200/70 px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-30">
        <button
          ref={mobileMenuButtonRef}
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label="Open workspace navigation"
          aria-expanded={mobileMenuOpen}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
        >
          <Menu className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
          <span>Menu</span>
        </button>

        <span className="text-sm font-bold text-slate-900 font-display truncate">
          {currentNav.label}
        </span>

        {activeRole === 'candidate' ? (
          <button
            type="button"
            onClick={() => handleTabPick('notifications')}
            aria-label={`Notifications (${unreadNotificationsCount} unread)`}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/85 px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <Bell className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
            <span className="font-mono text-[11px] font-bold tabular-nums">
              {unreadNotificationsCount}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onExitToLanding}
            aria-label="Home"
            className="rounded-xl border border-slate-200/80 bg-white/85 p-1.5 text-slate-600 cursor-pointer"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <aside
            ref={mobileDrawerRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
            className="w-72 max-w-[85vw] bg-white/95 backdrop-blur-xl border-r border-slate-200 flex flex-col justify-between overflow-y-auto shadow-2xl focus:outline-none"
          >
            {sidebarContent}
          </aside>
          <button
            type="button"
            aria-label="Close menu overlay"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/30"
          />
        </div>
      )}

      {/* Desktop Frosted Glass Sidebar */}
      <aside className="no-print hidden lg:flex w-[252px] shrink-0 border-r border-slate-200/70 glass-nav flex-col justify-between sticky top-0 h-screen overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print hidden lg:flex glass-nav border-b border-slate-200/70 px-6 py-3 items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
            <span className="font-medium text-slate-600 whitespace-nowrap">
              {ROLE_LABEL[activeRole]}
            </span>
            <span aria-hidden="true">›</span>
            <span className="font-semibold text-slate-900 truncate">{currentNav.label}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Quick role switch"
              className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/75 p-1"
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
              className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5"
            >
              <Search className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <label htmlFor="workspace-quick-search" className="sr-only">
                Jump to workspace tool
              </label>
              <input
                id="workspace-quick-search"
                type="text"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder="Jump to tool..."
                className="w-32 bg-transparent text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none"
              />
            </form>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-4"
        >
          {isDemoSession && (
            <div
              role="note"
              className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/75 px-4 py-2 text-[11px] text-amber-950"
            >
              <span>
                <strong>Demo Mode (Preview Switcher):</strong> Passwordless role switching is active for evaluating seeded workflows and does not enforce production identity authentication.
              </span>
              {onOpenSignIn && (
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="font-semibold text-[#1e3a6e] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Use Password Sign-In →
                </button>
              )}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
