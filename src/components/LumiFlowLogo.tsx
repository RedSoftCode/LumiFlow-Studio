import React, { useId } from 'react';

interface LumiFlowLogoProps {
  size?: number;
  active?: boolean;
  className?: string;
}

export const LumiFlowLogo: React.FC<LumiFlowLogoProps> = ({
  size = 42,
  active = true,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="16" y1="10" x2="112" y2="118" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B2135" />
          <stop offset="55%" stopColor="#0E111D" />
          <stop offset="100%" stopColor="#090B13" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1="20" y1="8" x2="108" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.36" />
          <stop offset="48%" stopColor="#9BB8FF" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={`${uid}-tl`} x1="24" y1="82" x2="66" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF975C" />
          <stop offset="52%" stopColor="#FF5B9D" />
          <stop offset="100%" stopColor="#A66CFF" />
        </linearGradient>
        <linearGradient id={`${uid}-tr`} x1="62" y1="22" x2="104" y2="82" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A66CFF" />
          <stop offset="55%" stopColor="#5B8BFF" />
          <stop offset="100%" stopColor="#48D4FF" />
        </linearGradient>
        <linearGradient id={`${uid}-bt`} x1="102" y1="78" x2="26" y2="78" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#48D4FF" />
          <stop offset="50%" stopColor="#769EFF" />
          <stop offset="100%" stopColor="#FF975C" />
        </linearGradient>
        <radialGradient id={`${uid}-core`} cx="50%" cy="38%" r="58%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.26" />
          <stop offset="55%" stopColor="#7FA8FF" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#0D101B" stopOpacity="0.72" />
        </radialGradient>
        <filter id={`${uid}-halo`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
      </defs>

      <rect x="4" y="4" width="120" height="120" rx="34" fill={`url(#${uid}-bg)`} />
      <rect
        x="4.75"
        y="4.75"
        width="118.5"
        height="118.5"
        rx="33.25"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="1.5"
      />

      <g filter={`url(#${uid}-halo)`} opacity={active ? 0.68 : 0.22}>
        <path d="M29 76 A37 37 0 0 1 64 27" stroke={`url(#${uid}-tl)`} strokeWidth="15" strokeLinecap="round" />
        <path d="M64 27 A37 37 0 0 1 99 76" stroke={`url(#${uid}-tr)`} strokeWidth="15" strokeLinecap="round" />
        <path d="M99 76 A37 37 0 0 1 29 76" stroke={`url(#${uid}-bt)`} strokeWidth="15" strokeLinecap="round" />
      </g>

      <g strokeWidth="13" strokeLinecap="round" opacity={active ? 1 : 0.65}>
        <path d="M29.5 76.5 A36.5 36.5 0 0 1 64 27.5" stroke={`url(#${uid}-tl)`} />
        <path d="M64 27.5 A36.5 36.5 0 0 1 98.5 76.5" stroke={`url(#${uid}-tr)`} />
        <path d="M98.5 76.5 A36.5 36.5 0 0 1 29.5 76.5" stroke={`url(#${uid}-bt)`} />
      </g>

      <circle
        cx="64"
        cy="64"
        r="22.5"
        fill={`url(#${uid}-core)`}
        stroke="#FFFFFF"
        strokeOpacity="0.22"
        strokeWidth="1.25"
      />
      <path
        d="M51 51 A18 18 0 0 1 73 48.5"
        stroke="#FFFFFF"
        strokeOpacity="0.55"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="64" cy="64" r="5" fill="#FFFFFF" fillOpacity={active ? 0.94 : 0.5} />
    </svg>
  );
};
