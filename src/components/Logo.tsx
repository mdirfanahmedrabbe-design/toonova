import { useId } from 'react';

export function Logo({ size = 36, word = true, subtle = false }: { size?: number; word?: boolean; subtle?: boolean }) {
  const id = useId().replace(/[:]/g, '');
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark">
        <defs>
          <linearGradient id={`lg-${id}`} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FF9A62" />
            <stop offset="1" stopColor="#FF4F6D" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill={subtle ? 'rgba(255,255,255,0.06)' : '#141826'} />
        <rect x="7" y="7" width="50" height="50" rx="15" fill={`url(#lg-${id})`} />
        <circle cx="24" cy="27" r="4" fill="#0B0D14" />
        <circle cx="41" cy="27" r="4" fill="#0B0D14" />
        <path d="M21 38c3.2 6 7 8.5 11.5 8.5S40.8 44 44 38" fill="none" stroke="#0B0D14" strokeWidth="5" strokeLinecap="round" />
        <path d="M46 10.5c3.6 1 6.4 3.8 7.5 7.5" fill="none" stroke="#FFE7A8" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
      {word && (
        <span className="logo-word">
          Toon<span>ova</span>
        </span>
      )}
    </span>
  );
}
