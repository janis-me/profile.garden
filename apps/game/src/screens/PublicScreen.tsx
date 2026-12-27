// The public screen at the start: who is live now, one after the other. Everybody sees it, so it only has streams that
// are fit for that (Media.publicBroadcasts) and that come without any warning. A quiet garden stands on it otherwise.
import { useEffect, useState } from 'react';
import { Boxes } from '../playground/Boxes.tsx';
import type { ScreenPicture } from './drawScreen.ts';
import { Glass } from './Glass.tsx';
import type { Media, PublicBroadcast } from './Media.ts';
import { useOnAir } from './onAir.ts';
import { idle, livePicture } from './pictures.ts';
import { PUBLIC_GLASS, SCREEN_CASE } from './screenCase.ts';

const PIXELS = { width: 512, height: 288 };
/** Each stream stays this long (ms). */
const TURN_MS = 25_000;
const DARK = idle();

/** Shows the streams in turn, and says which one is on. */
function useOnScreen(media: Media): ScreenPicture {
  const [picture, setPicture] = useState<ScreenPicture>(DARK);
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    let turn = 0;
    let shown: PublicBroadcast | null = null;
    const show = async () => {
      const all = await media.publicBroadcasts().catch((e: unknown) => {
        console.warn('public screen not loaded', e);
        return null;
      });
      const fit = all?.filter(b => b.details.warnings.length === 0) ?? [];
      const next = fit[turn % fit.length] ?? null;
      turn++;
      if (next === null || next.stream !== shown?.stream) {
        // with a warning a stream is in the window only
        const quiet = all?.length === 0 ? idle('Nobody is live right now') : DARK;
        const drawn = next ? await livePicture(next, next.name) : quiet;
        if (current) {
          shown = next;
          setPicture(drawn);
          useOnAir.setState({ broadcast: next });
        }
      }
      if (current) {
        timer = setTimeout(() => void show(), TURN_MS);
      }
    };
    void show();
    return () => {
      current = false;
      clearTimeout(timer);
      useOnAir.setState({ broadcast: null });
    };
  }, [media]);
  return picture;
}

/** Its front is at +x, and it stands on y = 0. */
export function PublicScreen({ media }: { media: Media }) {
  const picture = useOnScreen(media);
  return (
    <>
      <Boxes boxes={SCREEN_CASE} />
      <group position={[PUBLIC_GLASS.x, PUBLIC_GLASS.y, 0]} rotation-y={Math.PI / 2}>
        <Glass size={PUBLIC_GLASS} pixels={PIXELS} picture={picture} />
      </group>
    </>
  );
}
