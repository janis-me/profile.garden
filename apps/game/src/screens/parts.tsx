// Small parts that the views of the screen window share.
import type { ReactNode } from 'react';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';

/** A link out of the game; the new tab takes the focus, and the game waits here. */
export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="ui-button" data-size="small" href={href} target="_blank" rel="noopener noreferrer">
      <Icon name="external" scale={1} />
      {children}
    </a>
  );
}

/** Stands in the middle of a view that has nothing to list. */
export function Quiet({ children }: { children: ReactNode }) {
  return <div className="screen-quiet">{children}</div>;
}

export function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Quiet>
      <p role="alert">{what} did not load. Maybe the connection is down for a moment.</p>
      <Button variant="primary" onClick={onRetry}>
        Try again
      </Button>
    </Quiet>
  );
}
