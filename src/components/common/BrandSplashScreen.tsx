import type { HTMLAttributes } from 'react';

interface BrandLogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Custom geometric emblem for the Digital Administration Desk platform:
 * an architectural shield crest enclosing an open book & graduation mortarboard.
 */
export function BrandLogoMark({ size = 48, className = '' }: BrandLogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="dadCrestAccent" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93c5fd" />
          <stop offset="55%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      {/* Outer shield silhouette */}
      <path
        d="M32 5L52 12.5V29.5C52 43.2 43.4 53.6 32 59C20.6 53.6 12 43.2 12 29.5V12.5L32 5Z"
        stroke="url(#dadCrestAccent)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        fill="#0f4b6b"
        fillOpacity="0.45"
      />
      {/* Inner hairline border */}
      <path
        d="M32 9.5L47.5 15.3V29.2C47.5 40.3 40.8 49 32 53.8C23.2 49 16.5 40.3 16.5 29.2V15.3L32 9.5Z"
        stroke="#7ab7f0"
        strokeOpacity="0.35"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Graduation cap diamond */}
      <path
        d="M32 19L19 25.5L32 32L45 25.5L32 19Z"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinejoin="round"
        fill="#3b82f6"
        fillOpacity="0.35"
      />
      {/* Tassel */}
      <path
        d="M42.5 26.8V34.5"
        stroke="#93c5fd"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="42.5" cy="36" r="1.8" fill="#93c5fd" />
      {/* Open book base */}
      <path
        d="M21 35.5C24.8 34.4 28.8 35.1 32 37.5C35.2 35.1 39.2 34.4 43 35.5V43.8C39.2 42.6 35.2 43.3 32 45.6C28.8 43.3 24.8 42.6 21 43.8V35.5Z"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinejoin="round"
        fill="#0a3b54"
        fillOpacity="0.8"
      />
      <path
        d="M32 37.5V45.6"
        stroke="#93c5fd"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface BrandSplashScreenProps extends HTMLAttributes<HTMLDivElement> {
  schoolName?: string;
  portalTitle?: string;
  logoUrl?: string | null;
  label?: string;
}

export function BrandSplashScreen({
  schoolName,
  portalTitle,
  logoUrl,
  label = 'Preparing your workspace',
  className = '',
  ...rest
}: BrandSplashScreenProps) {
  const displayName = schoolName?.trim() || 'Digital Administration Desk';
  const displaySubtitle =
    portalTitle?.trim() && portalTitle.trim().toLowerCase() !== displayName.toLowerCase()
      ? portalTitle.trim()
      : 'School Management System';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#0a3b54] px-6 text-white ${className}`}
      {...rest}
    >
      {/* Subtle layered radial ambience matching the navy brand palette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(59,130,246,0.22)_0%,rgba(15,75,107,0.35)_38%,rgba(7,44,63,0.92)_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_0%,rgba(7,44,63,0.45)_100%)]"
      />

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
        {/* Animated Crest Ring + Logo */}
        <div className="relative mb-7 flex h-28 w-28 items-center justify-center">
          {/* Outer breathing halo */}
          <div
            aria-hidden="true"
            className="dad-splash-breathe absolute inset-0 rounded-full bg-[#3b82f6]/20 blur-xl"
          />
          {/* Subtle static track */}
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-white/15"
          />
          {/* Smooth rotating arc */}
          <svg
            aria-hidden="true"
            viewBox="0 0 112 112"
            className="absolute inset-0 h-full w-full animate-spin motion-reduce:animate-none"
            style={{ animationDuration: '2.2s' }}
          >
            <circle
              cx="56"
              cy="56"
              r="54"
              fill="none"
              stroke="url(#dadOrbitStroke)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="96 245"
            />
            <defs>
              <linearGradient id="dadOrbitStroke" x1="0" y1="0" x2="112" y2="112" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#93c5fd" stopOpacity="1" />
                <stop offset="65%" stopColor="#3b82f6" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>

          {/* Center Emblem Container */}
          <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-white/25 bg-[#0f4b6b]/90 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.45)] backdrop-blur-sm">
            {logoUrl ? (
              <div className="flex h-full w-full items-center justify-center bg-white p-2">
                <img
                  src={logoUrl}
                  alt={displayName}
                  className="h-full w-full rounded-full object-contain"
                />
              </div>
            ) : (
              <BrandLogoMark size={52} className="dad-splash-breathe" />
            )}
          </div>
        </div>

        {/* Title & Subtitle */}
        <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
          {displayName}
        </h1>
        <p className="mt-1 text-[11px] font-medium tracking-[0.16em] text-[#93c5fd] uppercase">
          {displaySubtitle}
        </p>

        {/* Minimal Sliding Progress Track */}
        <div className="mt-7 h-1 w-44 overflow-hidden rounded-full bg-white/15">
          <div className="dad-splash-progress h-full w-20 rounded-full bg-gradient-to-r from-[#60a5fa] via-[#bfdbfe] to-[#3b82f6]" />
        </div>

        <p className="mt-3 text-xs font-medium text-slate-200/80">{label}</p>
      </div>
    </div>
  );
}
