import React from "react";

interface RkLogoProps {
  size?: number;
  className?: string;
}

export const RkLogo: React.FC<RkLogoProps> = ({ size = 28, className = "" }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="rk-mark-bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: "var(--rk-logo-a, #1E40AF)" }} />
          <stop offset="55%" style={{ stopColor: "var(--rk-logo-b, #2563EB)" }} />
          <stop offset="100%" style={{ stopColor: "var(--rk-canvas, #0F172A)" }} />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="124" fill="url(#rk-mark-bg)" />
      <path
        d="M128 148C128 125.909 145.909 108 168 108H344C366.091 108 384 125.909 384 148V308C384 330.091 366.091 348 344 348H226L150 404C144.716 407.893 137.25 404.12 137.25 397.555V348H168C145.909 348 128 330.091 128 308V148Z"
        fill="#FFFFFF"
      />
      <path
        d="M174 176H220C238.778 176 252 188.222 252 205C252 219.2 242.5 229.6 229 233L254 276H226L205 236H198V276H174V176ZM198 196V217H218C224.8 217 229 212.8 229 206.5C229 200.2 224.8 196 218 196H198Z"
        fill="#0F172A"
      />
      <path
        d="M270 176H294V219L330 176H358L318 223L360 276H331L299 235L294 241V276H270V176Z"
        style={{ fill: "var(--rk-logo-b, #2563EB)" }}
      />
    </svg>
  );
};
