import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { PortalRole } from '../types/offertrust';
import { getNextTabIndex } from '../lib/uiHelpers';

interface AuthScreenProps {
  initialTab?: 'signin' | 'register';
  onLogin: (email: string, password: string) => Promise<void>;
  onRegisterCandidate: (params: {
    name: string;
    email: string;
    headline: string;
    password: string;
    location: string;
  }) => Promise<void>;
  onQuickDemoEnter: (userId: string, role?: PortalRole) => void;
  onBackToLanding: () => void;
}

const DEMO_PORTALS: {
  label: string;
  sublabel: string;
  userId: string;
  role: PortalRole;
}[] = [
  { label: 'Candidate', sublabel: 'Aarav Mehta', userId: 'user-aarav', role: 'candidate' },
  { label: 'Issuer HR', sublabel: 'Priya Nair · Acme', userId: 'user-priya', role: 'hr' },
  { label: 'Verifier HR', sublabel: 'Vikram Rao · RazorEdge', userId: 'user-vikram', role: 'hr' },
  { label: 'Company Admin', sublabel: 'Rohan Deshmukh', userId: 'user-rohan', role: 'company_admin' },
  { label: 'Governance', sublabel: 'Ananya Iyer', userId: 'user-ananya', role: 'platform_admin' },
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialTab = 'signin',
  onLogin,
  onRegisterCandidate,
  onQuickDemoEnter,
  onBackToLanding,
}) => {
  const [tab, setTab] = useState<'signin' | 'register'>(initialTab);

  // Sign-In state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showSignInPass, setShowSignInPass] = useState(false);

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regHeadline, setRegHeadline] = useState('');
  const [regLocation, setRegLocation] = useState('Bengaluru, India');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleAuthTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = tab === 'signin' ? 0 : 1;
    const nextIdx = getNextTabIndex(e.key, currentIndex, 2);
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = nextIdx === 0 ? 'signin' : 'register';
    setTab(nextTab);
    setError(null);
    tabRefs.current[nextIdx]?.focus();
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim().includes('@') || !password) {
      setError('Enter your registered email address and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onLogin(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regEmail.trim().includes('@')) {
      setError('Full name and a valid email address are required.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Choose a password with at least 6 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onRegisterCandidate({
        name: regName.trim(),
        email: regEmail.trim(),
        headline: regHeadline.trim() || 'Software Engineer',
        password: regPassword,
        location: regLocation.trim() || 'India',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account creation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen trust-ambient-bg text-slate-900 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#1e3a6e] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Minimal Glass Top Bar */}
      <header className="glass-nav border-b border-slate-200/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1e3a6e] text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>OFRION</span>
          </button>

          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Overview
          </button>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
          {/* Left: Crisp Value & Trust Highlights */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#1e3a6e]">
                Verified Hiring &amp; Candidate Workspace
              </p>
              <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance] leading-[1.12]">
                One workspace from profile to verified offer.
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Build your job profile, apply with immutable resume snapshots, practice AI interviews,
                and hold tamper-proof OfferProof credentials.
              </p>
            </div>

            <div className="glass-subtle rounded-2xl p-5 space-y-3 text-xs text-slate-700">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[#1e3a6e] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900">HR-Accessible Candidate Profile</p>
                  <p className="text-slate-500 mt-0.5">
                    Share experience, notice period, and verified links cleanly with hiring teams.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock className="h-4 w-4 text-[#1e3a6e] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900">ECDSA P-256 Holder Keys</p>
                  <p className="text-slate-500 mt-0.5">
                    Private signing keys stay isolated on the server with selective CTC disclosure.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Minimal Glassmorphism Auth Card */}
          <div className="lg:col-span-7">
            <div className="glass-panel rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  onKeyDown={handleAuthTabKeyDown}
                  className="inline-flex rounded-xl bg-slate-100/90 p-1"
                >
                  <button
                    ref={(el) => {
                      tabRefs.current[0] = el;
                    }}
                    id="auth-tab-signin"
                    type="button"
                    role="tab"
                    tabIndex={tab === 'signin' ? 0 : -1}
                    aria-selected={tab === 'signin'}
                    aria-controls="auth-panel-signin"
                    onClick={() => {
                      setTab('signin');
                      setError(null);
                    }}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      tab === 'signin'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    ref={(el) => {
                      tabRefs.current[1] = el;
                    }}
                    id="auth-tab-register"
                    type="button"
                    role="tab"
                    tabIndex={tab === 'register' ? 0 : -1}
                    aria-selected={tab === 'register'}
                    aria-controls="auth-panel-register"
                    onClick={() => {
                      setTab('register');
                      setError(null);
                    }}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      tab === 'register'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <span className="text-[11px] font-medium text-slate-500 hidden sm:inline">
                  Session secured via Bearer token
                </span>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-2.5 text-xs text-rose-800"
                >
                  {error}
                </div>
              )}

              {tab === 'signin' ? (
                <form
                  id="auth-panel-signin"
                  role="tabpanel"
                  aria-labelledby="auth-tab-signin"
                  onSubmit={handleSignInSubmit}
                  className="space-y-4"
                >
                  <div>
                    <label htmlFor="auth-login-email" className="block text-xs font-medium text-slate-700">
                      Email Address
                    </label>
                    <input
                      id="auth-login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.in"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#1e3a6e] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-login-password" className="block text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="auth-login-password"
                        type={showSignInPass ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#1e3a6e] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignInPass((v) => !v)}
                        aria-label={showSignInPass ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showSignInPass ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e3a6e] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#162d57] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <span>{busy ? 'Signing in...' : 'Sign In'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <form
                  id="auth-panel-register"
                  role="tabpanel"
                  aria-labelledby="auth-tab-register"
                  onSubmit={handleRegisterSubmit}
                  className="space-y-3.5"
                >
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="auth-reg-name" className="block text-xs font-medium text-slate-700">
                        Full Name
                      </label>
                      <input
                        id="auth-reg-name"
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Diya Sharma"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-reg-email" className="block text-xs font-medium text-slate-700">
                        Email Address
                      </label>
                      <input
                        id="auth-reg-email"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="diya@example.in"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="auth-reg-headline" className="block text-xs font-medium text-slate-700">
                        Target Role / Headline
                      </label>
                      <input
                        id="auth-reg-headline"
                        type="text"
                        value={regHeadline}
                        onChange={(e) => setRegHeadline(e.target.value)}
                        placeholder="Backend Engineer · Node.js"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-reg-location" className="block text-xs font-medium text-slate-700">
                        City / Location
                      </label>
                      <input
                        id="auth-reg-location"
                        type="text"
                        value={regLocation}
                        onChange={(e) => setRegLocation(e.target.value)}
                        placeholder="Bengaluru, India"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="auth-reg-password" className="block text-xs font-medium text-slate-700">
                      Password (min 6 characters)
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="auth-reg-password"
                        type={showRegPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Create a secure password"
                        className="w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 pr-10 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPass((v) => !v)}
                        aria-label={showRegPass ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showRegPass ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e3a6e] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#162d57] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <span>{busy ? 'Creating Account...' : 'Create Candidate Account'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              )}

              {/* Instant Preview Workspace Access */}
              <div className="border-t border-slate-200/70 pt-5 space-y-2.5">
                <p className="text-[11px] font-medium text-slate-600">
                  Demo Mode (Preview Only — passwordless persona switcher for workflow evaluation; use Sign In / Create Account above for password-protected sessions)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {DEMO_PORTALS.map((portal) => (
                    <button
                      key={`${portal.userId}-${portal.role}`}
                      type="button"
                      onClick={() => onQuickDemoEnter(portal.userId, portal.role)}
                      className="rounded-xl border border-slate-200/80 bg-white/75 px-3 py-2 text-left hover:border-[#1e3a6e]/40 hover:bg-white transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-slate-900 truncate">{portal.label}</p>
                      <p className="text-[11px] text-slate-500 truncate">{portal.sublabel}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
