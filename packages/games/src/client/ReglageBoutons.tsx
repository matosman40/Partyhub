/** Réglage à choix courts, en boutons : plus rapide qu’une liste à la télécommande. */
export function ReglageBoutons({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: unknown;
  options: Array<{ value: number | boolean; label: string }>;
  disabled: boolean;
  onChange: (value: number | boolean) => void;
}) {
  return (
    <>
      <p id={id}>{label}</p>
      <div role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            className={`btn small ${value === o.value ? 'primary' : ''}`}
            aria-pressed={value === o.value}
            disabled={disabled}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </>
  );
}
