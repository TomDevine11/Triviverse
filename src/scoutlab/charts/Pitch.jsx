import { PITCH_LINE } from '../palette'

// Pitch markings in metres (105 x 68). `half` draws the attacking half, goal at the top.
export function HalfPitch({ children, className = '', label }) {
  return (
    <svg data-chart viewBox="-2 -2 72 56.5" className={`w-full h-auto ${className}`} role="img" aria-label={label}>
      <rect x="0" y="0" width="68" height="52.5" rx="0.6" className="fill-board" />
      <g fill="none" stroke={PITCH_LINE} strokeWidth="0.3">
        <rect x="0" y="0" width="68" height="52.5" />
        <rect x={34 - 20.16} y="0" width="40.32" height="16.5" />
        <rect x={34 - 9.16} y="0" width="18.32" height="5.5" />
        <rect x={34 - 3.66} y="-1.4" width="7.32" height="1.4" />
        <path d={`M ${34 - 7.3} 16.5 A 9.15 9.15 0 0 0 ${34 + 7.3} 16.5`} />
        <path d={`M ${34 - 9.15} 52.5 A 9.15 9.15 0 0 1 ${34 + 9.15} 52.5`} />
        <circle cx="34" cy="11" r="0.35" fill={PITCH_LINE} />
      </g>
      {children}
    </svg>
  )
}

export function FullPitch({ children, className = '', label }) {
  return (
    <svg data-chart viewBox="-2 -2 109 72" className={`w-full h-auto ${className}`} role="img" aria-label={label}>
      <rect x="0" y="0" width="105" height="68" rx="0.6" className="fill-board" />
      {children}
      <g fill="none" stroke={PITCH_LINE} strokeWidth="0.35">
        <rect x="0" y="0" width="105" height="68" />
        <line x1="52.5" y1="0" x2="52.5" y2="68" />
        <circle cx="52.5" cy="34" r="9.15" />
        <rect x="0" y={34 - 20.16} width="16.5" height="40.32" />
        <rect x={105 - 16.5} y={34 - 20.16} width="16.5" height="40.32" />
        <rect x="0" y={34 - 9.16} width="5.5" height="18.32" />
        <rect x={105 - 5.5} y={34 - 9.16} width="5.5" height="18.32" />
      </g>
    </svg>
  )
}
