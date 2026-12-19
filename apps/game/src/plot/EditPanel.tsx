// The DOM side of the plot editor: the account box (sign in, edit, sign out) and the side panel while editing. Every
// control runs one Action through `run`, so components get stable callbacks and the panel has one place that maps
// clicks to editor calls.
import { type ReactNode, type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Button, type ButtonProps } from '../ui/Button.tsx';
import { Hint, Kbd, Message, Panel, Row, Section } from '../ui/Panel.tsx';
import { Swatch } from '../ui/Swatch.tsx';
import { Tile, Tiles } from '../ui/Tile.tsx';
import {
  DECORATIONS,
  type Decoration,
  decorationById,
  FENCE_COLOURS,
  FENCE_STYLES,
  fenceStyle,
  GROUND_STYLES,
  groundStyle,
} from './catalog.ts';
import { type Draft, setFenceColour, setFenceStyle, setGround } from './draft.ts';
import { type EditorState, type PlotEditor, TURN } from './editor.ts';
import { MAX_ITEMS } from './grid.ts';
import { ItemPreview, type Thumbnails } from './ItemPreview.tsx';
import type { ItemGeometries } from './itemMesh.ts';
import { useStore } from './store.ts';

type Rgb = { r: number; g: number; b: number };

type Action =
  | { type: 'fence'; style: string }
  | { type: 'paint'; colour: Rgb }
  | { type: 'ground'; style: string }
  | { type: 'pick'; kind: string }
  | { type: 'turn'; degrees: number }
  | { type: 'remove' | 'undo' | 'redo' | 'save' | 'close' | 'latest' | 'overwrite' | 'signOut' };

function draftEdit(a: Action): ((d: Draft) => Draft) | null {
  switch (a.type) {
    case 'fence':
      return d => setFenceStyle(d, a.style);
    case 'paint':
      return d => setFenceColour(d, a.colour);
    case 'ground':
      return d => setGround(d, a.style);
    default:
      return null;
  }
}

const COMMANDS: Partial<Record<Action['type'], (editor: PlotEditor) => unknown>> = {
  remove: e => e.removeSelected(),
  undo: e => e.undo(),
  redo: e => e.redo(),
  close: e => e.close(),
  save: e => e.save(),
  latest: e => e.loadLatest(),
  overwrite: e => e.overwrite(),
  signOut: e => e.signOut(),
};

function run(editor: PlotEditor, a: Action): void {
  const f = draftEdit(a);
  if (f) {
    editor.edit(f);
  } else if (a.type === 'pick') {
    editor.pick(a.kind);
  } else if (a.type === 'turn') {
    editor.rotate(a.degrees);
  } else {
    void COMMANDS[a.type]?.(editor);
  }
}

function useAction(editor: PlotEditor, action: Action): () => void {
  return useCallback(() => run(editor, action), [editor, action]);
}

function ActionButton({ editor, action, ...rest }: { editor: PlotEditor; action: Action } & ButtonProps) {
  return <Button {...rest} onClick={useAction(editor, action)} />;
}

const A = {
  signOut: { type: 'signOut' },
  turnLeft: { type: 'turn', degrees: -TURN },
  turnRight: { type: 'turn', degrees: TURN },
  remove: { type: 'remove' },
  undo: { type: 'undo' },
  redo: { type: 'redo' },
  save: { type: 'save' },
  close: { type: 'close' },
  latest: { type: 'latest' },
  overwrite: { type: 'overwrite' },
} satisfies Record<string, Action>;

const FENCE_ACTIONS = FENCE_STYLES.map(f => ({ f, action: { type: 'fence', style: f.id } satisfies Action }));
const PAINT_ACTIONS = FENCE_COLOURS.map(c => ({ c, action: { type: 'paint', colour: c } satisfies Action }));
const GROUND_ACTIONS = GROUND_STYLES.map(g => ({ g, action: { type: 'ground', style: g.id } satisfies Action }));
const PICK_ACTIONS = new Map(DECORATIONS.map(d => [d.id, { type: 'pick', kind: d.id } satisfies Action]));

/**
 * Sign-in, top right under the search field (on small screens only in the menu). Signed in, it offers the way to the
 * account's plot; editing starts from the plot card there (PlotCard.tsx).
 */
export function AccountBox({ editor, onHome }: { editor: PlotEditor; onHome: () => void }) {
  const phase = useStore(editor.store, s => s.phase);
  if (phase !== 'off') {
    return null;
  }
  return (
    <Panel className="account">
      <AccountControls editor={editor} onHome={onHome} />
    </Panel>
  );
}

/** Sign in, or go to the account's plot and sign out. */
export function AccountControls({ editor, onHome }: { editor: PlotEditor; onHome: () => void }) {
  const account = useStore(editor.store, s => s.account);
  const home = useStore(editor.store, s => s.home);
  const message = useStore(editor.store, s => s.message);
  const input = useRef<HTMLInputElement>(null);

  const submit = useCallback(
    (e: SyntheticEvent) => {
      e.preventDefault();
      const handle = input.current?.value.trim() ?? '';
      if (handle) {
        void editor.signIn(handle);
      }
    },
    [editor],
  );

  return (
    <>
      {account ? (
        <Row>
          <Button variant="primary" disabled={home === null} onClick={onHome}>
            Go to my plot
          </Button>
          <ActionButton editor={editor} action={A.signOut} variant="ghost" title={account.did}>
            Sign out
          </ActionButton>
        </Row>
      ) : (
        <form className="ui-row ui-row--fill" onSubmit={submit}>
          <input
            ref={input}
            className="ui-field"
            placeholder="you.bsky.social"
            aria-label="Your handle"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
          />
          <Button submit variant="primary">
            Sign in
          </Button>
        </form>
      )}
      {message === null ? null : <Message>{message}</Message>}
    </>
  );
}

/** The side panel in edit mode. */
export function EditPanel({
  editor,
  geoms,
  forceWebGL,
}: {
  editor: PlotEditor;
  geoms: ItemGeometries;
  forceWebGL: boolean;
}) {
  const s = useStore(editor.store, x => x);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (editor.dirty) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editor]);

  if (s.phase === 'off') {
    return null;
  }
  if (s.phase === 'loading') {
    return (
      <Panel className="editor" title="Your plot">
        <Hint>Loading your plot</Hint>
      </Panel>
    );
  }
  const editing = s.phase === 'editing';
  return (
    <Panel className="editor" title="Your plot">
      <Looks editor={editor} s={s} />
      <Decorations editor={editor} s={s} geoms={geoms} forceWebGL={forceWebGL} />
      <Row>
        <ActionButton editor={editor} action={A.undo} disabled={!editing || s.past.length === 0} title="Ctrl+Z">
          Undo
        </ActionButton>
        <ActionButton editor={editor} action={A.redo} disabled={!editing || s.future.length === 0} title="Ctrl+Shift+Z">
          Redo
        </ActionButton>
      </Row>
      {s.phase === 'conflict' ? (
        <Row align="end">
          <ActionButton editor={editor} action={A.latest}>
            Load latest
          </ActionButton>
          <ActionButton editor={editor} action={A.overwrite} variant="danger">
            Overwrite
          </ActionButton>
        </Row>
      ) : (
        <Row align="end">
          <ActionButton editor={editor} action={A.close} variant="ghost" disabled={s.phase === 'saving'} title="Esc">
            Close
          </ActionButton>
          <ActionButton editor={editor} action={A.save} variant="primary" disabled={!editing || s.draft === s.saved}>
            {saveLabel(s)}
          </ActionButton>
        </Row>
      )}
      {s.message === null ? null : (
        <Message tone={s.message.startsWith('could not') ? 'error' : undefined}>{s.message}</Message>
      )}
    </Panel>
  );
}

/** The save button tells the state: there is nothing new to save, a save is running, or there are changes. */
function saveLabel(s: EditorState): string {
  if (s.phase === 'saving') {
    return 'Saving';
  }
  return s.draft === s.saved ? 'Saved' : 'Save';
}

function PaintSwatch({ editor, c, action, pressed }: { editor: PlotEditor; c: Rgb; action: Action; pressed: boolean }) {
  return (
    <Swatch
      color={`rgb(${c.r} ${c.g} ${c.b})`}
      label={`paint rgb ${c.r} ${c.g} ${c.b}`}
      pressed={pressed}
      onClick={useAction(editor, action)}
    />
  );
}

const sameColour = (a: Rgb | undefined, b: Rgb): boolean => a?.r === b.r && a.g === b.g && a.b === b.b;

function Looks({ editor, s }: { editor: PlotEditor; s: EditorState }) {
  const fence = fenceStyle(s.draft.fence?.style);
  const ground = groundStyle(s.draft.ground?.style);
  const disabled = s.phase !== 'editing';
  return (
    <>
      <Section title="Fence" disabled={disabled}>
        <Row>
          {FENCE_ACTIONS.map(({ f, action }) => (
            <ActionButton key={f.id} editor={editor} action={action} size="small" pressed={f.id === fence.id}>
              {f.label}
            </ActionButton>
          ))}
        </Row>
        {fence.painted ? (
          <Row>
            {PAINT_ACTIONS.map(({ c, action }) => (
              <PaintSwatch
                key={`${c.r},${c.g},${c.b}`}
                editor={editor}
                c={c}
                action={action}
                pressed={sameColour(s.draft.fence?.color, c)}
              />
            ))}
          </Row>
        ) : null}
      </Section>
      <Section title="Ground" disabled={disabled}>
        <Row>
          {GROUND_ACTIONS.map(({ g, action }) => (
            <ActionButton key={g.id} editor={editor} action={action} size="small" pressed={g.id === ground.id}>
              {g.label}
            </ActionButton>
          ))}
        </Row>
      </Section>
    </>
  );
}

function DecorationTile({
  editor,
  deco,
  image,
  pressed,
  disabled,
  onHover,
}: {
  editor: PlotEditor;
  deco: Decoration;
  image: string | undefined;
  pressed: boolean;
  disabled: boolean;
  onHover: (id: string | null) => void;
}) {
  const hover = useCallback((over: boolean) => onHover(over ? deco.id : null), [onHover, deco.id]);
  const action = PICK_ACTIONS.get(deco.id) ?? A.close;
  return (
    <Tile
      image={image}
      label={deco.label}
      pressed={pressed}
      disabled={disabled}
      onClick={useAction(editor, action)}
      onHover={hover}
    />
  );
}

/** Still pictures survive closing the panel; they depend only on the templates. */
let thumbnailCache: { geoms: ItemGeometries; thumbs: Thumbnails } | null = null;

function Decorations({
  editor,
  s,
  geoms,
  forceWebGL,
}: {
  editor: PlotEditor;
  s: EditorState;
  geoms: ItemGeometries;
  forceWebGL: boolean;
}) {
  const [thumbs, setThumbs] = useState<Thumbnails | null>(
    thumbnailCache?.geoms === geoms ? thumbnailCache.thumbs : null,
  );
  const [hovered, setHovered] = useState<string | null>(null);
  const baked = useCallback(
    (t: Thumbnails) => {
      thumbnailCache = { geoms, thumbs: t };
      setThumbs(t);
    },
    [geoms],
  );
  const count = s.draft.items?.length ?? 0;
  const placing = s.tool.type === 'place' ? s.tool : null;
  const selected = s.selection === null ? undefined : editor.layout().placed.find(p => p.index === s.selection);
  const shown = decorationById.get(hovered ?? placing?.kind ?? selected?.deco.id ?? '') ?? null;
  const full = count >= MAX_ITEMS;

  return (
    <Section title="Decorations" aside={<span>{`${count} / ${MAX_ITEMS}`}</span>} disabled={s.phase !== 'editing'}>
      <ItemPreview
        geoms={geoms}
        shown={shown}
        spinning={hovered !== null || placing !== null}
        forceWebGL={forceWebGL}
        onThumbnails={thumbs ? undefined : baked}
      />
      <Tiles>
        {DECORATIONS.map(d => (
          <DecorationTile
            key={d.id}
            editor={editor}
            deco={d}
            image={thumbs?.get(d.id)}
            pressed={placing?.kind === d.id}
            disabled={full}
            onHover={setHovered}
          />
        ))}
      </Tiles>
      <ToolHint placing={placing !== null} full={full} />
      <Row>
        <ActionButton editor={editor} action={A.turnLeft} size="small" disabled={!(placing || selected)} title="Q">
          Turn left
        </ActionButton>
        <ActionButton editor={editor} action={A.turnRight} size="small" disabled={!(placing || selected)} title="E">
          Turn right
        </ActionButton>
        <ActionButton
          editor={editor}
          action={A.remove}
          size="small"
          variant="danger"
          disabled={!selected}
          title="Delete"
        >
          Remove
        </ActionButton>
      </Row>
    </Section>
  );
}

function ToolHint({ placing, full }: { placing: boolean; full: boolean }): ReactNode {
  if (full) {
    return <Hint>The plot is full. Remove an item to add another.</Hint>;
  }
  if (placing) {
    return (
      <Hint>
        Click a free cell to place. <Kbd>Q</Kbd> <Kbd>E</Kbd> turn, <Kbd>Esc</Kbd> stops.
      </Hint>
    );
  }
  return <Hint>Pick a decoration. Click an item to select it, drag it to move it.</Hint>;
}
