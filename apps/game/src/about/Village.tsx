// Choose whom to follow and see where your garden goes (village.ts).
import { type CSSProperties, useCallback, useState } from 'react';
import { Icon } from '../ui/Icon.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { type Interest, NEIGHBOURS, plotFor, type Spot, VILLAGE } from './village.ts';

type Followed = Interest | 'news';

const ACCOUNTS: readonly { id: Followed; label: string }[] = [
  { id: 'birds', label: 'An account about birds' },
  { id: 'bread', label: 'An account about bread' },
  { id: 'trains', label: 'An account about trains' },
  { id: 'news', label: 'A big news site' },
];

const at = ({ x, y }: Spot): CSSProperties => ({
  left: `${(x / VILLAGE.columns) * 100}%`,
  top: `${(y / VILLAGE.rows) * 100}%`,
});

function sayWhy(follows: ReadonlySet<Followed>): string {
  const like = NEIGHBOURS.filter(n => follows.has(n.id)).map(n => `the ${n.name.toLowerCase()}`);
  if (like.length === NEIGHBOURS.length) {
    return 'You have something in common with everybody, so you live in the middle.';
  }
  if (like.length === 2) {
    return `You live halfway between ${like.join(' and ')}.`;
  }
  if (like.length === 1) {
    return `You live with ${like[0]}, because you follow the same account.`;
  }
  return follows.has('news')
    ? 'Everybody here follows the news site, so it does not tell us where you belong.'
    : 'You follow nobody, so we do not know where you belong.';
}

export function Village() {
  const [follows, setFollows] = useState<ReadonlySet<Followed>>(new Set(['birds']));
  const change = useCallback(
    (id: Followed, on: boolean) => setFollows(f => new Set(on ? [...f, id] : [...f].filter(other => other !== id))),
    [],
  );
  const spot = plotFor(follows as ReadonlySet<Interest>);
  return (
    <figure className="figure figure--split">
      <div className="figure__form">
        <p className="figure__title">Whom do you follow?</p>
        {ACCOUNTS.map(a => (
          <Follow key={a.id} id={a.id} label={a.label} on={follows.has(a.id)} onChange={change} />
        ))}
        <p className="figure__sign" role="status">
          {sayWhy(follows)}
        </p>
      </div>
      <div className="village" style={{ aspectRatio: `${VILLAGE.columns} / ${VILLAGE.rows}` }}>
        {NEIGHBOURS.map(n => (
          <span key={n.id} className="village__sign" style={at(n.sign)}>
            {n.name}
          </span>
        ))}
        {NEIGHBOURS.flatMap(n =>
          n.houses.map(h => (
            <span key={`${h.x}-${h.y}`} className="village__plot" style={at(h)}>
              <Icon name="house" />
            </span>
          )),
        )}
        {spot ? (
          <span className="village__plot village__plot--you" style={at(spot)}>
            You
          </span>
        ) : null}
      </div>
    </figure>
  );
}

function Follow({
  id,
  label,
  on,
  onChange,
}: {
  id: Followed;
  label: string;
  on: boolean;
  onChange: (id: Followed, on: boolean) => void;
}) {
  const change = useCallback((next: boolean) => onChange(id, next), [onChange, id]);
  return <Toggle label={label} checked={on} onChange={change} />;
}
