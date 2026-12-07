import React from 'react';

interface CampusLogoProps {
  className?: string;
  size?: number | string;
  animated?: boolean;
  label?: string;
}

export const CampusLogo: React.FC<CampusLogoProps> = ({
  className = 'w-10 h-10',
  size,
  animated = true,
  label = 'University of the Philippines Integrated School Logo',
}) => {
  const combinedClassName = [
    'relative inline-flex items-center justify-center rounded-full bg-white ring-2 ring-[var(--up-gold)] shadow-md overflow-hidden select-none shrink-0',
    animated ? 'campus-logo-animated' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={combinedClassName}
      style={size ? { width: size, height: size } : undefined}
      role="img"
      aria-label={label}
    >
      <img
        src="/upis-logo.jpg"
        alt={label}
        draggable={false}
        className="w-full h-full rounded-full object-cover object-center scale-[1.28]"
      />
    </span>
  );
};
