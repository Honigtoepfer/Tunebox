import React from 'react';

interface TuneboxLogoProps {
  size?: number;
  className?: string;
}

export const TuneboxLogo: React.FC<TuneboxLogoProps> = ({ size = 34, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="10"
        fill="#151923"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
      />
      {/* Crisp Studio Audio Waveform */}
      <rect x="10.5" y="17" width="3" height="9" rx="1.5" fill="#60A5FA" />
      <rect x="16" y="11.5" width="3" height="17" rx="1.5" fill="#F5F7FA" />
      <rect x="21.5" y="14.5" width="3" height="12.5" rx="1.5" fill="#3B82F6" />
      <rect x="27" y="18.5" width="3" height="7.5" rx="1.5" fill="#98A1B3" />
    </svg>
  );
};
