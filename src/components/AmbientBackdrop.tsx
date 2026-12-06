import React from 'react';
import { EdgeGlow } from '../engine/useLumiFlowEngine';
import { rgbCss } from '../engine/colorMath';

interface AmbientBackdropProps {
  glow: EdgeGlow;
  running: boolean;
  dark: boolean;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({
  glow,
  running,
  dark,
}) => {
  const opacity = running ? (dark ? 0.22 : 0.14) : dark ? 0.08 : 0.06;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 transition-opacity duration-700"
      style={{ opacity }}
    >
      <div
        className="absolute -top-44 left-[12%] w-[46vw] h-[46vw] rounded-full blur-[130px] transition-colors duration-700"
        style={{ background: rgbCss(glow.top) }}
      />
      <div
        className="absolute top-[18%] -left-36 w-[38vw] h-[38vw] rounded-full blur-[130px] transition-colors duration-700"
        style={{ background: rgbCss(glow.left) }}
      />
      <div
        className="absolute top-[22%] -right-32 w-[40vw] h-[40vw] rounded-full blur-[130px] transition-colors duration-700"
        style={{ background: rgbCss(glow.right) }}
      />
      <div
        className="absolute -bottom-48 left-[32%] w-[44vw] h-[36vw] rounded-full blur-[140px] transition-colors duration-700"
        style={{ background: rgbCss(glow.bottom) }}
      />
    </div>
  );
};
