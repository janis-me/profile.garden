import { type ChangeEvent, type ReactNode, useCallback, useId } from 'react';

/** A labelled text of several lines; `aside` sits at the right of the label (a counter, for example). */
export function TextArea({
  label,
  aside,
  rows,
  value,
  placeholder,
  disabled = false,
  onChange,
}: {
  label: string;
  aside?: ReactNode;
  rows: number;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const change = useCallback((e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value), [onChange]);
  return (
    <div>
      <div className="ui-setting">
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      <div className="ui-field ui-field--lines">
        <textarea
          id={id}
          className="ui-field__input"
          rows={rows}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={change}
        />
      </div>
    </div>
  );
}
