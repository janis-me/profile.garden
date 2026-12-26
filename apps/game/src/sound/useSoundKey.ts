// N turns all sounds off and on again, wherever the player is: in the game, in a window or in the plot editor.
import { useEffect } from 'react';
import { notify } from '../app/ui.ts';
import { KEYS } from '../player/keys.ts';
import { typing } from '../player/state.ts';
import { usePrefs } from '../settings.ts';

export function useSoundKey(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== KEYS.sound || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing()) {
        return;
      }
      const { sound, setSound } = usePrefs.getState();
      setSound(!sound);
      notify(sound ? 'Sounds are off. N turns them on again.' : 'Sounds are on.');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
