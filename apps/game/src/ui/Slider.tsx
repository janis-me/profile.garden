import { type ChangeEvent, useCallback, useId } from 'react';

/** A labelled range input with its value shown next to it. */
export function Slider({
  label,
  min,
  max,
  step,
  value,
  format = String,
  disabled = false,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format?: (value: number) => string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const change = useCallback((e: ChangeEvent<HTMLInputElement>) => onChange(Number(e.target.value)), [onChange]);
  return (
    <div className="ui-slider">
      <label className="ui-slider__label" htmlFor={id}>
        {label}
      </label>
      <output className="ui-slider__value" htmlFor={id}>
        {format(value)}
      </output>
      <input
        id={id}
        className="ui-slider__input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={change}
      />
    </div>
  );
}
