import type { ReactNode, SyntheticEvent } from 'react';

const keepFocus = (e: SyntheticEvent) => e.preventDefault();

/** A picture choice in a grid of tiles (`ui-tiles`). */
export function Tile({
  image,
  pixelated = false,
  label,
  pressed,
  disabled = false,
  onClick,
  onHover,
}: {
  image: string | undefined;
  /** Pixel art: shown whole, with sharp pixels. */
  pixelated?: boolean;
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
  /** Called with true when the pointer enters and false when it leaves. */
  onHover?: (over: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="ui-tile"
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={keepFocus}
      onClick={onClick}
      onPointerEnter={onHover ? () => onHover(true) : undefined}
      onPointerLeave={onHover ? () => onHover(false) : undefined}
    >
      {image ? (
        <img className="ui-tile__image" data-pixelated={pixelated || undefined} src={image} alt="" />
      ) : (
        <span className="ui-tile__image" />
      )}
      <span>{label}</span>
    </button>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <div className="ui-tiles">{children}</div>;
}
