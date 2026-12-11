import { useEffect, useState } from 'react';
import { useSystemSettings } from '../lib/settings';

interface BarangaySealProps {
  className?: string;
  forceDefault?: boolean;
}

export function BarangaySeal({ className = 'w-12 h-12', forceDefault = false }: BarangaySealProps) {
  const { settings } = useSystemSettings();
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [settings.logoUrl]);

  if (!forceDefault && settings.logoUrl && !imgError) {
    return (
      <img
        src={settings.logoUrl}
        alt={`Official Seal of ${settings.barangayName}`}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${className} rounded-full object-cover bg-white border border-slate-200/80`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={`Official Seal of ${settings.barangayName}`}
    >
      <circle cx="60" cy="60" r="56" fill="#0F2137" stroke="#C8A24A" strokeWidth="3.5" />
      <circle cx="60" cy="60" r="47" fill="none" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="2 3" />
      <circle cx="60" cy="60" r="35" fill="#1D4ED8" stroke="#C8A24A" strokeWidth="2" />
      {/* Sun rays (civic motif) */}
      <g stroke="#F8FAFC" strokeWidth="2.2" strokeLinecap="round">
        <line x1="60" y1="31" x2="60" y2="39" />
        <line x1="60" y1="81" x2="60" y2="89" />
        <line x1="31" y1="60" x2="39" y2="60" />
        <line x1="81" y1="60" x2="89" y2="60" />
        <line x1="39.5" y1="39.5" x2="45" y2="45" />
        <line x1="75" y1="75" x2="80.5" y2="80.5" />
        <line x1="80.5" y1="39.5" x2="75" y2="45" />
        <line x1="45" y1="75" x2="39.5" y2="80.5" />
      </g>
      {/* Shield crest */}
      <path
        d="M47 47H73V61C73 70 60 77 60 77C60 77 47 70 47 61V47Z"
        fill="#FFFFFF"
        stroke="#0F2137"
        strokeWidth="2"
      />
      <path d="M60 49V74" stroke="#1D4ED8" strokeWidth="1.5" />
      <path d="M49 58H71" stroke="#C8A24A" strokeWidth="1.5" />
      <circle cx="60" cy="58" r="4.5" fill="#C8A24A" />
      {/* Three small civic stars */}
      <circle cx="60" cy="14" r="2.2" fill="#C8A24A" />
      <circle cx="22" cy="84" r="2.2" fill="#C8A24A" />
      <circle cx="98" cy="84" r="2.2" fill="#C8A24A" />
    </svg>
  );
}
