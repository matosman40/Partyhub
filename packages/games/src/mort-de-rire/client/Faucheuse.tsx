/** La Faucheuse, dessinée pour ce jeu : capuche, crâne à l’air las, faux et chapeau de fête. */
export function Faucheuse({ talking = false, className = '' }: { talking?: boolean; className?: string }) {
  return (
    <svg className={`mdr-reaper ${talking ? 'is-talking' : ''} ${className}`} viewBox="0 0 260 300" aria-hidden="true">
      <g className="mdr-scythe">
        <path d="M214 40v250" stroke="#8a5a2b" strokeWidth="9" strokeLinecap="round" />
        <path d="M216 46C176 6 112 8 84 44c38-14 88-8 130 24z" fill="#ECEAE3" stroke="#14122E" strokeWidth="5" />
      </g>
      <path d="M128 64c-56 0-82 46-84 104L26 292h204l-18-124c-2-58-28-104-84-104z" fill="#3247E0" />
      <path
        d="M128 64c-56 0-82 46-84 104L26 292h60c-8-40-10-90 4-132 6-24 20-40 38-40s32 16 38 40c14 42 12 92 4 132h60l-18-124c-2-58-28-104-84-104z"
        fill="#241f63"
      />
      <ellipse cx="128" cy="160" rx="46" ry="54" fill="#0c0a1f" />
      <path d="M128 116c-28 0-40 20-40 42 0 18 8 26 14 32v14h52v-14c6-6 14-14 14-32 0-22-12-42-40-42z" fill="#ECEAE3" />
      <g className="mdr-eyes" fill="#14122E">
        <ellipse cx="111" cy="160" rx="11" ry="12" />
        <ellipse cx="145" cy="160" rx="11" ry="12" />
        <path d="M98 148h26M132 148h26" stroke="#ECEAE3" strokeWidth="9" />
        <circle cx="113" cy="163" r="3.4" fill="#FF4F8B" />
        <circle cx="147" cy="163" r="3.4" fill="#FF4F8B" />
      </g>
      <path d="M128 174l-6 12h12z" fill="#14122E" />
      <g className="mdr-jaw">
        <path d="M106 200h44v10c0 10-10 14-22 14s-22-4-22-14z" fill="#d9d5c8" />
        <path d="M116 200v14M128 200v16M140 200v14" stroke="#14122E" strokeWidth="3" />
      </g>
      <g transform="rotate(-12 116 90)">
        <path d="M92 100l28-66 28 66z" fill="#FFD23F" />
        <path d="M101 80l38 0M110 58l20 0" stroke="#FF4F8B" strokeWidth="8" />
        <circle cx="120" cy="32" r="10" fill="#FF4F8B" />
      </g>
      <circle cx="214" cy="190" r="14" fill="#ECEAE3" stroke="#14122E" strokeWidth="4" />
    </svg>
  );
}
