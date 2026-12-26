import type { ReactNode } from 'react';
import { Icon } from './Icon.tsx';
import type { IconName } from './icons.ts';

/** A row of a `ui-list`: an icon or picture, a label with an optional second line, and an aside (a key, a chevron). */
export function ListRow({
  icon,
  picture,
  label,
  detail,
  aside,
  action,
  wrap = false,
  current,
  disabled,
  onClick,
}: {
  icon?: IconName;
  picture?: ReactNode;
  label: string;
  detail?: string | undefined;
  aside?: ReactNode;
  /** A button beside the row, for something else than the row does. */
  action?: ReactNode;
  /** The second line may take more than one. */
  wrap?: boolean;
  /** What this row opens is on screen. */
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <li className="ui-list__item">
      <button
        type="button"
        className="ui-list-row"
        data-wrap={wrap || undefined}
        aria-current={current || undefined}
        disabled={disabled}
        onClick={onClick}
      >
        {icon ? <Icon name={icon} /> : null}
        {picture}
        <span className="ui-list-row__text">
          <span>{label}</span>
          {detail ? <span className="ui-list-row__detail">{detail}</span> : null}
        </span>
        {aside}
      </button>
      {action}
    </li>
  );
}
