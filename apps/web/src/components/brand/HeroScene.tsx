/**
 * The SLOTTER hero: a surreal still life. A sculpted clock dial lies on a clay plain like a
 * stone; its hours are cut as slots, one of them lifted out and floating above the horizon,
 * casting a long evening shadow. Static SVG; a single entrance on load, none with reduced motion.
 */
export function HeroScene({ className }: { className?: string }) {
  const hours = Array.from({ length: 12 }, (_, i) => i)
  return (
    <svg viewBox="0 0 560 460" className={className} role="img" aria-label="A clock dial carved from clay, with one hour slot lifted out and floating above it">
      <defs>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9d3dc" />
          <stop offset="0.7" stopColor="#e6ddd0" />
          <stop offset="1" stopColor="#ede6db" />
        </linearGradient>
        <radialGradient id="hs-dial" cx="38%" cy="30%" r="80%">
          <stop offset="0" stopColor="#fbf8f2" />
          <stop offset="0.6" stopColor="#e7dfd2" />
          <stop offset="1" stopColor="#c9bba7" />
        </radialGradient>
        <radialGradient id="hs-well" cx="60%" cy="65%" r="70%">
          <stop offset="0" stopColor="#f3eee6" />
          <stop offset="1" stopColor="#d9cfc0" />
        </radialGradient>
        <linearGradient id="hs-slot" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c24d33" />
          <stop offset="1" stopColor="#8a301d" />
        </linearGradient>
        <filter id="hs-blur" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <clipPath id="hs-frame">
          <rect x="0" y="0" width="560" height="460" rx="40" />
        </clipPath>
      </defs>

      <g clipPath="url(#hs-frame)">
        <rect width="560" height="460" fill="url(#hs-sky)" />
        {/* distant moon, half set */}
        <circle cx="448" cy="116" r="34" fill="#f5efe6" opacity="0.85" />
        {/* horizon */}
        <path d="M0 300 C 140 292 380 292 560 300 L560 460 L0 460 Z" fill="#e4dbce" />
        <path d="M0 300 C 140 292 380 292 560 300" stroke="#cfc2b0" strokeWidth="1.5" fill="none" />

        {/* long shadow of the floating slot, cast to the left */}
        <ellipse cx="148" cy="338" rx="78" ry="7" fill="#7a6248" opacity="0.18" filter="url(#hs-blur)" />

        {/* the dial lying on the plain */}
        <g transform="translate(300 318)">
          <ellipse cx="14" cy="40" rx="190" ry="34" fill="#7a6248" opacity="0.22" filter="url(#hs-blur)" />
          <ellipse cx="0" cy="12" rx="182" ry="58" fill="#cdbfac" />
          <ellipse cx="0" cy="0" rx="182" ry="58" fill="url(#hs-dial)" />
          <ellipse cx="0" cy="0" rx="140" ry="42" fill="url(#hs-well)" />
          <ellipse cx="0" cy="0" rx="140" ry="42" fill="none" stroke="#fffaf2" strokeWidth="1.2" opacity="0.8" />
          {hours.map((h) => {
            const a = (h / 12) * Math.PI * 2 - Math.PI / 2
            const x = Math.cos(a) * 161
            const y = Math.sin(a) * 50
            const empty = h === 1
            return (
              <g key={h} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((a * 180) / Math.PI + 90) * 0.32})`}>
                <rect x="-11" y="-4" width="22" height="8" rx="4" fill={empty ? '#b9a993' : '#d6cab8'} />
                {!empty && <rect x="-11" y="-4" width="22" height="3" rx="1.5" fill="#f9f4ec" opacity="0.7" />}
              </g>
            )
          })}
          {/* hands, drooping softly over the rim */}
          <path d="M0 0 C 30 -6 70 -10 96 -4 C 108 -1 112 8 106 18" stroke="#453d37" strokeWidth="5" strokeLinecap="round" fill="none" />
          <path d="M0 0 C -18 -14 -36 -26 -52 -30" stroke="#453d37" strokeWidth="7" strokeLinecap="round" fill="none" />
          <circle r="9" fill="#453d37" />
          <circle r="3.5" fill="#ede6db" />
        </g>

        {/* the lifted hour slot, floating */}
        <g className="motion-safe:animate-rise" style={{ animationDelay: '180ms' }}>
          <g transform="translate(168 196) rotate(-14)">
            <rect x="-62" y="-20" width="124" height="40" rx="20" fill="#7a6248" opacity="0.16" transform="translate(8 14)" filter="url(#hs-blur)" />
            <rect x="-62" y="-20" width="124" height="40" rx="20" fill="url(#hs-slot)" />
            <rect x="-56" y="-17" width="112" height="12" rx="6" fill="#e07a5f" opacity="0.45" />
            <text x="0" y="6" textAnchor="middle" fontFamily="Instrument Sans Variable, sans-serif" fontSize="17" fontWeight="600" fill="#fff7f0">
              10:30
            </text>
          </g>
        </g>
        {/* a thread from the slot down to its empty place on the dial */}
        <path d="M206 214 C 260 250 330 262 372 278" stroke="#8a301d" strokeWidth="1.4" strokeDasharray="2 6" fill="none" opacity="0.55" />
      </g>
    </svg>
  )
}
