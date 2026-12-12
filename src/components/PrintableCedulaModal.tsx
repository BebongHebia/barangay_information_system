import { Printer, X } from 'lucide-react';
import { formatDate, formatPHP } from '../lib/api';
import { triggerModalPrint } from '../lib/print';
import { useSystemSettings } from '../lib/settings';
import type { CedulaRecord } from '../types';
import { BarangaySeal } from './BarangaySeal';

interface PrintableCedulaModalProps {
  cedula: CedulaRecord;
  onClose: () => void;
}

export function PrintableCedulaModal({ cedula, onClose }: PrintableCedulaModalProps) {
  const { settings } = useSystemSettings();
  const taxYear = cedula.dateAcquired ? cedula.dateAcquired.slice(0, 4) : String(new Date().getFullYear());
  const placeOfIssue = [settings.barangayName, settings.municipality, settings.province]
    .filter(Boolean)
    .join(', ');
  const displayName = cedula.residentFullName || cedula.residentName || cedula.resCode;

  return (
    <div
      className="print-modal-overlay fixed inset-0 z-50 bg-slate-900/60 flex items-start justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Printable Cedula ${cedula.cedNo}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-lg max-w-3xl w-full shadow-xl print-surface my-auto overflow-hidden">
        <div className="no-print sticky top-0 z-10 bg-white px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#0F2137]">
            Community Tax Certificate Preview · {cedula.cedNo}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerModalPrint()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Cedula
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
              aria-label="Close printable cedula"
            >
              <X className="w-3.5 h-3.5" />
              Close
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-10">
          <div className="border-2 border-[#0F2137] bg-[#FFFEFA]">
            {/* Top Official Header */}
            <div className="grid grid-cols-12 border-b-2 border-[#0F2137]">
              <div className="col-span-8 p-4 flex items-center gap-3 border-r border-[#0F2137]">
                <BarangaySeal className="w-12 h-12 shrink-0" />
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-600">
                    Republic of the Philippines · BIR Form No. 0016
                  </p>
                  <h2 className="font-display text-lg font-bold tracking-tight text-[#0F2137] leading-tight">
                    COMMUNITY TAX CERTIFICATE
                  </h2>
                  <p className="text-[11px] font-semibold text-[#1D4ED8]">
                    INDIVIDUAL · {settings.barangayName}
                  </p>
                </div>
              </div>
              <div className="col-span-4 p-4 flex flex-col justify-center bg-slate-50">
                <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  CTC / Cedula No.
                </p>
                <p className="font-mono text-base font-bold text-[#0F2137] mt-0.5 break-all">
                  {cedula.cedNo}
                </p>
                <p className="text-[10px] text-slate-500 mt-1">Taxpayer&apos;s Copy</p>
              </div>
            </div>

            {/* Year / Place / Date Row */}
            <div className="grid grid-cols-12 border-b border-[#0F2137] text-xs">
              <div className="col-span-2 p-2.5 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Year</p>
                <p className="font-mono font-bold text-[#0F2137] mt-0.5 tabular-nums">{taxYear}</p>
              </div>
              <div className="col-span-6 p-2.5 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Place of Issue (Barangay / City / Prov.)</p>
                <p className="font-medium text-[#0F2137] mt-0.5">{placeOfIssue}</p>
              </div>
              <div className="col-span-2 p-2.5 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Date Issued</p>
                <p className="font-mono font-medium text-[#0F2137] mt-0.5 tabular-nums text-[11px]">
                  {formatDate(cedula.dateAcquired)}
                </p>
              </div>
              <div className="col-span-2 p-2.5">
                <p className="text-[10px] uppercase text-slate-500">Valid Until</p>
                <p className="font-mono font-medium text-[#0F2137] mt-0.5 tabular-nums text-[11px]">
                  {formatDate(cedula.validity)}
                </p>
              </div>
            </div>

            {/* Taxpayer Name & Registry Code */}
            <div className="grid grid-cols-12 border-b border-[#0F2137] text-xs">
              <div className="col-span-9 p-3 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Full Name of Taxpayer</p>
                <p className="font-display text-base font-bold text-[#0F2137] uppercase mt-0.5">
                  {displayName}
                </p>
              </div>
              <div className="col-span-3 p-3">
                <p className="text-[10px] uppercase text-slate-500">Resident Code</p>
                <p className="font-mono font-semibold text-[#0F2137] mt-1">{cedula.resCode}</p>
              </div>
            </div>

            {/* Address & Sex */}
            <div className="grid grid-cols-12 border-b border-[#0F2137] text-xs">
              <div className="col-span-9 p-3 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Complete Address</p>
                <p className="font-medium text-[#0F2137] mt-0.5">
                  {cedula.residentAddress || placeOfIssue}
                </p>
              </div>
              <div className="col-span-3 p-3">
                <p className="text-[10px] uppercase text-slate-500">Sex</p>
                <p className="font-medium text-[#0F2137] mt-0.5">{cedula.sex || '—'}</p>
              </div>
            </div>

            {/* Demographics */}
            <div className="grid grid-cols-12 border-b border-[#0F2137] text-xs">
              <div className="col-span-3 p-2.5 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Citizenship</p>
                <p className="font-medium text-[#0F2137] mt-0.5">{cedula.citizenship || 'Filipino'}</p>
              </div>
              <div className="col-span-3 p-2.5 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Civil Status</p>
                <p className="font-medium text-[#0F2137] mt-0.5">{cedula.civilStatus || '—'}</p>
              </div>
              <div className="col-span-3 p-2.5 border-r border-[#0F2137]">
                <p className="text-[10px] uppercase text-slate-500">Date of Birth</p>
                <p className="font-mono font-medium text-[#0F2137] mt-0.5 tabular-nums text-[11px]">
                  {cedula.bday ? formatDate(cedula.bday) : '—'}
                </p>
              </div>
              <div className="col-span-3 p-2.5">
                <p className="text-[10px] uppercase text-slate-500">Height / Weight</p>
                <p className="font-medium text-[#0F2137] mt-0.5">
                  {cedula.height || '—'} / {cedula.weight || '—'}
                </p>
              </div>
            </div>

            {/* Place of Birth */}
            <div className="p-2.5 border-b border-[#0F2137] text-xs">
              <p className="text-[10px] uppercase text-slate-500">Place of Birth</p>
              <p className="font-medium text-[#0F2137] mt-0.5">{cedula.birthPlace || '—'}</p>
            </div>

            {/* Tax Assessment Table */}
            <div className="border-b border-[#0F2137]">
              <div className="grid grid-cols-12 bg-slate-100 border-b border-[#0F2137] text-[10px] uppercase font-semibold text-[#0F2137]">
                <div className="col-span-8 px-3 py-2 border-r border-[#0F2137]">Particulars</div>
                <div className="col-span-4 px-3 py-2 text-right">Community Tax Due</div>
              </div>
              <div className="grid grid-cols-12 text-xs border-b border-slate-200">
                <div className="col-span-8 px-3 py-2.5 border-r border-[#0F2137] text-slate-700">
                  Community Tax (Individual — Basic &amp; Assessed Dues)
                </div>
                <div className="col-span-4 px-3 py-2.5 text-right font-mono tabular-nums text-[#0F2137]">
                  {formatPHP(cedula.amount)}
                </div>
              </div>
              <div className="grid grid-cols-12 text-xs bg-slate-50 font-bold text-[#0F2137]">
                <div className="col-span-8 px-3 py-2.5 border-r border-[#0F2137] text-right uppercase tracking-wide">
                  Total Amount Paid
                </div>
                <div className="col-span-4 px-3 py-2.5 text-right font-mono text-sm tabular-nums">
                  {formatPHP(cedula.amount)}
                </div>
              </div>
            </div>

            {/* Signatures & Thumbmark */}
            <div className="grid grid-cols-12 text-xs">
              <div className="col-span-3 p-3 border-r border-[#0F2137] flex flex-col items-center justify-between min-h-[108px]">
                <span className="text-[10px] uppercase text-slate-500">Right Thumbmark</span>
                <div className="w-16 h-16 border border-dashed border-slate-400 rounded-sm mt-2" />
              </div>
              <div className="col-span-4 p-4 border-r border-[#0F2137] flex flex-col justify-end text-center min-h-[108px]">
                <div className="border-t border-[#0F2137] pt-1 font-medium text-[#0F2137]">
                  Taxpayer&apos;s Signature
                </div>
              </div>
              <div className="col-span-5 p-4 flex flex-col justify-end text-center min-h-[108px]">
                <p className="font-display font-bold text-xs text-[#0F2137] uppercase mb-1">
                  {cedula.issuedBy || 'Barangay Treasurer'}
                </p>
                <div className="border-t border-[#0F2137] pt-1 text-[11px] text-slate-600">
                  Authorized Collecting Officer / Office of the Treasurer
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="no-print px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            Press Esc or click Close to exit printable preview
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            Close Printable
          </button>
        </div>
      </div>
    </div>
  );
}
