import type { ButtonHTMLAttributes, SyntheticEvent } from 'react';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  variant?: 'default' | 'primary' | 'danger' | 'ghost';
  size?: 'default' | 'small';
  /** A toggle button's state (aria-pressed); leave undefined for plain buttons. */
  pressed?: boolean;
  /** Submit a form instead of acting on click. */
  submit?: boolean;
}

/** Keeps keyboard focus where it was, so game shortcuts keep working after a click. */
const keepFocus = (e: SyntheticEvent) => e.preventDefault();

export function Button({
  variant = 'default',
  size = 'default',
  pressed,
  submit = false,
  className,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={submit ? 'submit' : 'button'}
      className={className ? `ui-button ${className}` : 'ui-button'}
      data-variant={variant === 'default' ? undefined : variant}
      data-size={size === 'default' ? undefined : size}
      aria-pressed={pressed}
      onMouseDown={submit ? undefined : keepFocus}
      {...rest}
    />
  );
}
