import { Icon } from './Icon.tsx';

/** The picture of an account in a list or card, or a stand-in when it has none. */
export function AvatarPicture({ url }: { url: string | null | undefined }) {
  return (
    <span className="ui-avatar">
      {url ? <img src={url} alt="" loading="lazy" draggable={false} /> : <Icon name="person" />}
    </span>
  );
}
