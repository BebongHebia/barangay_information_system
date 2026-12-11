import { useEffect, useState } from 'react';
import { apiFetchBlob } from '../lib/api';

interface AuthImageProps {
  src: string | null | undefined;
  alt: string;
  initials: string;
  className?: string;
}

export function AuthImage({ src, alt, initials, className = 'w-16 h-16' }: AuthImageProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setFailed(false);
    setObjectUrl(null);

    if (!src) return;

    apiFetchBlob(src)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  if (!src || failed || !objectUrl) {
    return (
      <div
        className={`${className} flex items-center justify-center bg-[#E2E8F0] text-[#0F2137] font-display font-semibold select-none shrink-0`}
        aria-label={alt}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={objectUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover shrink-0`}
    />
  );
}
