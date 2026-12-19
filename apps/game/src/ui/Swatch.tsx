import type { SyntheticEvent } from 'react';

const keepFocus = (e: SyntheticEvent) => e.preventDefault();

/** A colour choice; `label` names it for screen readers. */
export function Swatch({
  color,
  label,
  pressed,
  onClick,
}: {
  color: string;
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ui-swatch"
      style={{ background: color }}
      aria-label={label}
      aria-pressed={pressed}
      onMouseDown={keepFocus}
      onClick={onClick}
    />
  );
}
