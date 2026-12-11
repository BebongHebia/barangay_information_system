import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, formatDate, readFileAsDataUrl } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import type { SystemSettings } from '../types';
import { BarangaySeal } from './BarangaySeal';

export function SystemSettingsModule() {
  const { settings, setSettings } = useSystemSettings();
  const [form, setForm] = useState<Omit<SystemSettings, 'logoUrl' | 'updatedAt'>>({
    barangayName: settings.barangayName,
    systemTitle: settings.systemTitle,
    municipality: settings.municipality,
    province: settings.province,
    region: settings.region,
    address: settings.address,
    zipCode: settings.zipCode,
    contactNo: settings.contactNo,
    email: settings.email,
    officeHours: settings.officeHours,
    punongBarangay: settings.punongBarangay,
    tagline: settings.tagline,
  });
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm({
      barangayName: settings.barangayName,
      systemTitle: settings.systemTitle,
      municipality: settings.municipality,
      province: settings.province,
      region: settings.region,
      address: settings.address,
      zipCode: settings.zipCode,
      contactNo: settings.contactNo,
      email: settings.email,
      officeHours: settings.officeHours,
      punongBarangay: settings.punongBarangay,
      tagline: settings.tagline,
    });
  }, [settings]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const updated = await apiFetch<SystemSettings>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      setSettings(updated);
      setNotice('Barangay configuration updated across all sub-systems and printable forms.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save system configuration.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please upload a PNG, JPEG, or WEBP image (SVG files are not allowed).');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Logo image must be 2 MB or smaller.');
      e.target.value = '';
      return;
    }
    setUploadingLogo(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const updated = await apiFetch<SystemSettings>('/api/settings/logo', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setSettings(updated);
      setNotice('Official barangay logo uploaded and applied system-wide.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  }

  async function handleRemoveLogo() {
    setError('');
    setNotice('');
    setUploadingLogo(true);
    try {
      const updated = await apiFetch<SystemSettings>('/api/settings/logo', {
        method: 'DELETE',
      });
      setSettings(updated);
      setNotice('Custom logo removed. Default barangay seal restored.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove custom logo.');
    } finally {
      setUploadingLogo(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Administration · Global Barangay Identity, Logo & Letterhead Configuration
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            System Configuration
          </h1>
        </div>
        {settings.updatedAt && (
          <p className="text-xs font-mono text-slate-400 tabular-nums">
            Last updated: {formatDate(settings.updatedAt)}
          </p>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Logo Upload & Live Letterhead Preview */}
        <div className="xl:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div>
              <h2 className="font-display text-sm font-bold text-[#0F2137]">
                Official Barangay Seal / Logo
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Shown on the landing page, navigation bars, ID cards, summons, verdicts, permits, and PDF certificates.
              </p>
            </div>

            <div className="flex flex-col items-center justify-center p-6 bg-slate-50 border border-dashed border-slate-300 rounded-lg gap-3">
              <BarangaySeal className="w-24 h-24 shadow-sm" />
              <p className="text-[11px] text-slate-500 text-center">
                {settings.logoUrl ? 'Custom logo active' : 'Using default civic emblem'} · PNG, JPEG, or WEBP (max 2 MB)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={() => fileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-md whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingLogo ? 'Uploading...' : settings.logoUrl ? 'Replace Logo' : 'Upload Logo'}
              </button>
              {settings.logoUrl && (
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={handleRemoveLogo}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#B91C1C] border border-red-200 hover:bg-red-50 disabled:opacity-60 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Live Letterhead Preview */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Live Letterhead Preview
            </p>
            <div className="border border-[#0F2137] rounded-md p-4 bg-white">
              <div className="flex items-center gap-3 pb-3 border-b border-[#0F2137]">
                <BarangaySeal className="w-11 h-11 shrink-0" />
                <div className="text-center flex-1 min-w-0">
                  <p className="text-[10px] text-slate-600 truncate">Republic of the Philippines</p>
                  <p className="text-[10px] text-slate-600 truncate">
                    Province of {form.province || '—'} · Municipality of {form.municipality || '—'}
                  </p>
                  <p className="font-display text-xs font-bold text-[#0F2137] truncate mt-0.5">
                    {(form.barangayName || 'BARANGAY NAME').toUpperCase()}
                  </p>
                </div>
              </div>
              <div className="pt-2.5 text-[10px] text-slate-500 space-y-0.5 text-center">
                <p className="truncate">{form.address}</p>
                <p className="truncate">
                  {form.contactNo}
                  {form.contactNo && form.email ? ' · ' : ''}
                  {form.email}
                </p>
                <p className="font-semibold text-[#0F2137] pt-1 truncate">{form.punongBarangay}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Identity, Location & Contact Form */}
        <form
          onSubmit={handleSave}
          className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-6 text-xs"
        >
          <div>
            <h2 className="font-display text-sm font-bold text-[#0F2137] pb-2 border-b border-slate-200">
              Barangay Identity & System Title
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Barangay Name *</label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.barangayName}
                  onChange={(e) => setForm({ ...form, barangayName: e.target.value })}
                  placeholder="e.g. Barangay San Isidro"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">System Title *</label>
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={form.systemTitle}
                  onChange={(e) => setForm({ ...form, systemTitle: e.target.value })}
                  placeholder="e.g. Barangay Management Information System"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Default Signatory / Punong Barangay *
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={140}
                  value={form.punongBarangay}
                  onChange={(e) => setForm({ ...form, punongBarangay: e.target.value })}
                  placeholder="e.g. Hon. Roberto M. Dela Cruz"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Used as the default signatory on ID cards, Lupon summons, verdicts, and official certificates.
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Portal Tagline / Subtitle
                </label>
                <textarea
                  rows={2}
                  maxLength={320}
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  placeholder="Short description displayed on the landing page carousel and portal headers..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <h2 className="font-display text-sm font-bold text-[#0F2137] pb-2 border-b border-slate-200">
              Location & Official Address
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">City / Municipality *</label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={form.municipality}
                  onChange={(e) => setForm({ ...form, municipality: e.target.value })}
                  placeholder="e.g. Calauan"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Province *</label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={form.province}
                  onChange={(e) => setForm({ ...form, province: e.target.value })}
                  placeholder="e.g. Laguna"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Region</label>
                <input
                  maxLength={120}
                  value={form.region}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  placeholder="e.g. Region IV-A (CALABARZON)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">ZIP / Postal Code</label>
                <input
                  maxLength={20}
                  value={form.zipCode}
                  onChange={(e) => setForm({ ...form, zipCode: e.target.value })}
                  placeholder="e.g. 4012"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Full Barangay Hall Address *</label>
                <input
                  required
                  minLength={4}
                  maxLength={260}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Street / Purok, Highway, Barangay, Municipality, Province"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <h2 className="font-display text-sm font-bold text-[#0F2137] pb-2 border-b border-slate-200">
              Contact Information & Office Hours
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Hotline / Telephone No.</label>
                <input
                  maxLength={80}
                  value={form.contactNo}
                  onChange={(e) => setForm({ ...form, contactNo: e.target.value })}
                  placeholder="e.g. (049) 568-0142"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Official Email Address</label>
                <input
                  type="email"
                  maxLength={140}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="e.g. barangay@gov.ph"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Office Hours</label>
                <input
                  maxLength={140}
                  value={form.officeHours}
                  onChange={(e) => setForm({ ...form, officeHours: e.target.value })}
                  placeholder="e.g. Monday - Friday, 8:00 AM - 5:00 PM"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() =>
                setForm({
                  barangayName: settings.barangayName,
                  systemTitle: settings.systemTitle,
                  municipality: settings.municipality,
                  province: settings.province,
                  region: settings.region,
                  address: settings.address,
                  zipCode: settings.zipCode,
                  contactNo: settings.contactNo,
                  email: settings.email,
                  officeHours: settings.officeHours,
                  punongBarangay: settings.punongBarangay,
                  tagline: settings.tagline,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-600 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Discard Changes
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 font-semibold text-white bg-[#0F2137] hover:bg-slate-800 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
