import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { Marks } from './marks.ts';
import { useLikes } from './useLikes.ts';

export function LikeButton({ marks, did, onClick }: { marks: Marks; did: string; onClick: () => void }) {
  const { liked, count } = useLikes(marks, did);
  const label = liked ? 'Take back my like' : 'Like this garden';
  return (
    <Button className="like-button" pressed={liked} aria-label={label} title={`${label} (L)`} onClick={onClick}>
      <Icon name="heart" />
      {count ? <span>{count.toLocaleString('en')}</span> : null}
    </Button>
  );
}
