import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuthUser, Resident, StaffOfficial, UserRole } from '../types';

const ALL_ROLES: UserRole[] = [
  'Admin',
  'Clerk',
  'Survey Personnel',
  'Treasurer',
  'Barangay Responder',
  'Barangay Health Worker',
];

interface UsersModuleProps {
  currentUserId: number;
  onOpenOfficials?: () => void;
  onOpenOrgChart?: () => void;
}

export function UsersModule({
  currentUserId,
  onOpenOfficials,
  onOpenOrgChart,
}: UsersModuleProps) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [officials, setOfficials] = useState<StaffOfficial[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [newUser, setNewUser] = useState({
    complete_name: '',
    contact: '',
    role: 'Clerk' as UserRole,
    username: '',
    password: '',
  });
  const [newOfficial, setNewOfficial] = useState({
    resCode: '',
    position: 'Barangay Kagawad',
    committee: '',
  });

  async function loadAll() {
    try {
      const [uRows, oRows, rRows] = await Promise.all([
        apiFetch<AuthUser[]>('/api/users'),
        apiFetch<StaffOfficial[]>('/api/officials'),
        apiFetch<Resident[]>('/api/residents'),
      ]);
      setUsers(uRows);
      setOfficials(oRows);
      setResidents(rRows);
      if (!newOfficial.resCode && rRows.length > 0) {
        setNewOfficial((p) => ({ ...p, resCode: rRows[0].code }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load administration data.');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function createUser(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/users', { method: 'POST', body: JSON.stringify(newUser) });
      setNewUser({ complete_name: '', contact: '', role: 'Clerk', username: '', password: '' });
      setNotice('Staff account created with hashed password.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create staff user.');
    }
  }

  async function toggleStatus(u: AuthUser) {
    try {
      const next = u.status === 'Active' ? 'Inactive' : 'Active';
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setNotice(`${u.username} marked as ${next}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    }
  }

  async function changeRole(u: AuthUser, role: UserRole) {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setNotice(`Updated ${u.username} role to ${role}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role.');
    }
  }

  async function addOfficial(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/officials', { method: 'POST', body: JSON.stringify(newOfficial) });
      setNewOfficial((p) => ({ ...p, committee: '' }));
      setNotice('Barangay official added to authorized signatories list.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add official.');
    }
  }

  async function deleteOfficial(code: string) {
    await apiFetch(`/api/officials/${encodeURIComponent(code)}`, { method: 'DELETE' });
    await loadAll();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Administration · Role-Based Access Control</p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Staff User Accounts
          </h1>
        </div>
        {(onOpenOfficials || onOpenOrgChart) && (
          <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
            {onOpenOfficials && (
              <button
                type="button"
                onClick={onOpenOfficials}
                className="px-3.5 py-2 font-medium text-[#0F2137] bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
              >
                Staff & Officials (Residents)
              </button>
            )}
            {onOpenOrgChart && (
              <button
                type="button"
                onClick={onOpenOrgChart}
                className="px-3.5 py-2 font-medium text-[#0F2137] bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
              >
                Organizational Chart
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Staff Accounts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-sm font-bold text-[#0F2137]">
              Staff User Accounts ({users.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-6">Name / Username</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-6">
                      <div className="font-medium text-[#0F2137]">{u.complete_name}</div>
                      <div className="text-xs font-mono text-slate-500">
                        @{u.username}{u.contact ? ` · ${u.contact}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        disabled={u.id === currentUserId}
                        onChange={(e) => changeRole(u, e.target.value as UserRole)}
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white disabled:bg-slate-100"
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span className={u.status === 'Active' ? 'text-[#15803D]' : 'text-slate-400'}>
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right text-xs">
                      {u.id === currentUserId ? (
                        <span className="text-slate-400">Current session</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleStatus(u)}
                          className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form onSubmit={createUser} className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-6 space-y-3.5 text-xs h-fit">
          <h2 className="font-display text-sm font-bold text-[#0F2137]">Add Staff Account</h2>
          <input required placeholder="Full Name *" value={newUser.complete_name} onChange={(e) => setNewUser({ ...newUser, complete_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          <input placeholder="Contact Number" value={newUser.contact} onChange={(e) => setNewUser({ ...newUser, contact: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <input required placeholder="Username *" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md" />
          <input type="password" required minLength={8} placeholder="Password (min 8 chars) *" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            Create Staff User
          </button>
        </form>
      </div>

      {/* Barangay Officials (staffOfficial table for Kagawad bypass & certificate signatory) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-sm font-bold text-[#0F2137]">
              Barangay Officials & Bypass Approvers ({officials.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Active officials appear as certificate signatories and attending Kagawads for document fee bypass approval.
            </p>
          </div>
          <div className="divide-y divide-slate-200">
            {officials.map((o) => (
              <div key={o.code} className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-medium text-[#0F2137]">
                    Hon. {o.fullName} · <span className="font-mono text-xs text-slate-400">{o.code}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {o.position}{o.committee ? ` · ${o.committee}` : ''}
                  </p>
                </div>
                <button type="button" onClick={() => deleteOfficial(o.code)} className="text-slate-400 hover:text-[#B91C1C] cursor-pointer" title="Remove official">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={addOfficial} className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-6 space-y-3.5 text-xs h-fit">
          <h2 className="font-display text-sm font-bold text-[#0F2137]">Appoint Barangay Official</h2>
          <select required value={newOfficial.resCode} onChange={(e) => setNewOfficial({ ...newOfficial, resCode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
            {residents.map((r) => (
              <option key={r.code} value={r.code}>{r.lastName}, {r.firstName} ({r.code})</option>
            ))}
          </select>
          <select
            required
            value={newOfficial.position}
            onChange={(e) => setNewOfficial({ ...newOfficial, position: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
          >
            <option value="Punong Barangay">Punong Barangay</option>
            <option value="Barangay Kagawad">Barangay Kagawad</option>
            <option value="SK Chairman">SK Chairman</option>
            <option value="Barangay Secretary">Barangay Secretary</option>
            <option value="Barangay Treasurer">Barangay Treasurer</option>
          </select>
          <input placeholder="Committee Assignment" value={newOfficial.committee} onChange={(e) => setNewOfficial({ ...newOfficial, committee: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          <button type="submit" className="w-full py-2 font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md cursor-pointer">
            Add Official
          </button>
        </form>
      </div>
    </div>
  );
}
