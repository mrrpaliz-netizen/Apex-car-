export function TitleEmblem() {
  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <svg
        viewBox="0 0 360 72"
        className="w-64 sm:w-80 h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="emblemGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="45%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id="emblemStripe" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0" />
            <stop offset="30%" stopColor="#ef4444" />
            <stop offset="70%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Highway chevron wings */}
        <path
          d="M28 46 L76 22 L92 22 L54 46 L92 58 L74 58 Z"
          fill="#22d3ee"
          opacity="0.9"
        />
        <path
          d="M332 46 L284 22 L268 22 L306 46 L268 58 L286 58 Z"
          fill="#ef4444"
          opacity="0.9"
        />
        {/* Checkered speed bar */}
        <rect x="78" y="56" width="204" height="4" rx="2" fill="url(#emblemStripe)" />
        {/* Persian Title Lockup */}
        <text
          x="180"
          y="42"
          textAnchor="middle"
          fill="url(#emblemGold)"
          fontFamily="Vazirmatn, Tahoma, sans-serif"
          fontWeight="900"
          fontSize="32"
        >
          رالی بزرگراه ۲
        </text>
      </svg>
    </div>
  );
}
