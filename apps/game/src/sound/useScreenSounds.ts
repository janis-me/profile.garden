// The sounds of the screen: buttons, windows and the plot editor. They follow from the state, so no button and no
// window has to know about sound.
import { useEffect } from 'react';
import { useUi } from '../app/ui.ts';
import type { EditorState, PlotEditor } from '../plot/editor.ts';
import type { Effect } from './effects.ts';
import { sound } from './engine.ts';

const PRESSABLE = 'button, a[href], select, input[type="checkbox"], input[type="radio"]';

/** What a change in the editor sounds like; null for one that is not heard. */
export function editorSound(before: EditorState, now: EditorState): Effect | null {
  if (before.phase === 'saving' && now.phase === 'editing' && now.saved !== before.saved) {
    return 'saved';
  }
  if (before.phase !== 'editing' || now.phase !== 'editing' || now.draft === before.draft) {
    return null;
  }
  const more = (now.draft.items?.length ?? 0) - (before.draft.items?.length ?? 0);
  if (more === 0) {
    // moved by one cell, turned or painted
    return 'click';
  }
  return more > 0 ? 'place' : 'remove';
}

export function useScreenSounds(editor: PlotEditor): void {
  useEffect(() => {
    const press = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(PRESSABLE)) {
        sound.play('click');
      }
    };
    // in the capture phase: a button may be gone, or keep the event to itself, after its own handler
    document.addEventListener('click', press, true);
    const windows = useUi.subscribe((now, before) => {
      if (now.windows.length !== before.windows.length) {
        sound.play(now.windows.length > before.windows.length ? 'open' : 'close');
      }
    });
    let state = editor.store.get();
    const edits = editor.store.subscribe(() => {
      const now = editor.store.get();
      const heard = editorSound(state, now);
      state = now;
      if (heard) {
        sound.play(heard);
      }
    });
    return () => {
      document.removeEventListener('click', press, true);
      windows();
      edits();
    };
  }, [editor]);
}
