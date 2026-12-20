export function TitleLockup() {
  return (
    <div className="flex flex-col items-center select-none">
      <svg
        width="360"
        height="112"
        viewBox="0 0 360 112"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="METEORA"
        className="w-[min(82vw,380px)] h-auto"
      >
        {/* Subtle orbital trajectory arc */}
        <path
          d="M28 74C88 20 272 16 334 62"
          stroke="#F59E0B"
          strokeOpacity="0.48"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M46 84C112 36 248 32 318 70"
          stroke="#F4F1EA"
          strokeOpacity="0.14"
          strokeWidth="1"
          strokeDasharray="4 6"
        />

        {/* Stylized faceted amber meteorite drifting along the arc */}
        <g transform="translate(278, 31) rotate(-14)">
          <polygon
            points="-9,-3 -2,-9 7,-5 9,3 2,9 -6,6"
            fill="#473620"
            stroke="#FBBF24"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <polyline
            points="-5,-1 1,1 5,-2"
            stroke="#F59E0B"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>

        {/* Distant pinpoint cross star */}
        <path
          d="M68 38V46M64 42H72"
          stroke="#F4F1EA"
          strokeOpacity="0.55"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Bespoke bold display wordmark */}
        <text
          x="180"
          y="88"
          textAnchor="middle"
          fill="#F4F1EA"
          fontFamily="'Barlow Condensed', sans-serif"
          fontSize="74"
          fontWeight="700"
          letterSpacing="0.14em"
        >
          METEORA
        </text>

        {/* Crisp baseline hairline accent */}
        <line
          x1="88"
          y1="101"
          x2="272"
          y2="101"
          stroke="#F59E0B"
          strokeOpacity="0.72"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
