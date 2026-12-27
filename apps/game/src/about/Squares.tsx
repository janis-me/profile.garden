// All accounts as squares of the same size, and how few of them become gardens.
import numbers from './data/numbers.json' with { type: 'json' };

const EACH = 100_000;
const { accounts, active, gardens } = numbers;
const built = Math.round(gardens / EACH);
const left = Math.round(active / EACH) - built;
const all = Math.round(accounts / EACH);

function kind(i: number): string | undefined {
  if (i < built) {
    return 'garden';
  }
  return i < built + left ? 'left' : undefined;
}

export function Squares() {
  return (
    <figure className="figure">
      <div
        className="squares"
        role="img"
        aria-label={`${all} squares for all accounts, ${built} of them gardens and ${left} left out by choice or gone`}
      >
        {Array.from({ length: all }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the squares never change
          <span key={i} data-kind={kind(i)} />
        ))}
      </div>
      <figcaption className="legend">
        <span data-kind="garden">Has a garden</span>
        <span data-kind="left">Active, but hidden or gone</span>
        <span>All others</span>
        <span className="legend__note">One square is 100,000 accounts.</span>
      </figcaption>
    </figure>
  );
}
