export function GdgVectorLogo({ className = 'w-full h-full' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="geometricPrecision"
      className={className}
      aria-hidden="true"
    >
      {/* Left Bracket: Red top-arm + Blue front-arm (matching exact GDG SVREC mark) */}
      <g transform="translate(8, 6)">
        {/* Red upper-left capsule */}
        <g transform="translate(62, 56) rotate(-36)">
          <rect
            x="-42"
            y="-18"
            width="84"
            height="36"
            rx="18"
            fill="#EA4335"
            stroke="#111111"
            strokeWidth="5.5"
          />
        </g>
        {/* Blue lower-left capsule */}
        <g transform="translate(62, 92) rotate(36)">
          <rect
            x="-42"
            y="-18"
            width="84"
            height="36"
            rx="18"
            fill="#4285F4"
            stroke="#111111"
            strokeWidth="5.5"
          />
        </g>
      </g>

      {/* Right Bracket: Yellow bottom-arm + Green front-arm */}
      <g transform="translate(8, 6)">
        {/* Yellow lower-right capsule */}
        <g transform="translate(162, 92) rotate(-36)">
          <rect
            x="-42"
            y="-18"
            width="84"
            height="36"
            rx="18"
            fill="#FBBC04"
            stroke="#111111"
            strokeWidth="5.5"
          />
        </g>
        {/* Green upper-right capsule */}
        <g transform="translate(162, 56) rotate(36)">
          <rect
            x="-42"
            y="-18"
            width="84"
            height="36"
            rx="18"
            fill="#34A853"
            stroke="#111111"
            strokeWidth="5.5"
          />
        </g>
      </g>
    </svg>
  );
}

export function BrandMark({ className = 'w-11 h-8' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg bg-white px-1 py-0.5 ring-1 ring-[#DFDCD2] dark:ring-[#1E2638] overflow-hidden ${className}`}
      role="img"
      aria-label="GDG on Campus · SVREC Logo"
    >
      <GdgVectorLogo className="w-full h-full" />
    </span>
  );
}
