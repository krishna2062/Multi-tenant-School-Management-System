import React, { useEffect, useState } from 'react';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'rounded';
  fit?: 'cover' | 'contain';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
};

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'sm',
  shape = 'circle',
  fit = 'cover',
  className = '',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = typeof src === 'string' && src.trim() ? src.trim() : null;

  useEffect(() => {
    if (cleanSrc !== failedSrc) {
      setFailedSrc(null);
    }
  }, [cleanSrc, failedSrc]);

  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-xl';
  const fitClass = fit === 'contain' ? 'object-contain p-0.5' : 'object-cover';
  if (cleanSrc && cleanSrc !== failedSrc) {
    return (
      <img
        src={cleanSrc}
        alt={name}
        onError={() => setFailedSrc(cleanSrc)}
        className={`shrink-0 border border-slate-200 bg-white ${fitClass} ${SIZE_CLASSES[size]} ${shapeClass} ${className}`}
      />
    );
  }
  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center border border-emerald-200 bg-emerald-50 font-semibold text-emerald-700 ${SIZE_CLASSES[size]} ${shapeClass} ${className}`}
      aria-label={name}
      title={name}
    >
      {getInitials(name)}
    </div>
  );
};
