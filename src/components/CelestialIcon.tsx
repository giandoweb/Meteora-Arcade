import { CelestialBodyDef } from '../game/celestial';

interface CelestialIconProps {
  body: CelestialBodyDef;
  size?: number;
}

export function CelestialIcon({ body, size = 76 }: CelestialIconProps) {
  const { kind, primaryColor, secondaryColor, accentColor } = body;

  return (
    <svg
      width={size}
      height={size}
      viewBox="-46 -46 92 92"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <radialGradient id={`grad-${body.id}`} cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor={accentColor} />
          <stop offset="45%" stopColor={primaryColor} />
          <stop offset="100%" stopColor={secondaryColor} />
        </radialGradient>
        <clipPath id={`clip-${body.id}`}>
          <circle cx="0" cy="0" r="24" />
        </clipPath>
      </defs>

      {/* Soft aura for Sun or Galaxy */}
      {(kind === 'sole_corpo' || kind === 'galassia') && (
        <circle cx="0" cy="0" r="40" fill={primaryColor} fillOpacity="0.16" />
      )}

      {kind === 'galassia' ? (
        <g>
          <ellipse
            cx="0"
            cy="0"
            rx="34"
            ry="17"
            transform="rotate(-22)"
            fill={secondaryColor}
            fillOpacity="0.38"
          />
          <path
            d="M-28 8 C-14 -14, 14 -16, 28 -8"
            stroke={primaryColor}
            strokeWidth="5"
            strokeLinecap="round"
            strokeOpacity="0.72"
            transform="rotate(-18)"
          />
          <path
            d="M28 -8 C14 14, -14 16, -28 8"
            stroke={accentColor}
            strokeWidth="4"
            strokeLinecap="round"
            strokeOpacity="0.62"
            transform="rotate(-18)"
          />
          <circle cx="0" cy="0" r="9" fill={accentColor} />
          <circle cx="-18" cy="-10" r="1.8" fill={accentColor} />
          <circle cx="20" cy="11" r="1.6" fill={primaryColor} />
          <circle cx="14" cy="-14" r="1.4" fill="#F4F1EA" />
          <circle cx="-12" cy="14" r="1.4" fill="#F4F1EA" />
        </g>
      ) : (
        <g>
          {/* Back ring for Saturno / Urano */}
          {body.hasRing && (
            <path
              d={
                kind === 'urano'
                  ? 'M -18 -32 A 14 34 0 0 1 18 32'
                  : 'M -39 -2 A 39 11 0 0 1 39 2'
              }
              stroke={accentColor}
              strokeOpacity="0.58"
              strokeWidth={kind === 'urano' ? '3' : '6'}
              transform={kind === 'saturno' ? 'rotate(-20)' : 'rotate(-16)'}
              fill="none"
            />
          )}

          {/* Solar rays for Sole */}
          {kind === 'sole_corpo' &&
            Array.from({ length: 12 }).map((_, i) => {
              const a = (i / 12) * Math.PI * 2;
              const r1 = 22;
              const r2 = i % 2 === 0 ? 35 : 30;
              return (
                <line
                  key={i}
                  x1={Math.cos(a) * r1}
                  y1={Math.sin(a) * r1}
                  x2={Math.cos(a) * r2}
                  y2={Math.sin(a) * r2}
                  stroke={primaryColor}
                  strokeWidth={i % 2 === 0 ? '3.4' : '2.2'}
                  strokeLinecap="round"
                />
              );
            })}

          {/* Planet sphere */}
          <circle
            cx="0"
            cy="0"
            r="24"
            fill={`url(#grad-${body.id})`}
            stroke={accentColor}
            strokeOpacity="0.45"
            strokeWidth="1.4"
          />

          {/* Surface details */}
          <g clipPath={`url(#clip-${body.id})`}>
            {kind === 'luna' && (
              <>
                <circle cx="-8" cy="-5" r="5" fill="#5E5B55" fillOpacity="0.45" />
                <circle cx="9" cy="6" r="6" fill="#5E5B55" fillOpacity="0.38" />
                <circle cx="4" cy="-10" r="3" fill="#5E5B55" fillOpacity="0.32" />
              </>
            )}
            {kind === 'marte' && (
              <>
                <ellipse cx="-2" cy="-21" rx="9" ry="4" fill="#F4F1EA" fillOpacity="0.6" />
                <path d="M-20 4 Q-2 -2 18 8" stroke="#4D1E12" strokeWidth="4" strokeOpacity="0.4" />
                <circle cx="8" cy="-4" r="4" fill="#4D1E12" fillOpacity="0.3" />
              </>
            )}
            {kind === 'venere' && (
              <>
                <rect x="-28" y="-12" width="56" height="5" fill="#FDE6B0" fillOpacity="0.3" />
                <rect x="-28" y="2" width="56" height="7" fill="#785224" fillOpacity="0.28" />
              </>
            )}
            {kind === 'mercurio' && (
              <>
                <circle cx="-7" cy="4" r="4.5" fill="#2E2A26" fillOpacity="0.45" />
                <circle cx="8" cy="-6" r="5" fill="#2E2A26" fillOpacity="0.38" />
                <circle cx="4" cy="11" r="3" fill="#2E2A26" fillOpacity="0.35" />
              </>
            )}
            {kind === 'giove' && (
              <>
                <rect x="-28" y="-13" width="56" height="5" fill="#F3D7B6" fillOpacity="0.42" />
                <rect x="-28" y="-3" width="56" height="6" fill="#7B4D30" fillOpacity="0.42" />
                <rect x="-28" y="8" width="56" height="5" fill="#C28157" fillOpacity="0.45" />
                <ellipse cx="7" cy="7" rx="6" ry="3.5" fill="#B45339" fillOpacity="0.85" />
              </>
            )}
            {(kind === 'saturno' || kind === 'nettuno' || kind === 'urano') && (
              <>
                <rect x="-28" y="-10" width="56" height="5" fill={accentColor} fillOpacity="0.24" />
                <rect x="-28" y="5" width="56" height="6" fill={secondaryColor} fillOpacity="0.3" />
              </>
            )}
          </g>

          {/* Front ring for Saturno / Urano */}
          {body.hasRing && (
            <path
              d={
                kind === 'urano'
                  ? 'M 18 32 A 14 34 0 0 1 -18 -32'
                  : 'M 39 2 A 39 11 0 0 1 -39 -2'
              }
              stroke={accentColor}
              strokeOpacity="0.88"
              strokeWidth={kind === 'urano' ? '3' : '6'}
              transform={kind === 'saturno' ? 'rotate(-20)' : 'rotate(-16)'}
              fill="none"
            />
          )}
        </g>
      )}
    </svg>
  );
}
