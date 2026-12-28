/** La patate, sa mèche et son humeur : elle panique à mesure que la chaleur monte. */
export function Patate({ chaleur, boum = false }: { chaleur: 1 | 2 | 3; boum?: boolean }) {
  if (boum) {
    return (
      <svg className="pc-patate is-boum" viewBox="0 0 300 300" aria-hidden="true">
        <path
          d="M150 8l30 62 62-36-18 70 70 12-58 42 42 58-70-4-6 72-52-50-52 50-6-72-70 4 42-58L6 116l70-12L58 34l62 36z"
          fill="#ff4f8b"
        />
        <path
          d="M150 62l16 40 42-20-14 44 44 10-38 26 24 38-44-4-6 44-24-32-24 32-6-44-44 4 24-38-38-26 44-10-14-44 42 20z"
          fill="#ffd23f"
        />
      </svg>
    );
  }
  return (
    <svg className={`pc-patate is-${chaleur}`} viewBox="0 0 300 300" aria-hidden="true">
      <path d="M196 74q8-34 40-34" stroke="#eceae3" strokeWidth="9" fill="none" strokeLinecap="round" />
      <g className="pc-flamme">
        <path d="M240 8q26 24 8 48-26 6-26-20 12 6 18-28z" fill="#ff4f8b" />
        <path d="M239 28q12 14 3 25-13 2-12-11 5 3 9-14z" fill="#ffd23f" />
      </g>
      <path
        d="M70 120c18-46 96-70 146-44s62 92 34 140-104 66-158 42S52 168 70 120z"
        fill="#3247e0"
        transform="translate(10 10)"
      />
      <path className="pc-peau" d="M70 120c18-46 96-70 146-44s62 92 34 140-104 66-158 42S52 168 70 120z" />
      <g fill="#14122e" opacity=".35">
        <circle cx="96" cy="196" r="6" />
        <circle cx="222" cy="118" r="7" />
        <circle cx="206" cy="222" r="5" />
        <circle cx="116" cy="112" r="5" />
      </g>
      <g fill="#eceae3" stroke="#14122e" strokeWidth="6">
        <circle cx="132" cy="150" r="22" />
        <circle cx="190" cy="150" r="22" />
      </g>
      <circle cx="136" cy="154" r="8" fill="#14122e" />
      <circle cx="186" cy="154" r="8" fill="#14122e" />
      {chaleur === 1 && (
        <path d="M138 198q22 18 46 0" stroke="#14122e" strokeWidth="8" fill="none" strokeLinecap="round" />
      )}
      {chaleur === 2 && (
        <path d="M136 204q12-12 24 0t26 0" stroke="#14122e" strokeWidth="8" fill="none" strokeLinecap="round" />
      )}
      {chaleur === 3 && <ellipse cx="161" cy="206" rx="20" ry="24" fill="#14122e" />}
    </svg>
  );
}
