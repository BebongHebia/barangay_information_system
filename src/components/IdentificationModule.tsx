import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  CheckCircle2,
  Download,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, apiFetchBlob, formatDate, readFileAsDataUrl } from '../lib/api';
import { triggerModalPrint } from '../lib/print';
import { useSystemSettings } from '../lib/settings';
import type { Resident, ResidentIdCard, SystemSettings } from '../types';
import { AuthImage } from './AuthImage';
import { BarangaySeal } from './BarangaySeal';
import { CameraCaptureModal } from './CameraCaptureModal';

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) return lines;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

/**
 * Generates a high-resolution (300 DPI CR80) printable PNG sheet containing both
 * Front & Back sides of the Barangay ID card with dashed cut guides.
 */
async function exportPrintableIdSheetPng(
  card: ResidentIdCard,
  qrDataUrl: string,
  settings: SystemSettings,
  photoSrc: string | null
): Promise<void> {
  // CR80 @ ~300 DPI: 1011 x 638 px per card
  const cw = 1011;
  const ch = 638;
  const pad = 70;
  const gap = 64;
  const canvas = document.createElement('canvas');
  canvas.width = pad * 2 + cw * 2 + gap;
  canvas.height = pad * 2 + ch + 90;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Sheet header
  ctx.fillStyle = '#0F2137';
  ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${settings.barangayName} — Official Resident ID Card Sheet (${card.cardCode})`,
    pad,
    56
  );
  ctx.fillStyle = '#64748B';
  ctx.font = '20px monospace';
  ctx.fillText('CR80 Standard Size: 85.6mm × 53.98mm · Cut along dashed lines', pad, 88);

  // Preload resident portrait (via authenticated blob), QR image, and custom logo
  let photoObjUrl: string | null = null;
  let photoImg: HTMLImageElement | null = null;
  if (photoSrc) {
    try {
      const blob = await apiFetchBlob(photoSrc);
      photoObjUrl = URL.createObjectURL(blob);
      photoImg = await loadImageElement(photoObjUrl);
    } catch {
      photoImg = null;
    }
  }
  const qrImg = qrDataUrl ? await loadImageElement(qrDataUrl) : null;
  const logoImg = settings.logoUrl ? await loadImageElement(settings.logoUrl) : null;

  const topY = 128;
  const fx = pad;
  const bx = pad + cw + gap;

  // Dashed cut guides
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(fx - 12, topY - 12, cw + 24, ch + 24);
  ctx.strokeRect(bx - 12, topY - 12, cw + 24, ch + 24);
  ctx.restore();

  // ---- FRONT CARD ----
  ctx.save();
  drawRoundedRect(ctx, fx, topY, cw, ch, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.clip();

  // Navy header band
  ctx.fillStyle = '#0F2137';
  ctx.fillRect(fx, topY, cw, 162);
  ctx.fillStyle = '#C8A24A';
  ctx.fillRect(fx, topY + 162, cw, 10);

  // Seal / Logo circle
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(fx + 88, topY + 81, 52, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(fx + 36, topY + 29, 104, 104);
    ctx.drawImage(logoImg, fx + 36, topY + 29, 104, 104);
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.arc(fx + 88, topY + 81, 48, 0, Math.PI * 2);
    ctx.fillStyle = '#1D4ED8';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#C8A24A';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BRGY', fx + 88, topY + 90);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '21px sans-serif';
  ctx.fillText(
    `Republic of the Philippines · ${settings.municipality}, ${settings.province}`,
    fx + 162,
    topY + 56
  );
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(settings.barangayName.toUpperCase().slice(0, 34), fx + 162, topY + 100);
  ctx.fillStyle = '#E6C97A';
  ctx.font = '600 22px sans-serif';
  ctx.fillText('Official Resident Identification Card', fx + 162, topY + 134);

  // Resident portrait frame
  const px = fx + 44;
  const py = topY + 216;
  const pw = 236;
  const ph = 290;
  ctx.save();
  drawRoundedRect(ctx, px, py, pw, ph, 14);
  ctx.fillStyle = '#E2E8F0';
  ctx.fill();
  ctx.clip();
  if (photoImg) {
    const scale = Math.max(pw / photoImg.width, ph / photoImg.height);
    const dw = photoImg.width * scale;
    const dh = photoImg.height * scale;
    ctx.drawImage(photoImg, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
  } else {
    const initials = (card.residentName || 'R')
      .split(' ')
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
    ctx.fillStyle = '#0F2137';
    ctx.font = 'bold 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(initials, px + pw / 2, py + ph / 2 + 24);
    ctx.textAlign = 'left';
  }
  ctx.restore();
  drawRoundedRect(ctx, px, py, pw, ph, 14);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Details right column
  const dx = px + pw + 40;
  const dMaxW = cw - (dx - fx) - 36;
  ctx.fillStyle = '#1D4ED8';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(card.cardCode, dx, py + 32);

  ctx.fillStyle = '#0F2137';
  ctx.font = 'bold 40px sans-serif';
  const nameLines = wrapCanvasText(ctx, card.residentName || '', dMaxW, 2);
  let ny = py + 84;
  for (const ln of nameLines) {
    ctx.fillText(ln, dx, ny);
    ny += 46;
  }

  ctx.fillStyle = '#475569';
  ctx.font = '24px sans-serif';
  const addrLines = wrapCanvasText(ctx, card.address || '', dMaxW, 2);
  let ay = ny + 12;
  for (const ln of addrLines) {
    ctx.fillText(ln, dx, ay);
    ay += 32;
  }

  const metaY = topY + 462;
  ctx.fillStyle = '#64748B';
  ctx.font = '20px sans-serif';
  ctx.fillText('Birthdate', dx, metaY);
  ctx.fillText('Blood / Sex', dx + 320, metaY);
  ctx.fillStyle = '#0F2137';
  ctx.font = 'bold 25px monospace';
  ctx.fillText(formatDate(card.bday), dx, metaY + 34);
  ctx.fillText(`${card.bloodType || '—'} · ${card.sex?.[0] || '—'}`, dx + 320, metaY + 34);

  // Footer band
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(fx, topY + ch - 82, cw, 82);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fx, topY + ch - 82);
  ctx.lineTo(fx + cw, topY + ch - 82);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '24px monospace';
  ctx.fillText(`Valid Until: ${formatDate(card.expiryDate)}`, fx + 44, topY + ch - 32);

  const isBad = card.computedState === 'Expired' || card.computedState === 'Revoked';
  ctx.fillStyle = isBad ? '#B91C1C' : '#15803D';
  ctx.font = 'bold 25px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(card.computedState || 'Active', fx + cw - 44, topY + ch - 32);
  ctx.textAlign = 'left';
  ctx.restore();

  drawRoundedRect(ctx, fx, topY, cw, ch, 28);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 3;
  ctx.stroke();

  // ---- BACK CARD ----
  ctx.save();
  drawRoundedRect(ctx, bx, topY, cw, ch, 28);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.clip();

  ctx.fillStyle = '#0F2137';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('In Case of Emergency', bx + 48, topY + 76);

  ctx.fillStyle = '#334155';
  ctx.font = '26px sans-serif';
  ctx.fillText((card.emergencyContact || '—').slice(0, 32), bx + 48, topY + 120);
  ctx.font = 'bold 26px monospace';
  ctx.fillText(card.emergencyPhone || '—', bx + 48, topY + 160);

  ctx.fillStyle = '#475569';
  ctx.font = '24px sans-serif';
  ctx.fillText(`Civil Status: ${card.civilStatus || '—'}`, bx + 48, topY + 236);
  ctx.font = '23px monospace';
  ctx.fillText(`Resident ID: ${card.resCode}`, bx + 48, topY + 276);
  ctx.fillText(`Issued: ${formatDate(card.issuedAt)}`, bx + 48, topY + 316);

  // QR Box
  const qx = bx + cw - 320;
  const qy = topY + 46;
  drawRoundedRect(ctx, qx, qy, 272, 300, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (qrImg) {
    ctx.drawImage(qrImg, qx + 20, qy + 18, 232, 232);
  }
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(card.cardCode, qx + 136, qy + 280);
  ctx.textAlign = 'left';

  // Bottom line + disclaimer + signatory
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx + 48, topY + ch - 180);
  ctx.lineTo(bx + cw - 48, topY + ch - 180);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '21px sans-serif';
  const disclaimer = `This card certifies residency in ${settings.barangayName}. If found, please return to ${settings.address}.`;
  const discLines = wrapCanvasText(ctx, disclaimer, 520, 4);
  let dcy = topY + ch - 134;
  for (const ln of discLines) {
    ctx.fillText(ln, bx + 48, dcy);
    dcy += 29;
  }

  ctx.strokeStyle = '#0F2137';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(bx + cw - 360, topY + ch - 84);
  ctx.lineTo(bx + cw - 48, topY + ch - 84);
  ctx.stroke();
  ctx.fillStyle = '#0F2137';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(settings.punongBarangay.toUpperCase().slice(0, 28), bx + cw - 204, topY + ch - 96);
  ctx.fillStyle = '#64748B';
  ctx.font = '20px sans-serif';
  ctx.fillText('Punong Barangay', bx + cw - 204, topY + ch - 54);
  ctx.textAlign = 'left';
  ctx.restore();

  drawRoundedRect(ctx, bx, topY, cw, ch, 28);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (photoObjUrl) URL.revokeObjectURL(photoObjUrl);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `${card.cardCode}-ID-Sheet.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function IdentificationModule({
  navSection,
}: {
  navSection?: 'all' | 'expiring' | 'verify';
}) {
  const { settings } = useSystemSettings();
  const [cards, setCards] = useState<ResidentIdCard[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [photoNonce, setPhotoNonce] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [issueOpen, setIssueOpen] = useState(false);
  const [issueForm, setIssueForm] = useState({
    resCode: '',
    validityYears: '1',
    emergencyContact: '',
    emergencyPhone: '',
  });

  const [cameraOpen, setCameraOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [showCutLines, setShowCutLines] = useState(true);
  const [exportingPng, setExportingPng] = useState(false);

  const [verifyInput, setVerifyInput] = useState('');
  const [verifyOut, setVerifyOut] = useState<{ valid: boolean; message: string } | null>(null);

  async function loadAll(preferredCode?: string) {
    setLoading(true);
    try {
      const [idRows, resRows] = await Promise.all([
        apiFetch<ResidentIdCard[]>('/api/ids'),
        apiFetch<Resident[]>('/api/residents'),
      ]);
      setCards(idRows);
      setResidents(resRows);
      const next = preferredCode || selectedCode || idRows[0]?.cardCode || null;
      setSelectedCode(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load ID cards.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  // Close print preview on Escape
  useEffect(() => {
    if (!printModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrintModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [printModalOpen]);

  const selected = cards.find((c) => c.cardCode === selectedCode) || null;
  const selectedPhotoSrc = selected?.photoUrl
    ? `${selected.photoUrl}${photoNonce ? `?t=${photoNonce}` : ''}`
    : null;

  useEffect(() => {
    let active = true;
    if (!selected) {
      setQrDataUrl('');
      return;
    }
    const issuerSlug = `${settings.barangayName}-${settings.municipality}`
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const payload = JSON.stringify({
      issuer: issuerSlug || 'BARANGAY-ID',
      cardCode: selected.cardCode,
      resCode: selected.resCode,
      name: selected.residentName,
      validUntil: selected.expiryDate,
    });
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      color: { dark: '#0F2137', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [
    selected?.cardCode,
    selected?.expiryDate,
    selected?.residentName,
    selected?.resCode,
    settings.barangayName,
    settings.municipality,
  ]);

  async function handleIssue(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ cardCode: string }>('/api/ids', {
        method: 'POST',
        body: JSON.stringify({
          resCode: issueForm.resCode,
          validityYears: Number(issueForm.validityYears),
          emergencyContact: issueForm.emergencyContact,
          emergencyPhone: issueForm.emergencyPhone,
        }),
      });
      setIssueOpen(false);
      setNotice(`Issued new QR Barangay ID card ${res.cardCode}.`);
      await loadAll(res.cardCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue ID card.');
    }
  }

  async function handleRenew(card: ResidentIdCard, years = 1) {
    try {
      await apiFetch(`/api/ids/${encodeURIComponent(card.cardCode)}/renew`, {
        method: 'POST',
        body: JSON.stringify({ validityYears: years }),
      });
      setNotice(`Renewed ID ${card.cardCode} for ${years} year${years > 1 ? 's' : ''}.`);
      await loadAll(card.cardCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Renewal failed.');
    }
  }

  async function handleToggleRevoke(card: ResidentIdCard) {
    const next = card.status === 'Active' ? 'Revoked' : 'Active';
    await apiFetch(`/api/ids/${encodeURIComponent(card.cardCode)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    setNotice(`Marked ${card.cardCode} as ${next}.`);
    await loadAll(card.cardCode);
  }

  async function saveResidentPhotoDataUrl(resCode: string, dataUrl: string) {
    await apiFetch(`/api/residents/${encodeURIComponent(resCode)}/photo`, {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    });
    setPhotoNonce(Date.now());
    setNotice('Updated ID card resident photograph.');
    await loadAll(selectedCode || undefined);
  }

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>, resCode: string) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await saveResidentPhotoDataUrl(resCode, dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleDownloadPng() {
    if (!selected) return;
    setExportingPng(true);
    try {
      await exportPrintableIdSheetPng(selected, qrDataUrl, settings, selectedPhotoSrc);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate printable PNG.');
    } finally {
      setExportingPng(false);
    }
  }

  async function handleQuickVerify(e: FormEvent) {
    e.preventDefault();
    const cleaned = verifyInput.trim();
    if (!cleaned) return;
    try {
      const res = await apiFetch<{
        valid: boolean;
        state: string;
        residentName: string;
        expiryDate: string;
      }>(`/api/verify-id/${encodeURIComponent(cleaned)}`);
      setVerifyOut({
        valid: res.valid,
        message: `${res.residentName} — ${res.state} (valid until ${formatDate(res.expiryDate)})`,
      });
    } catch (err) {
      setVerifyOut({
        valid: false,
        message: err instanceof Error ? err.message : 'Card code not found.',
      });
    }
  }

  const visibleCards =
    navSection === 'expiring'
      ? cards.filter(
          (c) =>
            c.computedState === 'Expiring Soon' ||
            c.computedState === 'Expired' ||
            c.computedState === 'Revoked'
        )
      : cards;

  function renderFrontCard(card: ResidentIdCard, exactPrintSize = false) {
    const initials = (card.residentName || 'R')
      .split(' ')
      .map((p) => p[0])
      .slice(0, 2)
      .join('');
    return (
      <div
        className={`${
          exactPrintSize ? 'cr80-print-card' : 'w-full max-w-[360px] aspect-[1.586/1]'
        } rounded-xl overflow-hidden border border-slate-300 bg-white flex flex-col justify-between shadow-sm print:shadow-none print-break-avoid`}
      >
        <div className="bg-[#0F2137] text-white px-3.5 py-2 flex items-center gap-2.5 border-b-2 border-[#C8A24A]">
          <BarangaySeal className="w-8 h-8 shrink-0" />
          <div className="leading-tight min-w-0">
            <p className="text-[8px] text-slate-300 truncate">
              Republic of the Philippines · {settings.municipality}, {settings.province}
            </p>
            <p className="font-display text-[11px] font-bold tracking-wide truncate">
              {settings.barangayName.toUpperCase()}
            </p>
            <p className="text-[8px] text-[#E6C97A] font-medium truncate">
              Official Resident Identification Card
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2.5 flex gap-3 items-center flex-1 min-h-0">
          <AuthImage
            src={selectedPhotoSrc}
            alt={card.residentName || 'Resident'}
            initials={initials}
            className={`${
              exactPrintSize ? 'w-[20mm] h-[25mm]' : 'w-[74px] h-[88px]'
            } rounded-md border border-slate-300 text-lg shrink-0`}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-mono text-[9.5px] text-[#1D4ED8] font-semibold truncate">
              {card.cardCode}
            </p>
            <p className="font-display text-[13px] font-bold text-[#0F2137] leading-tight truncate">
              {card.residentName}
            </p>
            <p className="text-[9px] text-slate-600 line-clamp-2 leading-snug">
              {card.address}
            </p>
            <div className="grid grid-cols-2 gap-1 pt-1 text-[8.5px] text-slate-500">
              <div>
                <span className="block text-[7.5px]">Birthdate</span>
                <span className="font-mono text-[#0F2137]">{formatDate(card.bday)}</span>
              </div>
              <div>
                <span className="block text-[7.5px]">Blood / Sex</span>
                <span className="font-mono text-[#0F2137]">
                  {card.bloodType} · {card.sex?.[0]}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-3.5 py-1.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[8.5px]">
          <span className="font-mono text-slate-600">
            Valid Until: <strong className="text-[#0F2137]">{formatDate(card.expiryDate)}</strong>
          </span>
          <span
            className={`font-semibold ${
              card.computedState === 'Expired' || card.computedState === 'Revoked'
                ? 'text-[#B91C1C]'
                : 'text-[#15803D]'
            }`}
          >
            {card.computedState}
          </span>
        </div>
      </div>
    );
  }

  function renderBackCard(card: ResidentIdCard, exactPrintSize = false) {
    return (
      <div
        className={`${
          exactPrintSize ? 'cr80-print-card' : 'w-full max-w-[360px] aspect-[1.586/1]'
        } rounded-xl overflow-hidden border border-slate-300 bg-[#F8FAFC] flex flex-col justify-between p-3.5 shadow-sm print:shadow-none print-break-avoid`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="space-y-1 text-[9.5px] flex-1 min-w-0">
            <p className="font-semibold text-[#0F2137]">In Case of Emergency</p>
            <p className="text-slate-700 truncate">{card.emergencyContact || '—'}</p>
            <p className="font-mono text-slate-700 truncate">{card.emergencyPhone || '—'}</p>
            <div className="pt-1 space-y-0.5">
              <p className="text-[8.5px] text-slate-500">Civil Status: {card.civilStatus}</p>
              <p className="text-[8.5px] text-slate-500 font-mono">Resident ID: {card.resCode}</p>
              <p className="text-[8.5px] text-slate-500 font-mono">
                Issued: {formatDate(card.issuedAt)}
              </p>
            </div>
          </div>
          <div className="bg-white p-1.5 border border-slate-200 rounded-md shrink-0 text-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${card.cardCode}`}
                className={exactPrintSize ? 'w-[21mm] h-[21mm]' : 'w-[84px] h-[84px]'}
              />
            ) : (
              <div
                className={`${exactPrintSize ? 'w-[21mm] h-[21mm]' : 'w-[84px] h-[84px]'} bg-slate-100`}
              />
            )}
            <p className="font-mono text-[7.5px] text-slate-500 mt-0.5">{card.cardCode}</p>
          </div>
        </div>

        <div className="pt-1.5 border-t border-slate-200 flex items-end justify-between gap-2.5">
          <p className="text-[7.5px] text-slate-500 leading-tight max-w-[175px] line-clamp-3">
            This card certifies residency in {settings.barangayName}. If found, please return to{' '}
            {settings.address}.
          </p>
          <div className="text-center shrink-0 max-w-[125px]">
            <div className="border-b border-[#0F2137] px-1.5 text-[8px] font-bold text-[#0F2137] truncate">
              {settings.punongBarangay.toUpperCase()}
            </div>
            <p className="text-[7.5px] text-slate-500">Punong Barangay</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Sub-System 06 · Camera Capture & Renewable QR Resident Identification
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Barangay Identification System
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setIssueForm({
              resCode: residents[0]?.code || '',
              validityYears: '1',
              emergencyContact: '',
              emergencyPhone: '',
            });
            setIssueOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Issue Barangay ID
        </button>
      </div>

      {error && (
        <div className="no-print flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="no-print flex items-center justify-between px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="no-print grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Issued ID Directory */}
        <div className="xl:col-span-5 space-y-4">
          <form
            onSubmit={handleQuickVerify}
            className={`bg-white rounded-lg p-4 space-y-2.5 border ${
              navSection === 'verify'
                ? 'border-[#4338CA] ring-2 ring-indigo-100'
                : 'border-slate-200'
            }`}
          >
            <label className="block text-xs font-semibold text-[#0F2137]">
              Quick QR / Control Code Verification
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder="Scan or enter BID-2026-0001..."
                className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2137] rounded-md cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                Check
              </button>
            </div>
            {verifyOut && (
              <div
                className={`flex items-center gap-1.5 text-xs ${
                  verifyOut.valid ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {verifyOut.valid ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{verifyOut.message}</span>
              </div>
            )}
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-display font-bold text-[#0F2137]">
                Issued Barangay ID Cards
              </span>
              <span className="font-mono text-slate-500 tabular-nums">{visibleCards.length}</span>
            </div>
            <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
              {loading ? (
                <p className="p-6 text-xs text-slate-500 text-center">Loading issued ID cards...</p>
              ) : visibleCards.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  {navSection === 'expiring'
                    ? 'No expiring, expired, or revoked ID cards.'
                    : 'No ID cards issued yet.'}
                </p>
              ) : (
                visibleCards.map((c) => {
                  const isSelected = c.cardCode === selectedCode;
                  const colorClass =
                    c.computedState === 'Expired' || c.computedState === 'Revoked'
                      ? 'text-[#B91C1C]'
                      : c.computedState === 'Expiring Soon'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]';
                  return (
                    <button
                      key={c.cardCode}
                      type="button"
                      onClick={() => setSelectedCode(c.cardCode)}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-500">{c.cardCode}</span>
                        <span className={`font-semibold ${colorClass}`}>{c.computedState}</span>
                      </div>
                      <p className="font-medium text-sm text-[#0F2137] mt-0.5">{c.residentName}</p>
                      <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                        Expires {formatDate(c.expiryDate)} · Renewals: {c.renewalCount}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Front & Back QR ID Card Preview Workspace */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
          {selected ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs font-mono text-slate-500">
                    {selected.cardCode} · Issued {formatDate(selected.issuedAt)}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#0F2137]">
                    {selected.residentName}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Take Photo
                  </button>
                  <label className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      className="hidden"
                      onChange={(e) => handlePhotoUpload(e, selected.resCode)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleRenew(selected, 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#15803D] border border-emerald-200 hover:bg-emerald-50 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Renew (+1 Yr)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleRevoke(selected)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    {selected.status === 'Active' ? 'Revoke' : 'Reactivate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print ID Card
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                <div>
                  <p className="text-[11px] font-medium text-slate-400 mb-2">Front Side</p>
                  {renderFrontCard(selected, false)}
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-400 mb-2">
                    Back Side (QR Verification)
                  </p>
                  {renderBackCard(selected, false)}
                </div>
              </div>

              <div className="text-xs text-slate-500 pt-2 border-t border-slate-100 flex flex-wrap justify-between gap-2 tabular-nums">
                <span>Issued by: {selected.issuedBy}</span>
                <span>Renewal count: {selected.renewalCount}</span>
              </div>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-slate-500">
              Select a Barangay ID card on the left or issue a new one.
            </p>
          )}
        </div>
      </div>

      {/* CAMERA CAPTURE MODAL (Built-in & External USB Webcam) */}
      {cameraOpen && selected && (
        <CameraCaptureModal
          residentName={selected.residentName || selected.resCode}
          onCapture={(dataUrl) => saveResidentPhotoDataUrl(selected.resCode, dataUrl)}
          onClose={() => setCameraOpen(false)}
        />
      )}

      {/* DEDICATED CR80 PRINT ID CARD PREVIEW MODAL */}
      {printModalOpen && selected && (
        <div
          className="print-modal-overlay fixed inset-0 z-50 bg-slate-900/65 flex items-start justify-center p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Print ID Card ${selected.cardCode}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrintModalOpen(false);
          }}
        >
          <div className="bg-white rounded-lg max-w-4xl w-full shadow-xl print-surface my-auto overflow-hidden">
            <div className="no-print sticky top-0 z-10 bg-white px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F2137]">
                  Printable ID Card Sheet · {selected.cardCode}
                </p>
                <p className="text-[11px] text-slate-500">
                  True CR80 dimensions (85.6mm × 53.98mm) · Full color enabled
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-md cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showCutLines}
                    onChange={(e) => setShowCutLines(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Cut Guides
                </label>
                <button
                  type="button"
                  disabled={exportingPng}
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] border border-blue-200 hover:bg-blue-50 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingPng ? 'Exporting...' : 'Download PNG (300 DPI)'}
                </button>
                <button
                  type="button"
                  onClick={() => triggerModalPrint()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Now
                </button>
                <button
                  type="button"
                  onClick={() => setPrintModalOpen(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  Close
                </button>
              </div>
            </div>

            <div className="p-8 sm:p-10 print:p-2 bg-white space-y-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 text-xs">
                <div>
                  <p className="font-display font-bold text-[#0F2137]">
                    {settings.barangayName} — Official Resident Identification Card
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selected.residentName} · Control No. {selected.cardCode} · Resident{' '}
                    {selected.resCode}
                  </p>
                </div>
                <p className="font-mono text-[10px] text-slate-500">CR80 · 85.6mm × 53.98mm</p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-8 py-4 print:gap-4 print:justify-start">
                <div className="space-y-1.5 print-break-avoid">
                  <p className="text-[10px] font-mono text-slate-500 text-center">FRONT SIDE</p>
                  <div
                    className={
                      showCutLines
                        ? 'p-2 border border-dashed border-slate-400 rounded-lg inline-block'
                        : 'inline-block'
                    }
                  >
                    {renderFrontCard(selected, true)}
                  </div>
                </div>

                <div className="space-y-1.5 print-break-avoid">
                  <p className="text-[10px] font-mono text-slate-500 text-center">
                    BACK SIDE (QR VERIFICATION)
                  </p>
                  <div
                    className={
                      showCutLines
                        ? 'p-2 border border-dashed border-slate-400 rounded-lg inline-block'
                        : 'inline-block'
                    }
                  >
                    {renderBackCard(selected, true)}
                  </div>
                </div>
              </div>

              <p className="text-[10px] text-slate-400 text-center print:text-left">
                Tip: In your printer settings, enable &ldquo;Background graphics&rdquo; and set scale
                to 100% (Actual size) for exact CR80 PVC/laminated card dimensions.
              </p>
            </div>

            <div className="no-print px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                If your browser blocks print dialogs inside a frame, use Download PNG (300 DPI).
              </span>
              <button
                type="button"
                onClick={() => setPrintModalOpen(false)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ISSUE NEW ID MODAL */}
      {issueOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                Issue QR Barangay ID Card
              </h2>
              <button
                type="button"
                onClick={() => setIssueOpen(false)}
                className="cursor-pointer text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleIssue} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Verified Resident *</label>
                <select
                  required
                  value={issueForm.resCode}
                  onChange={(e) => setIssueForm({ ...issueForm, resCode: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {residents.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.lastName}, {r.firstName} ({r.code} · {r.resType})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Validity Period *</label>
                <select
                  value={issueForm.validityYears}
                  onChange={(e) => setIssueForm({ ...issueForm, validityYears: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="1">1 Year</option>
                  <option value="2">2 Years</option>
                  <option value="3">3 Years</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Emergency Contact Name *
                </label>
                <input
                  required
                  value={issueForm.emergencyContact}
                  onChange={(e) =>
                    setIssueForm({ ...issueForm, emergencyContact: e.target.value })
                  }
                  placeholder="Full name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Emergency Contact Phone *
                </label>
                <input
                  required
                  value={issueForm.emergencyPhone}
                  onChange={(e) => setIssueForm({ ...issueForm, emergencyPhone: e.target.value })}
                  placeholder="0917-000-0000"
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIssueOpen(false)}
                  className="px-4 py-2 text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  Generate QR ID
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
