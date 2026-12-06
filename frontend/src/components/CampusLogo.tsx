import React from 'react';

interface CampusLogoProps {
  className?: string;
  size?: number | string;
  animated?: boolean;
}

export const CampusLogo: React.FC<CampusLogoProps> = ({
  className = 'w-10 h-10',
  size,
  animated = false,
}) => {
  const combinedClassName = [
    className,
    animated ? 'campus-logo-animated' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={combinedClassName}
      style={size ? { width: size, height: size } : undefined}
      role="img"
      aria-label="UPIS Campus Sentinel Crest"
    >
      {/* Tactile 3D Shield Lip (UP Maroon Lip) */}
      <path
        d="M50 11L85 22V50C85 70 70 86 50 93C30 86 15 70 15 50V22L50 11Z"
        fill="#4F090B"
      />

      {/* Main Rounded Shield (UP Maroon + UP Gold Trim) */}
      <path
        d="M50 7L85 18V46C85 66 70 82 50 89C30 82 15 66 15 46V18L50 7Z"
        fill="#7B1113"
        stroke="#F3C623"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />

      {/* Upper Gloss Highlight */}
      <path
        d="M23 24L48 15.5"
        stroke="#911619"
        strokeWidth="4.5"
        strokeLinecap="round"
      />

      {/* UP Gold Crown Star */}
      <path
        d="M50 14.5L52.6 19.7L58.4 20.5L54.2 24.6L55.2 30.3L50 27.6L44.8 30.3L45.8 24.6L41.6 20.5L47.4 19.7L50 14.5Z"
        fill="#F3C623"
        stroke="#B98900"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="48.5" cy="20.5" r="1.2" fill="#FEF9E6" />

      {/* Inner Warm Alabaster Crest */}
      <path
        d="M50 33L73 40V54C73 67 63 76 50 81C37 76 27 67 27 54V40L50 33Z"
        fill="#FAF8F5"
      />

      {/* UP Forest Green Academic Pediment & Three Pillars */}
      <path
        d="M36 47L50 38L64 47H36Z"
        fill="#014421"
        stroke="#014421"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="39" y="49.5" width="5" height="14.5" rx="2" fill="#014421" />
      <rect x="47.5" y="49.5" width="5" height="14.5" rx="2" fill="#015D2D" />
      <rect x="56" y="49.5" width="5" height="14.5" rx="2" fill="#014421" />

      {/* UP Gold Plinth Base */}
      <rect x="35" y="65.5" width="30" height="4" rx="2" fill="#F3C623" />

      {/* UP Forest Green Laurel Accents */}
      <ellipse
        cx="32.5"
        cy="56"
        rx="2.2"
        ry="4.2"
        transform="rotate(-24 32.5 56)"
        fill="#015D2D"
      />
      <ellipse
        cx="35.5"
        cy="65"
        rx="2.1"
        ry="4"
        transform="rotate(-42 35.5 65)"
        fill="#014421"
      />
      <ellipse
        cx="67.5"
        cy="56"
        rx="2.2"
        ry="4.2"
        transform="rotate(24 67.5 56)"
        fill="#015D2D"
      />
      <ellipse
        cx="64.5"
        cy="65"
        rx="2.1"
        ry="4"
        transform="rotate(42 64.5 65)"
        fill="#014421"
      />

      {/* Laurel Center Crest Tie */}
      <circle cx="50" cy="74" r="2.6" fill="#F3C623" stroke="#B98900" strokeWidth="0.9" />
    </svg>
  );
};

export default CampusLogo;
