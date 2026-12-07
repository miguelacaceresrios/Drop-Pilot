/** Quad visto desde arriba; las hélices giran cuando `spinning` está activo. */
export function DroneGlyph({ size = 32, spinning = false }: { size?: number; spinning?: boolean }) {
  const rotors: Array<[number, number]> = [[72, 72], [184, 72], [72, 184], [184, 184]];
  return (
    <svg
      className={`drone-glyph${spinning ? " spinning" : ""}`}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeLinecap="round" strokeWidth={20}>
        <line x1="80" y1="80" x2="176" y2="176" />
        <line x1="176" y1="80" x2="80" y2="176" />
      </g>
      {rotors.map(([cx, cy], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r={35} fill="none" stroke="currentColor" strokeWidth={13} />
          <g className={`prop ${i % 2 ? "ccw" : "cw"}`} style={{ transformOrigin: `${cx}px ${cy}px` }}>
            <line x1={cx - 24} y1={cy} x2={cx + 24} y2={cy} stroke="currentColor" strokeWidth={7} strokeLinecap="round" />
          </g>
        </g>
      ))}
      <rect x="102" y="102" width="52" height="52" rx="14" className="drone-body" />
      <circle cx="128" cy="128" r="11" className="drone-eye" />
    </svg>
  );
}
