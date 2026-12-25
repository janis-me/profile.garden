import { type ReactNode, type Ref, useCallback } from 'react';
import { Button } from './Button.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './icons.ts';

/** A framed sheet of paper with a wooden title bar; the body scrolls, the foot stays. */
export function Panel({
  title,
  icon,
  className,
  foot,
  onClose,
  ref,
  children,
}: {
  title: string;
  icon?: IconName;
  className?: string;
  foot?: ReactNode;
  /** Adds a close button (Esc does the same) to the title bar. */
  onClose?: (() => void) | undefined;
  ref?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  const close = useCallback(() => onClose?.(), [onClose]);
  return (
    <section ref={ref} className={className ? `ui-panel ${className}` : 'ui-panel'} aria-label={title}>
      <header className="ui-panel__bar">
        {icon === undefined ? null : <Icon name={icon} />}
        <h2 className="ui-panel__title">{title}</h2>
        {onClose ? (
          <Button variant="danger" size="small" iconOnly aria-label="Close" title="Close (Esc)" onClick={close}>
            <Icon name="close" scale={1} />
          </Button>
        ) : null}
      </header>
      <div className="ui-panel__body">{children}</div>
      {foot === undefined ? null : <footer className="ui-panel__foot">{foot}</footer>}
    </section>
  );
}

/** A titled group of controls; `aside` sits at the right of the title (a counter, for example). */
export function Section({
  title,
  aside,
  disabled = false,
  children,
}: {
  title: string;
  aside?: ReactNode;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset className="ui-section" disabled={disabled}>
      <legend className="ui-section__title">
        <span>{title}</span>
        {aside === undefined ? null : <span className="ui-section__aside">{aside}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

export function Row({ align, children }: { align?: 'end' | 'between'; children: ReactNode }) {
  return (
    <div className="ui-row" data-align={align}>
      {children}
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="ui-hint">{children}</p>;
}

export function Message({ tone, children }: { tone?: 'error' | undefined; children: ReactNode }) {
  return (
    <p className="ui-message" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="ui-kbd">{children}</kbd>;
}
