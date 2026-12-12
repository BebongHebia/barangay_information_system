import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import type { DatabaseDiagnostics, DatabaseMode } from '../types';

type WipeTarget = 'both' | 'json' | 'mysql';

interface DatabaseConfigModuleProps {
  onSessionWiped?: () => void;
}

const TABLE_LABELS: Record<string, string> = {
  users: 'Staff Accounts',
  household: 'Households',
  residents: 'Residents',
  staffOfficial: 'Barangay Officials',
  documents: 'Document Types',
  requests: 'Document Requests',
  payments: 'Official Payments',
  cedulas: 'Cedula Records',
  complaints: 'Incident & Blotter',
  businesses: 'Registered Businesses',
  residentIds: 'Barangay ID Cards',
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatModeLabel(mode: DatabaseMode): string {
  if (mode === 'dual') return 'MySQL → JSON (Primary)';
  if (mode === 'mysql') return 'MySQL Only';
  return 'JSON Fallback / Local';
}

export function DatabaseConfigModule({ onSessionWiped }: DatabaseConfigModuleProps) {
  const { refreshSettings } = useSystemSettings();
  const [diag, setDiag] = useState<DatabaseDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<DatabaseMode>('dual');
  const [mysqlHost, setMysqlHost] = useState('localhost');
  const [mysqlPort, setMysqlPort] = useState('3306');
  const [mysqlUser, setMysqlUser] = useState('root');
  const [mysqlDatabase, setMysqlDatabase] = useState('bis_db');
  const [mysqlPassword, setMysqlPassword] = useState('');
  const [autoSyncJson, setAutoSyncJson] = useState(true);

  const [wipeTarget, setWipeTarget] = useState<WipeTarget>('both');
  const [preserveAdminAccount, setPreserveAdminAccount] = useState(true);
  const [preserveSystemSettings, setPreserveSystemSettings] = useState(true);
  const [wipeModalOpen, setWipeModalOpen] = useState(false);
  const [wipeConfirmPhrase, setWipeConfirmPhrase] = useState('');
  const [wipeFeedback, setWipeFeedback] = useState<{ kind: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    version?: string;
    databaseExists?: boolean;
    tablesCount?: number;
    latencyMs?: number;
    error?: string;
  } | null>(null);

  const loadDiagnostics = useCallback(async (syncFormFields = true) => {
    setLoading(true);
    try {
      const data = await apiFetch<DatabaseDiagnostics>('/api/admin/database');
      setDiag(data);
      if (syncFormFields) {
        setMode(data.requestedMode);
        setMysqlHost(data.config.mysqlHost || 'localhost');
        setMysqlPort(String(data.config.mysqlPort || 3306));
        setMysqlUser(data.config.mysqlUser || 'root');
        setMysqlDatabase(data.config.mysqlDatabase || 'bis_db');
        setAutoSyncJson(Boolean(data.config.autoSyncJson));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load database configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics(true);
  }, [loadDiagnostics]);

  function buildPayload() {
    return {
      mysqlHost: mysqlHost.trim() || 'localhost',
      mysqlPort: Number(mysqlPort) || 3306,
      mysqlUser: mysqlUser.trim() || 'root',
      mysqlDatabase: mysqlDatabase.trim() || 'bis_db',
      ...(mysqlPassword.length > 0 ? { mysqlPassword } : {}),
    };
  }

  async function handleTestConnection() {
    setError('');
    setNotice('');
    setTestResult(null);
    setBusyAction('test');
    try {
      const res = await apiFetch<{
        ok: boolean;
        version?: string;
        databaseExists?: boolean;
        tablesCount?: number;
        latencyMs?: number;
        error?: string;
      }>('/api/admin/database/test', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setTestResult(res);
      if (res.ok) {
        setNotice(
          `MySQL connection verified (${res.version || 'MySQL'} · ${res.latencyMs ?? 0}ms).`
        );
      } else {
        setError(res.error || 'MySQL connection test failed.');
      }
      await loadDiagnostics(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to test MySQL connection.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInitializeMysql() {
    setError('');
    setNotice('');
    setBusyAction('init-mysql');
    try {
      const res = await apiFetch<{
        ok?: boolean;
        message?: string;
        error?: string;
        diagnostics?: DatabaseDiagnostics;
      }>('/api/admin/database/init-mysql', {
        method: 'POST',
        body: JSON.stringify({
          ...buildPayload(),
          activateMode: mode === 'json' ? 'dual' : mode,
        }),
      });
      if (res.diagnostics) setDiag(res.diagnostics);
      setNotice(
        res.message ||
          `MySQL database "${mysqlDatabase}" initialized and synchronized with JSON data file.`
      );
      setMode(res.diagnostics?.activeEngine || 'dual');
      setTestResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MySQL initialization failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusyAction('save');
    try {
      const res = await apiFetch<{
        message: string;
        diagnostics: DatabaseDiagnostics;
      }>('/api/admin/database/config', {
        method: 'POST',
        body: JSON.stringify({
          ...buildPayload(),
          mode,
          autoSyncJson,
        }),
      });
      setDiag(res.diagnostics);
      setNotice(res.message);
      setTestResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply database configuration.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSync(direction: 'mysql-to-json' | 'json-to-mysql') {
    setError('');
    setNotice('');
    setBusyAction(direction);
    try {
      const res = await apiFetch<{
        message: string;
        diagnostics: DatabaseDiagnostics;
      }>('/api/admin/database/sync', {
        method: 'POST',
        body: JSON.stringify({ direction }),
      });
      setDiag(res.diagnostics);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Database synchronization failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDownloadJsonBackup() {
    setError('');
    setBusyAction('download');
    try {
      const token = getAuthToken();
      const res = await fetch('/api/admin/database/export-json', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to export JSON backup.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bis_db-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('JSON database backup downloaded (passwords and active tokens excluded).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download JSON backup.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmWipe(e: FormEvent) {
    e.preventDefault();
    if (wipeConfirmPhrase.trim() !== 'WIPE ALL DATA') {
      setError('Type WIPE ALL DATA exactly to confirm.');
      return;
    }
    setError('');
    setNotice('');
    setWipeFeedback(null);
    setBusyAction('wipe');
    try {
      const res = await apiFetch<{
        ok: boolean;
        wipedTargets: Array<'json' | 'mysql'>;
        mysqlTablesWiped?: number;
        skippedMysqlReason?: string;
        loggedOut: boolean;
        message: string;
        diagnostics: DatabaseDiagnostics;
      }>('/api/admin/database/wipe', {
        method: 'POST',
        body: JSON.stringify({
          ...buildPayload(),
          target: wipeTarget,
          preserveAdminAccount,
          preserveSystemSettings,
          confirmPhrase: wipeConfirmPhrase.trim(),
        }),
      });
      setWipeModalOpen(false);
      setWipeConfirmPhrase('');
      if (res.diagnostics) setDiag(res.diagnostics);
      if (!preserveSystemSettings) {
        await refreshSettings();
      }
      if (res.loggedOut && onSessionWiped) {
        onSessionWiped();
        return;
      }
      if (res.skippedMysqlReason) {
        setError(res.message);
        setWipeFeedback({ kind: 'warning', text: res.message });
      } else {
        setNotice(res.message);
        setWipeFeedback({ kind: 'success', text: res.message });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to wipe database records.';
      setWipeModalOpen(false);
      setError(msg);
      setWipeFeedback({ kind: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  }

  const passwordStoredState = diag?.config.hasRuntimePassword
    ? 'Runtime password active in memory'
    : diag?.config.hasEnvPassword
      ? 'Configured via MYSQL_PASSWORD (.env)'
      : 'No password configured yet';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            System Administrator · Dual Storage Engine (MySQL & JSON Data File)
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0F2137] mt-1">
            Database Configuration
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadDiagnostics(false)}
            disabled={loading || busyAction !== null}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
          <button
            type="button"
            onClick={handleDownloadJsonBackup}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F2137] hover:bg-[#1A3557] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON Backup
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg text-xs flex items-start gap-2.5">
          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-lg text-xs flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Runtime Engine Overview Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Runtime Engine</span>
            <Database className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <p className="text-base font-bold text-[#0F2137]">
            {diag ? formatModeLabel(diag.activeEngine) : 'Checking...'}
          </p>
          <p className="text-xs text-slate-500">
            Requested: {diag ? formatModeLabel(diag.requestedMode) : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>MySQL Server ({diag?.config.mysqlDatabase || 'bis_db'})</span>
            <Server
              className={`w-4 h-4 ${diag?.mysqlStatus.connected ? 'text-emerald-600' : 'text-amber-600'}`}
            />
          </div>
          <p className="text-base font-bold text-[#0F2137]">
            {diag?.mysqlStatus.connected ? 'Connected & Ready' : 'Not Connected'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {diag?.mysqlStatus.connected
              ? `${diag.mysqlStatus.version || 'MySQL'} · ${diag.mysqlStatus.tablesReady}/${diag.mysqlStatus.totalTables} tables`
              : diag?.mysqlStatus.error || 'Operating via JSON data store fallback'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>JSON Data File Store</span>
            <FileJson className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-base font-bold text-[#0F2137] tabular-nums">
            {diag?.jsonStatus.exists ? formatBytes(diag.jsonStatus.sizeBytes) : 'Not created'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {diag?.jsonStatus.filePath || 'data/bis_db.json'}
            {diag?.jsonStatus.updatedAt
              ? ` · Updated ${new Date(diag.jsonStatus.updatedAt).toLocaleString()}`
              : ''}
          </p>
        </div>
      </div>

      {/* Initiation Prompt / Last Engine Notice */}
      {diag?.initiationMessage && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-slate-700">
            <span className="font-semibold text-[#0F2137]">Initiation Status: </span>
            {diag.initiationMessage}
          </div>
          <span className="text-[11px] font-mono text-slate-500 shrink-0">
            CLI Setup: npm run db:init
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Dual Database Mode & MySQL Connection Form */}
        <form
          onSubmit={handleSaveConfig}
          className="xl:col-span-3 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="border-b border-slate-100 pb-4">
            <h2 className="font-display text-base font-bold text-[#0F2137]">
              Engine Mode & MySQL Connection
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Localhost MySQL acts as the primary database by default, continuously reflecting its
              exact state into <code className="font-mono">data/bis_db.json</code> (MySQL → JSON).
            </p>
          </div>

          {/* Storage Mode Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Active Database Strategy
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    value: 'dual',
                    title: 'MySQL → JSON (Primary)',
                    desc: 'MySQL is source of truth; data/bis_db.json reflects MySQL live',
                  },
                  {
                    value: 'mysql',
                    title: 'MySQL Only',
                    desc: 'Direct MySQL queries without updating the JSON reflection file',
                  },
                  {
                    value: 'json',
                    title: 'JSON Fallback Only',
                    desc: 'Standalone local file mode using data/bis_db.json',
                  },
                ] as const
              ).map((opt) => {
                const selected = mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMode(opt.value)}
                    className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#1D4ED8] bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p
                      className={`text-xs font-bold ${
                        selected ? 'text-[#1D4ED8]' : 'text-[#0F2137]'
                      }`}
                    >
                      {opt.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* MySQL Host / Port / User / Database / Password */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="db-host" className="block text-xs font-medium text-slate-700 mb-1">
                MySQL Host
              </label>
              <input
                id="db-host"
                type="text"
                value={mysqlHost}
                onChange={(e) => setMysqlHost(e.target.value)}
                placeholder="localhost"
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="db-port" className="block text-xs font-medium text-slate-700 mb-1">
                MySQL Port
              </label>
              <input
                id="db-port"
                type="number"
                value={mysqlPort}
                onChange={(e) => setMysqlPort(e.target.value)}
                placeholder="3306"
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="db-user" className="block text-xs font-medium text-slate-700 mb-1">
                MySQL Username
              </label>
              <input
                id="db-user"
                type="text"
                value={mysqlUser}
                onChange={(e) => setMysqlUser(e.target.value)}
                placeholder="root"
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="db-name" className="block text-xs font-medium text-slate-700 mb-1">
                Database Name
              </label>
              <input
                id="db-name"
                type="text"
                value={mysqlDatabase}
                onChange={(e) => setMysqlDatabase(e.target.value)}
                placeholder="bis_db"
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="db-password" className="text-xs font-medium text-slate-700">
                  MySQL Password (Session Runtime / Override)
                </label>
                <span className="text-[11px] text-slate-500">{passwordStoredState}</span>
              </div>
              <input
                id="db-password"
                type="password"
                value={mysqlPassword}
                onChange={(e) => setMysqlPassword(e.target.value)}
                placeholder="Leave blank to keep existing .env MYSQL_PASSWORD"
                autoComplete="new-password"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Security notice: Passwords entered here are kept in server memory only and are never
                written into JSON configuration files. For automatic startup connections, set{' '}
                <code className="font-mono text-slate-700">MYSQL_PASSWORD</code> inside your local{' '}
                <code className="font-mono text-slate-700">.env</code> file.
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoSyncJson}
              onChange={(e) => setAutoSyncJson(e.target.checked)}
              className="rounded border-slate-300 text-[#1D4ED8]"
            />
            <span>
              Automatically mirror every MySQL write operation to{' '}
              <code className="font-mono text-slate-800">data/bis_db.json</code> in Dual Mode
            </span>
          </label>

          {testResult && (
            <div
              className={`px-4 py-3 rounded-lg border text-xs ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {testResult.ok ? (
                <p>
                  Connection succeeded · {testResult.version} · Schema "{mysqlDatabase}"{' '}
                  {testResult.databaseExists
                    ? `exists (${testResult.tablesCount} tables)`
                    : 'does not exist yet — click Initialize MySQL Schema to create it'}
                  .
                </p>
              ) : (
                <p>Connection failed: {testResult.error}</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {busyAction === 'test' ? 'Testing...' : 'Test MySQL Connection'}
            </button>
            <button
              type="button"
              onClick={handleInitializeMysql}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <HardDrive className="w-3.5 h-3.5" />
              {busyAction === 'init-mysql'
                ? 'Initializing bis_db...'
                : 'Initialize & Seed MySQL'}
            </button>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer whitespace-nowrap ml-auto disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {busyAction === 'save' ? 'Applying...' : 'Save & Switch Engine'}
            </button>
          </div>
        </form>

        {/* Sync Controls & Record Parity Table */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="font-display text-base font-bold text-[#0F2137]">
              MySQL → JSON Reflection Parity
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              <code className="font-mono">data/bis_db.json</code> automatically mirrors MySQL after
              every change and refresh. You can also force a reflection or restore from JSON.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => handleSync('mysql-to-json')}
              disabled={busyAction !== null}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {busyAction === 'mysql-to-json'
                ? 'Refreshing Reflection...'
                : 'Refresh Reflection (MySQL → JSON)'}
            </button>
            <button
              type="button"
              onClick={() => handleSync('json-to-mysql')}
              disabled={busyAction !== null}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-slate-500" />
              {busyAction === 'json-to-mysql'
                ? 'Restoring JSON → MySQL...'
                : 'Restore Backup (JSON → MySQL)'}
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-3.5 py-2.5">Table</th>
                  <th className="text-right font-semibold px-3.5 py-2.5">Active</th>
                  <th className="text-right font-semibold px-3.5 py-2.5">JSON File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Object.keys(TABLE_LABELS).map((tbl) => {
                  const activeCnt = diag?.activeTableCounts?.[tbl] ?? 0;
                  const jsonCnt = diag?.jsonStatus.tableCounts?.[tbl] ?? 0;
                  const matched = activeCnt === jsonCnt;
                  return (
                    <tr key={tbl} className="hover:bg-slate-50/60">
                      <td className="px-3.5 py-2 font-medium text-slate-800">
                        {TABLE_LABELS[tbl]}
                        <span className="ml-1.5 text-[11px] font-mono text-slate-400">{tbl}</span>
                      </td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums text-slate-900">
                        {activeCnt}
                      </td>
                      <td
                        className={`px-3.5 py-2 text-right font-mono tabular-nums ${
                          matched ? 'text-emerald-700' : 'text-amber-700 font-semibold'
                        }`}
                      >
                        {jsonCnt}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Wipe Data / Reset Configuration */}
      <section className="bg-white border border-red-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-red-100 pb-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-red-900">
              Wipe All Database Records
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl">
              Permanently delete stored records from the JSON data file and/or the configured MySQL
              database ({diag?.config.mysqlDatabase || 'bis_db'}) and reset ID counters. Download a
              JSON backup first if you may need to restore records later.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadJsonBackup}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Backup First
          </button>
        </div>

        {wipeFeedback && (
          <div
            className={`px-4 py-3 rounded-lg border text-xs flex items-start gap-2.5 ${
              wipeFeedback.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : wipeFeedback.kind === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {wipeFeedback.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : wipeFeedback.kind === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span>{wipeFeedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Storage Target to Wipe
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      value: 'both',
                      title: 'JSON & MySQL',
                      desc: 'Clears both data/bis_db.json and MySQL tables',
                    },
                    {
                      value: 'json',
                      title: 'JSON File Only',
                      desc: 'Clears only data/bis_db.json records',
                    },
                    {
                      value: 'mysql',
                      title: 'MySQL Only',
                      desc: `Clears only MySQL (${diag?.config.mysqlDatabase || 'bis_db'})`,
                    },
                  ] as const
                ).map((opt) => {
                  const selected = wipeTarget === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setWipeTarget(opt.value)}
                      className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-red-600 bg-red-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <p
                        className={`text-xs font-bold ${
                          selected ? 'text-red-800' : 'text-[#0F2137]'
                        }`}
                      >
                        {opt.title}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preserveAdminAccount}
                  onChange={(e) => setPreserveAdminAccount(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-red-600"
                />
                <span>
                  <span className="font-medium text-slate-900">
                    Keep my current Administrator account and active session
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Uncheck to perform a full wipe of all user accounts and sign out immediately.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preserveSystemSettings}
                  onChange={(e) => setPreserveSystemSettings(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-red-600"
                />
                <span>
                  <span className="font-medium text-slate-900">
                    Keep barangay identity and logo settings
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Uncheck to reset barangay name, address, title, and seal back to defaults.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-red-100 pt-4 lg:pt-0 lg:pl-6">
            <div className="space-y-1.5 text-xs text-slate-600">
              <p className="font-semibold text-red-900">Action cannot be undone</p>
              <p className="leading-relaxed">
                This removes residents, households, officials, documents, requests, payments,
                cedulas, blotter cases, summons, businesses, ID cards, and medical records. Table
                structures remain intact so you can add fresh records immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setWipeConfirmPhrase('');
                setWipeModalOpen(true);
              }}
              disabled={busyAction !== null}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {busyAction === 'wipe' ? 'Wiping Data...' : 'Wipe Data...'}
            </button>
          </div>
        </div>
      </section>

      {/* Typed Confirmation Modal */}
      {wipeModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wipe-modal-title"
        >
          <form
            onSubmit={handleConfirmWipe}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-lg"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 id="wipe-modal-title" className="font-display text-base font-bold text-[#0F2137]">
                  Confirm Permanent Data Wipe
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  You are about to erase all records from{' '}
                  <span className="font-semibold text-slate-900">
                    {wipeTarget === 'both'
                      ? `both data/bis_db.json and MySQL (${diag?.config.mysqlDatabase || 'bis_db'})`
                      : wipeTarget === 'json'
                        ? 'data/bis_db.json'
                        : `MySQL (${diag?.config.mysqlDatabase || 'bis_db'})`}
                  </span>
                  .
                  {preserveAdminAccount
                    ? ' Your Administrator account will stay signed in.'
                    : ' All accounts (including yours) will be deleted and you will be signed out.'}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wipe-confirm-input" className="block text-xs font-medium text-slate-700">
                Type <span className="font-mono font-bold text-red-700">WIPE ALL DATA</span> to confirm
              </label>
              <input
                id="wipe-confirm-input"
                type="text"
                value={wipeConfirmPhrase}
                onChange={(e) => setWipeConfirmPhrase(e.target.value)}
                placeholder="WIPE ALL DATA"
                autoComplete="off"
                autoFocus
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setWipeModalOpen(false);
                  setWipeConfirmPhrase('');
                }}
                disabled={busyAction === 'wipe'}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={wipeConfirmPhrase.trim() !== 'WIPE ALL DATA' || busyAction === 'wipe'}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {busyAction === 'wipe' ? 'Wiping...' : 'Permanently Wipe Data'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
