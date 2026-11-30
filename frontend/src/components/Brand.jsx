// Sanjeevika brand: a diya whose flame is a sprouting leaf ("sanjeevani": the herb that brings things back to life),
// and an illustrated skyline of India's diverse heritage for the header.

export function Logo({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Sanjeevika logo">
      <defs>
        <linearGradient id="lg-flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#F7B733" />
          <stop offset="1" stopColor="#FC4A1A" />
        </linearGradient>
        <linearGradient id="lg-bowl" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD27A" />
          <stop offset="1" stopColor="#C8781E" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="31" fill="#FFF8EE" />
      <circle cx="32" cy="32" r="28" fill="none" stroke="#E8772E" strokeWidth="1.5" strokeDasharray="2 3" />
      {/* leaf-flame */}
      <path d="M32 8 C42 18 41 30 32 36 C23 30 22 18 32 8 Z" fill="url(#lg-flame)" />
      <path d="M32 13 C32 20 32 27 32 34" stroke="#FFF1C9" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <path d="M32 21 L37 17 M32 26 L27 22 M32 30 L36 27" stroke="#FFF1C9" strokeWidth="1.1" strokeLinecap="round" />
      {/* diya bowl */}
      <path d="M12 38 Q32 34 52 38 Q49 52 32 53 Q15 52 12 38 Z" fill="url(#lg-bowl)" stroke="#7A1F2B" strokeWidth="1.6" />
      <path d="M17 42 Q32 45 47 42" stroke="#7A1F2B" strokeWidth="1.2" fill="none" />
      <circle cx="24" cy="47" r="1.3" fill="#7A1F2B" />
      <circle cx="32" cy="48.5" r="1.3" fill="#7A1F2B" />
      <circle cx="40" cy="47" r="1.3" fill="#7A1F2B" />
    </svg>
  )
}

/** A toran-style decorative strip (marigold garland and mango leaves) across the very top of the site. */
export function Toran() {
  const n = 40
  return (
    <svg className="toran" viewBox={`0 0 ${n * 30} 26`} preserveAspectRatio="none" aria-hidden="true">
      <rect width={n * 30} height="5" fill="#7A1F2B" />
      {Array.from({ length: n }, (_, i) => (
        <g key={i} transform={`translate(${i * 30 + 15},5)`}>
          {i % 2 === 0 ? (
            <path d="M0 0 C6 6 5 14 0 20 C-5 14 -6 6 0 0 Z" fill="#2F7D5B" />
          ) : (
            <>
              <circle cy="6" r="5" fill="#F7A41D" />
              <circle cy="14" r="4" fill="#E8772E" />
            </>
          )}
        </g>
      ))}
    </svg>
  )
}

/** Hand-drawn style skyline: Hawa Mahal, temple shikhara, a domed tomb, stepwell, Kerala boat, camel, kite and dancer. */
export function HeritageSkyline() {
  const ink = 'rgba(255,241,214,0.92)'
  const soft = 'rgba(255,241,214,0.35)'
  return (
    <svg className="skyline" viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {/* sun */}
      <circle cx="960" cy="70" r="46" fill="rgba(255,214,120,0.35)" />
      <circle cx="960" cy="70" r="30" fill="rgba(255,214,120,0.45)" />
      {/* kites */}
      <g fill={ink}>
        <path d="M180 30 l14 16 -14 16 -14 -16z" />
        <path d="M180 62 q6 18 -4 34 q10 14 2 30" stroke={soft} strokeWidth="1.5" fill="none" />
        <path d="M1080 40 l10 12 -10 12 -10 -12z" />
      </g>
      {/* ground line */}
      <path d="M0 205 H1200" stroke={soft} strokeWidth="2" />
      {/* Hawa Mahal: tiers of arched windows */}
      <g fill={ink} transform="translate(60,0)">
        <path d="M0 205 V150 H150 V205 Z" />
        <path d="M15 150 V115 H135 V150 Z" />
        <path d="M35 115 V88 H115 V115 Z" />
        <path d="M55 88 V66 H95 V88 Z" />
        <path d="M70 66 L75 50 L80 66 Z" />
        {[...Array(7)].map((_, i) => (
          <path key={'a' + i} d={`M${10 + i * 20} 200 v-24 a7 7 0 0 1 14 0 v24z`} fill="#A6402F" />
        ))}
        {[...Array(5)].map((_, i) => (
          <path key={'b' + i} d={`M${24 + i * 22} 146 v-20 a6 6 0 0 1 12 0 v20z`} fill="#A6402F" />
        ))}
        {[...Array(3)].map((_, i) => (
          <path key={'c' + i} d={`M${44 + i * 24} 111 v-16 a6 6 0 0 1 12 0 v16z`} fill="#A6402F" />
        ))}
      </g>
      {/* temple shikhara */}
      <g fill={ink} transform="translate(270,0)">
        <path d="M0 205 V160 H90 V205 Z" />
        <path d="M10 160 C14 110 30 70 45 40 C60 70 76 110 80 160 Z" />
        <path d="M45 40 V24" stroke={ink} strokeWidth="3" />
        <path d="M45 24 l12 5 -12 5z" />
        <path d="M30 205 v-26 a15 15 0 0 1 30 0 v26z" fill="#A6402F" />
      </g>
      {/* dancer (folk) */}
      <g fill={ink} transform="translate(395,120)">
        <circle cx="20" cy="8" r="7" />
        <path d="M20 15 L8 40 L0 75 L44 75 L34 40 Z" />
        <path d="M14 24 L-6 10 M26 24 L44 8" stroke={ink} strokeWidth="4" strokeLinecap="round" />
      </g>
      {/* domed tomb with minarets */}
      <g fill={ink} transform="translate(470,0)">
        <path d="M30 205 V140 H170 V205 Z" />
        <path d="M60 140 C60 95 140 95 140 140 Z" />
        <path d="M100 98 V80" stroke={ink} strokeWidth="3" />
        <circle cx="100" cy="78" r="4" />
        <rect x="8" y="110" width="12" height="95" />
        <rect x="180" y="110" width="12" height="95" />
        <path d="M6 110 Q14 96 22 110 Z M178 110 Q186 96 194 110 Z" />
        <path d="M85 205 v-40 a15 15 0 0 1 30 0 v40z" fill="#A6402F" />
      </g>
      {/* stepwell (baori) */}
      <g transform="translate(690,150)">
        <path d="M0 55 H160 L140 0 H20 Z" fill={soft} />
        {[0, 1, 2, 3].map((i) => (
          <path key={i} d={`M${20 + i * 12} ${i * 13} H${140 - i * 12}`} stroke={ink} strokeWidth="3" />
        ))}
      </g>
      {/* desert dunes + camel */}
      <path d="M840 205 Q900 170 960 205 Q1020 175 1090 205 Z" fill={soft} />
      <g fill={ink} transform="translate(905,140)">
        <path d="M10 40 Q20 10 40 22 Q50 6 62 24 L72 18 Q80 10 84 18 L80 30 Q74 34 70 32 L66 46 L62 46 L60 36 L36 38 L32 60 L28 60 L28 40 L18 42 L16 62 L12 62 Z" />
      </g>
      {/* snake boat */}
      <g fill={ink} transform="translate(1060,175)">
        <path d="M0 20 Q60 32 130 10 L134 2 Q70 22 6 12 Z" />
        {[...Array(6)].map((_, i) => (
          <path key={i} d={`M${20 + i * 18} 14 l-6 -14`} stroke={ink} strokeWidth="2.5" />
        ))}
      </g>
      {/* peacock feather */}
      <g transform="translate(1150,95)">
        <path d="M0 110 C0 70 4 40 10 10" stroke={ink} strokeWidth="2" fill="none" />
        <ellipse cx="10" cy="14" rx="12" ry="16" fill={soft} />
        <ellipse cx="10" cy="15" rx="6" ry="8" fill="#2F7D5B" />
        <circle cx="10" cy="16" r="3" fill="#4B5FA8" />
      </g>
    </svg>
  )
}
