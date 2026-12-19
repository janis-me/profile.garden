import { type ReactNode, type SyntheticEvent, useCallback } from 'react';

const keepFocus = (e: SyntheticEvent) => e.preventDefault();

/** An on/off setting: the label, an optional hint under it, and a switch. The whole row is the hit target. */
export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: ReactNode;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const click = useCallback(() => onChange(!checked), [onChange, checked]);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="ui-toggle"
      onMouseDown={keepFocus}
      onClick={click}
    >
      <span className="ui-toggle__text">
        <span>{label}</span>
        {hint === undefined ? null : <span className="ui-toggle__hint">{hint}</span>}
      </span>
      <span className="ui-toggle__switch" aria-hidden="true" />
    </button>
  );
}
