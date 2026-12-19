import type { ReactNode } from 'react';

export function Panel({ title, className, children }: { title?: string; className?: string; children: ReactNode }) {
  return (
    <section className={className ? `ui-panel ${className}` : 'ui-panel'}>
      {title === undefined ? null : <h2 className="ui-panel__title">{title}</h2>}
      {children}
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
        {aside}
      </legend>
      {children}
    </fieldset>
  );
}

export function Row({ align, children }: { align?: 'end'; children: ReactNode }) {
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
