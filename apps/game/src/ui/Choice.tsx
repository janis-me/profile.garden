import { useCallback } from 'react';
import { Button } from './Button.tsx';

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  title?: string;
}

/** One of a few values, as a row of toggle buttons (a segmented control). */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Names the group for screen readers. */
  label: string;
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="ui-choice" aria-label={label}>
      {options.map(o => (
        <ChoiceButton key={o.value} option={o} pressed={o.value === value} onChange={onChange} />
      ))}
    </fieldset>
  );
}

function ChoiceButton<T extends string>({
  option,
  pressed,
  onChange,
}: {
  option: ChoiceOption<T>;
  pressed: boolean;
  onChange: (value: T) => void;
}) {
  const click = useCallback(() => onChange(option.value), [onChange, option.value]);
  return (
    <Button size="small" pressed={pressed} title={option.title} onClick={click}>
      {option.label}
    </Button>
  );
}
