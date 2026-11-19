import React from 'react';

interface CampusLogoProps {
  className?: string;
  size?: number | string;
}

export const CampusLogo: React.FC<CampusLogoProps> = ({
  className = 'w-10 h-10',
  size,
}) => {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-label="Campus Sentinel Emblem"
    >
      <defs>
        {/* Background Emblem Gradient: Deep Midnight Indigo to Royal Blue */}
        <linearGradient id="csEmblemBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1e1b4b" />
          <stop offset="40%" stopColor="#312e81" />
          <stop offset="80%" stopColor="#1e40af" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>

        {/* Outer Rim Shimmer Gradient */}
        <linearGradient id="csBorderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.8" />
          <stop offset="40%" stopColor="#60a5fa" stopOpacity="0.5" />
          <stop offset="70%" stopColor="#c084fc" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.9" />
        </linearGradient>

        {/* Academic Gold Gradient */}
        <linearGradient id="csGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>

        {/* Academy Pillars & Facade Gradient */}
        <linearGradient id="csBuildingGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>

        {/* Book Pages Gradient */}
        <linearGradient id="csBookGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e2e8f0" />
        </linearGradient>

        {/* Mortarboard Gradient */}
        <linearGradient id="csCapGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="50%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>

        {/* Student Silhouette Gradient */}
        <linearGradient id="csStudentGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#93c5fd" />
          <stop offset="100%" stopColor="#3b82f6" />
        </linearGradient>

        {/* Subtle Drop Shadow Filter */}
        <filter id="csShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1" floodColor="#000000" floodOpacity="0.3" />
        </filter>
      </defs>

      {/* Emblem Background Squircle */}
      <rect
        x="4"
        y="4"
        width="92"
        height="92"
        rx="22"
        fill="url(#csEmblemBg)"
        stroke="url(#csBorderGrad)"
        strokeWidth="1.5"
      />

      {/* Inner Decorative Radial Rim */}
      <circle
        cx="50"
        cy="50"
        r="43"
        stroke="#fbbf24"
        strokeWidth="0.6"
        strokeDasharray="3 2"
        opacity="0.35"
        fill="none"
      />

      {/* Top Sunlight / Wisdom Radiance Beam */}
      <ellipse cx="50" cy="22" rx="20" ry="8" fill="#60a5fa" opacity="0.25" />

      {/* 1. Neoclassical Academy Pediment Roof */}
      <g filter="url(#csShadow)">
        <polygon
          points="24,39 50,23 76,39"
          fill="url(#csBuildingGrad)"
        />
        {/* Pediment Cornice / Molding */}
        <line x1="22" y1="39" x2="78" y2="39" stroke="#94a3b8" strokeWidth="1" />
        {/* Tympanum Center Medallion (Wisdom Eye / Gold Crest) */}
        <circle cx="50" cy="33" r="3.2" fill="#1e1b4b" />
        <polygon
          points="50,30.8 50.8,32.4 52.6,32.4 51.1,33.4 51.7,35 50,33.9 48.3,35 48.9,33.4 47.4,32.4 49.2,32.4"
          fill="url(#csGoldGrad)"
        />

        {/* Architrave / Entablature Beam */}
        <rect x="23" y="39" width="54" height="3.5" rx="1" fill="url(#csBuildingGrad)" />
      </g>

      {/* 2. Classical Pillars / Colonnade */}
      <g filter="url(#csShadow)">
        {/* Pillar 1 */}
        <rect x="27.5" y="42.5" width="4.8" height="21" rx="0.8" fill="url(#csBuildingGrad)" />
        <rect x="26.5" y="42.5" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />
        <rect x="26.5" y="62" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />

        {/* Pillar 2 */}
        <rect x="40.5" y="42.5" width="4.8" height="21" rx="0.8" fill="url(#csBuildingGrad)" />
        <rect x="39.5" y="42.5" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />
        <rect x="39.5" y="62" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />

        {/* Portal Entrance Arch (Center Behind Pillars) */}
        <path
          d="M 47.5 63.5 L 47.5 51.5 A 2.5 2.5 0 0 1 52.5 51.5 L 52.5 63.5 Z"
          fill="#0f172a"
          opacity="0.8"
        />
        {/* Warm Portal Light */}
        <path
          d="M 48.5 63.5 L 48.5 52.5 A 1.5 1.5 0 0 1 51.5 52.5 L 51.5 63.5 Z"
          fill="url(#csGoldGrad)"
          opacity="0.85"
        />

        {/* Pillar 3 */}
        <rect x="54.5" y="42.5" width="4.8" height="21" rx="0.8" fill="url(#csBuildingGrad)" />
        <rect x="53.5" y="42.5" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />
        <rect x="53.5" y="62" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />

        {/* Pillar 4 */}
        <rect x="67.5" y="42.5" width="4.8" height="21" rx="0.8" fill="url(#csBuildingGrad)" />
        <rect x="66.5" y="42.5" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />
        <rect x="66.5" y="62" width="6.8" height="1.5" rx="0.4" fill="#94a3b8" />
      </g>

      {/* 3. Stylobate Steps (Building Foundation) */}
      <rect x="22" y="63.5" width="56" height="2.8" rx="0.8" fill="url(#csBuildingGrad)" />
      <rect x="20" y="66.3" width="60" height="2.5" rx="0.8" fill="#94a3b8" />

      {/* 4. Open Knowledge Book Base */}
      <g filter="url(#csShadow)">
        {/* Book Base / Outer Hardcover (Gold Trim) */}
        <path
          d="M 16 80.5 C 28 77 39 76.5 50 82.5 C 61 76.5 72 77 84 80.5 L 84 83 C 72 79.5 61 79 50 85 C 39 79 28 79.5 16 83 Z"
          fill="url(#csGoldGrad)"
        />

        {/* Left Book Page */}
        <path
          d="M 50 78.5 C 38 72.5 27 73 16 77 L 16 80.5 C 27 76.5 38 76 50 82 Z"
          fill="url(#csBookGrad)"
        />
        {/* Left Page Text Lines Accent */}
        <path d="M 23 76.5 C 31 74.5 39 74.5 46 78" stroke="#94a3b8" strokeWidth="0.6" strokeLinecap="round" />
        <path d="M 24 78 C 32 76 39 76 46 79.5" stroke="#cbd5e1" strokeWidth="0.6" strokeLinecap="round" />

        {/* Right Book Page */}
        <path
          d="M 50 78.5 C 62 72.5 73 73 84 77 L 84 80.5 C 73 76.5 62 76 50 82 Z"
          fill="url(#csBookGrad)"
        />
        {/* Right Page Text Lines Accent */}
        <path d="M 54 78 C 61 74.5 69 74.5 77 76.5" stroke="#94a3b8" strokeWidth="0.6" strokeLinecap="round" />
        <path d="M 54 79.5 C 61 76 68 76 76 78" stroke="#cbd5e1" strokeWidth="0.6" strokeLinecap="round" />

        {/* Bookmark Ribbon */}
        <polygon points="48.8,82.5 51.2,82.5 50.8,88 50,86.5 49.2,88" fill="url(#csGoldGrad)" />
      </g>

      {/* 5. Graduation Cap (Mortarboard) - Atop Academy Pediment */}
      <g filter="url(#csShadow)">
        {/* Diamond Mortarboard */}
        <polygon
          points="50,9 67,15.5 50,22 33,15.5"
          fill="url(#csCapGrad)"
          stroke="#475569"
          strokeWidth="0.5"
        />
        {/* Cap Crown / Skull Band */}
        <path
          d="M 43 18.2 C 43 21.8 57 21.8 57 18.2"
          fill="#1e293b"
        />
        {/* Button */}
        <circle cx="50" cy="15.5" r="1.4" fill="url(#csGoldGrad)" />
        {/* Flowing Gold Tassel */}
        <path
          d="M 50 15.5 C 57 16 63 19 63.5 24"
          stroke="#fbbf24"
          strokeWidth="1"
          fill="none"
          strokeLinecap="round"
        />
        {/* Tassel End Drop */}
        <polygon points="62.5,24 64.5,27.5 61.5,27.5" fill="url(#csGoldGrad)" />
      </g>

      {/* 6. Student Silhouette Accents (Left & Right Flanks) */}
      {/* Left Student Silhouette (Scholar with notebook) */}
      <g opacity="0.9">
        <circle cx="14.5" cy="46" r="2.8" fill="url(#csStudentGrad)" />
        <path
          d="M 9.5 57 C 9.5 51 12 49.5 14.5 49.5 C 17 49.5 19.5 51 19.5 57 Z"
          fill="url(#csStudentGrad)"
        />
        {/* Mini Notebook in hand */}
        <rect x="16.5" y="52" width="2.5" height="3.5" rx="0.5" fill="#fef08a" />
      </g>

      {/* Right Student Silhouette (Graduate with mortarboard) */}
      <g opacity="0.9">
        <circle cx="85.5" cy="46" r="2.8" fill="url(#csStudentGrad)" />
        {/* Mini graduation cap */}
        <polygon points="85.5,41.5 89,43.2 85.5,44.8 82,43.2" fill="url(#csGoldGrad)" />
        <path
          d="M 80.5 57 C 80.5 51 83 49.5 85.5 49.5 C 88 49.5 90.5 51 90.5 57 Z"
          fill="url(#csStudentGrad)"
        />
        {/* Scroll / Diploma */}
        <line x1="81" y1="53" x2="83.5" y2="55.5" stroke="#fef08a" strokeWidth="1.2" strokeLinecap="round" />
      </g>

      {/* 7. Laurel Wreath Base Accents (Prestigious Shield Trim) */}
      <g fill="url(#csGoldGrad)" opacity="0.75">
        {/* Left leaves */}
        <ellipse cx="10" cy="67" rx="1.5" ry="3" transform="rotate(-35 10 67)" />
        <ellipse cx="11.5" cy="72" rx="1.5" ry="3" transform="rotate(-20 11.5 72)" />
        <ellipse cx="13.5" cy="76" rx="1.4" ry="2.6" transform="rotate(-10 13.5 76)" />

        {/* Right leaves */}
        <ellipse cx="90" cy="67" rx="1.5" ry="3" transform="rotate(35 90 67)" />
        <ellipse cx="88.5" cy="72" rx="1.5" ry="3" transform="rotate(20 88.5 72)" />
        <ellipse cx="86.5" cy="76" rx="1.4" ry="2.6" transform="rotate(10 86.5 76)" />
      </g>
    </svg>
  );
};

export default CampusLogo;
