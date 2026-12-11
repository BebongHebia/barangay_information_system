import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import { getSystemDef, ROLE_MODULES, type AuthUser, type SystemKey } from '../types';
import { BarangaySeal } from './BarangaySeal';

interface LoginPageProps {
  selectedSystem: SystemKey | 'admin';
  onBackToSelector: () => void;
  onBackHome: () => void;
  onAuthenticated: (user: AuthUser, target: SystemKey | 'admin') => void;
}

export function LoginPage({
  selectedSystem,
  onBackToSelector,
  onBackHome,
  onAuthenticated,
}: LoginPageProps) {
  const { settings } = useSystemSettings();
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // Login fields
  const [username, setUsername] = useState(selectedSystem === 'admin' ? 'admin' : '');
  const [password, setPassword] = useState('');

  // First-run admin setup fields
  const [completeName, setCompleteName] = useState('Barangay Administrator');
  const [contact, setContact] = useState('');
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isAdminEntry = selectedSystem === 'admin';
  const sysDef = !isAdminEntry ? getSystemDef(selectedSystem) : null;
  const panelColor = sysDef ? sysDef.accentHex : '#0F2137';

  useEffect(() => {
    apiFetch<{ needsSetup: boolean; envPasscodeConfigured: boolean }>('/api/auth/bootstrap-status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false))
      .finally(() => setLoadingStatus(false));
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password, targetSystem: selectedSystem }),
      });

      const loggedUser = res.user;
      setAuthToken(res.token);

      // Admin can access ALL systems in 1 login regardless of which entry card was clicked
      if (loggedUser.role === 'Admin') {
        onAuthenticated(loggedUser, selectedSystem);
        return;
      }

      // Non-admin trying to enter the unified System Administrator portal
      if (isAdminEntry) {
        try {
          await apiFetch('/api/auth/logout', { method: 'POST' });
        } catch {
          // ignore
        }
        setAuthToken(null);
        setError(
          `Your account role (${loggedUser.role}) is not a System Administrator. Please click "Choose Different System" to select your authorized sub-system.`
        );
        return;
      }

      // Non-admin trying to enter a sub-system outside their assigned role
      const allowed = ROLE_MODULES[loggedUser.role] || [];
      if (!allowed.includes(selectedSystem)) {
        try {
          await apiFetch('/api/auth/logout', { method: 'POST' });
        } catch {
          // ignore
        }
        setAuthToken(null);
        setError(
          `Access denied: "${loggedUser.role}" is not authorized to enter the ${sysDef?.name}. Authorized roles: ${sysDef?.allowedRoles.join(', ')}.`
        );
        return;
      }

      onAuthenticated(loggedUser, selectedSystem);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBootstrap(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (setupPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          complete_name: completeName,
          contact,
          username: setupUsername,
          password: setupPassword,
          targetSystem: selectedSystem,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, selectedSystem);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete administrator setup.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F7F9] grid grid-cols-1 lg:grid-cols-12">
      {/* Left System-Scoped Institutional Panel */}
      <div
        className="lg:col-span-5 text-white p-8 lg:p-12 flex flex-col justify-between"
        style={{ backgroundColor: isAdminEntry ? '#0F2137' : '#0E1C2A' }}
      >
        <div>
          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-300">
            <button
              type="button"
              onClick={onBackToSelector}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Choose Different System
            </button>
            <span aria-hidden="true" className="text-white/25">·</span>
            <button
              type="button"
              onClick={onBackHome}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Landing Page
            </button>
          </div>

          <div className="mt-12 flex items-center gap-4">
            <BarangaySeal className="w-12 h-12 shrink-0" />
            <div>
              <p className="text-xs text-slate-300">
                {settings.barangayName} · {settings.municipality}, {settings.province}
              </p>
              <p className="font-display text-sm font-semibold text-white/90">
                {settings.systemTitle}
              </p>
            </div>
          </div>

          <div className="mt-10 pt-8 border-t border-white/15">
            <p className="text-xs font-medium text-slate-300 mb-2">
              {isAdminEntry
                ? 'Unified Administrator Portal'
                : `Sub-System ${sysDef?.index} of 07`}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-snug [text-wrap:balance]">
              {isAdminEntry ? 'System Administrator Console' : sysDef?.name}
            </h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-md">
              {isAdminEntry
                ? 'Sign in once as System Administrator to access all seven interconnected barangay sub-systems, staff user accounts, and the Barangay Staff Officials roster.'
                : sysDef?.description}
            </p>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/15 space-y-2 text-xs">
          <p className="font-semibold text-slate-200">Authorized Roles for This Entry</p>
          <p className="text-slate-300 leading-relaxed">
            {isAdminEntry
              ? 'Admin (Full access to all 7 systems in one login)'
              : sysDef?.allowedRoles.join(' · ')}
          </p>
          {!isAdminEntry && (
            <p className="text-slate-400 pt-2">
              Note: System Administrators who sign in here also keep one-click access to all other
              sub-systems.
            </p>
          )}
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8">
          <div
            className="h-1 w-12 rounded-full mb-6"
            style={{ backgroundColor: panelColor }}
            aria-hidden="true"
          />

          {loadingStatus ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Checking portal configuration...
            </div>
          ) : needsSetup ? (
            <>
              <div className="flex items-center gap-2 text-[#1D4ED8] text-xs font-semibold mb-2">
                <ShieldCheck className="w-4 h-4" />
                <span>First-Run Administrator Setup</span>
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F2137]">
                Claim Administrator Account
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                No administrator password is set yet. Create the primary Admin account below to
                unlock all seven systems and configure additional staff accounts. This form locks
                permanently once completed.
              </p>

              <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="setup-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="setup-name"
                    type="text"
                    required
                    value={completeName}
                    onChange={(e) => setCompleteName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="setup-user" className="block text-xs font-medium text-slate-700 mb-1">
                      Username
                    </label>
                    <input
                      id="setup-user"
                      type="text"
                      required
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label htmlFor="setup-contact" className="block text-xs font-medium text-slate-700 mb-1">
                      Contact No.
                    </label>
                    <input
                      id="setup-contact"
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="0917-000-0000"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="setup-pw" className="block text-xs font-medium text-slate-700 mb-1">
                    Password (min. 8 characters)
                  </label>
                  <input
                    id="setup-pw"
                    type="password"
                    required
                    minLength={8}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label htmlFor="setup-pw2" className="block text-xs font-medium text-slate-700 mb-1">
                    Confirm Password
                  </label>
                  <input
                    id="setup-pw2"
                    type="password"
                    required
                    minLength={8}
                    value={setupConfirm}
                    onChange={(e) => setSetupConfirm(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>

                {error && (
                  <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white rounded-md transition-colors cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: panelColor }}
                >
                  <KeyRound className="w-4 h-4" />
                  {submitting ? 'Creating Account...' : 'Create Admin Account & Enter'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-slate-500 text-xs font-medium mb-2">
                <Lock className="w-3.5 h-3.5" />
                <span>Step 2 of 2 · Staff Authentication</span>
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F2137]">
                {isAdminEntry ? 'Administrator Sign In' : `Sign in to ${sysDef?.shortName}`}
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Enter your assigned credentials to open{' '}
                <span className="font-medium text-[#0F2137]">
                  {isAdminEntry ? 'all seven barangay systems' : sysDef?.name}
                </span>
                .
              </p>

              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="login-user" className="block text-xs font-medium text-slate-700 mb-1">
                    Username
                  </label>
                  <input
                    id="login-user"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter username"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F2137]"
                  />
                </div>
                <div>
                  <label htmlFor="login-pw" className="block text-xs font-medium text-slate-700 mb-1">
                    Password
                  </label>
                  <input
                    id="login-pw"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F2137]"
                  />
                </div>

                {error && (
                  <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md px-3 py-2 leading-relaxed">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full px-4 py-2.5 text-sm font-semibold text-white rounded-md transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: panelColor }}
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>
              </form>

              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-500">
                <button
                  type="button"
                  onClick={onBackToSelector}
                  className="font-medium text-[#0F2137] hover:underline cursor-pointer"
                >
                  Switch target system
                </button>
                <span>Need access? Contact Admin</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
