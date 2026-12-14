import React, { useId } from 'react';

/** A split log: swollen in the middle, cut straight at both ends */
const LOG = 'M10 3 Q20 -1 30 3 Q39 40 39 75 Q39 110 30 147 Q20 151 10 147 Q1 110 1 75 Q1 40 10 3 Z';

/**
 * One yut stick, filling its parent. Both faces are drawn; the parent's `data-flat` shows the flat one (배). The
 * marked stick carries 백 on its flat face.
 */
export const YutStick: React.FC<{ marked: boolean }> = React.memo(({ marked }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <>
      <svg
        viewBox="0 0 40 150"
        className="absolute inset-0 w-full h-full overflow-visible group-data-[flat=1]:opacity-0"
        aria-hidden
      >
        <defs>
          <linearGradient id={`bark${uid}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#4B220B" />
            <stop offset="0.3" stopColor="#B86E31" />
            <stop offset="0.46" stopColor="#EDB26C" />
            <stop offset="0.7" stopColor="#9A5623" />
            <stop offset="1" stopColor="#3E1B08" />
          </linearGradient>
        </defs>
        <path d={LOG} fill="#2A1204" opacity="0.4" transform="translate(5 6)" />
        <path d={LOG} fill={`url(#bark${uid})`} stroke="#2E1305" strokeWidth="2.5" />
        <path
          d="M7 30 Q4 75 8 122 M14 16 Q11 70 15 136 M27 14 Q31 70 26 138 M33 34 Q35 76 32 118"
          fill="none"
          stroke="#3E1B08"
          strokeWidth="1.6"
          opacity="0.55"
        />
        <path d="M10 3 Q20 -1 30 3 Q20 9 10 3 Z M10 147 Q20 151 30 147 Q20 141 10 147 Z" fill="#F3CE93" />
        {[42, 75, 108].map((y) => (
          <path
            key={y}
            d={`M11 ${y - 9} L29 ${y + 9} M29 ${y - 9} L11 ${y + 9}`}
            stroke="#2E1305"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        ))}
      </svg>
      <svg
        viewBox="0 0 40 150"
        className="absolute inset-0 w-full h-full overflow-visible opacity-0 group-data-[flat=1]:opacity-100"
        aria-hidden
      >
        <path d={LOG} fill="#2A1204" opacity="0.4" transform="translate(5 6)" />
        <path d={LOG} fill="#8A4A1C" stroke="#2E1305" strokeWidth="2.5" />
        <path
          d="M12.5 7 Q20 4 27.5 7 Q34 42 34 75 Q34 108 27.5 143 Q20 146 12.5 143 Q6 108 6 75 Q6 42 12.5 7 Z"
          fill="#FFE7B8"
        />
        <path
          d="M14 22 C12 60 16 90 13 128 M21 14 C23 50 18 96 22 136 M28 24 C26 64 30 92 27 126"
          fill="none"
          stroke="#DDAF6A"
          strokeWidth="1.8"
        />
        {marked && (
          <>
            <circle cx="20" cy="75" r="15.5" fill="#D6273D" />
            <text
              x="20"
              y="76"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="21"
              fontWeight="900"
              fill="#FFF6E0"
            >
              백
            </text>
          </>
        )}
      </svg>
    </>
  );
});
