// The side panel of the plot editor. Every control runs one Action through `run`, so components get stable callbacks and
// the panel has one place that maps clicks to editor calls.
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { isFeed, SCREEN_APPS, type ScreenApp } from '../screens/Media.ts';
import { sourceOf } from '../screens/plotScreens.ts';
import { Button, type ButtonProps } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { IconName } from '../ui/icons.ts';
import { Hint, Kbd, Message, Panel, Row, Section } from '../ui/Panel.tsx';
import { Swatch } from '../ui/Swatch.tsx';
import { Tile, Tiles } from '../ui/Tile.tsx';
import { useTouch } from '../ui/touch.ts';
import {
  DECORATIONS,
  type Decoration,
  decorationById,
  FENCE_COLOURS,
  FENCE_STYLES,
  fenceStyle,
  GROUND_STYLES,
  groundStyle,
  SCREEN,
} from './catalog.ts';
import { type Draft, setFenceColour, setFenceStyle, setGround, setSource } from './draft.ts';
import { type EditorState, type PlotEditor, TURN } from './editor.ts';
import { MAX_ITEMS, type Placed } from './grid.ts';
import { ItemPreview, type Thumbnails } from './ItemPreview.tsx';
import type { ItemGeometries } from './itemMesh.ts';
import { useSheet } from './sheet.ts';
import { useStore } from './store.ts';

type Rgb = { r: number; g: number; b: number };

type Action =
  | { type: 'fence'; style: string }
  | { type: 'paint'; colour: Rgb }
  | { type: 'ground'; style: string }
  | { type: 'source'; item: number; source: string }
  | { type: 'pick'; kind: string }
  | { type: 'turn'; degrees: number }
  | { type: 'remove' | 'undo' | 'redo' | 'save' | 'close' | 'latest' | 'overwrite' };

function draftEdit(a: Action): ((d: Draft) => Draft) | null {
  switch (a.type) {
    case 'fence':
      return d => setFenceStyle(d, a.style);
    case 'paint':
      return d => setFenceColour(d, a.colour);
    case 'ground':
      return d => setGround(d, a.style);
    case 'source':
      return d => setSource(d, a.item, a.source);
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
  const close = useAction(editor, A.close);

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
      <Panel className="editor" title="Your plot" icon="pencil">
        <Hint>Loading your plot</Hint>
      </Panel>
    );
  }
  const editing = s.phase === 'editing';
  const selected = selectedItem(editor, s);
  return (
    <Panel
      className="editor"
      title="Your plot"
      icon="pencil"
      onClose={s.phase === 'saving' ? undefined : close}
      foot={
        <>
          {s.message === null ? null : (
            <Message tone={s.message.startsWith('could not') ? 'error' : undefined}>{s.message}</Message>
          )}
          {editing && selected?.deco.id === SCREEN ? (
            <SourceChoice
              editor={editor}
              item={selected.index}
              source={sourceOf(s.draft.items?.[selected.index]?.item)}
            />
          ) : null}
          <Row align="between">
            <Row>
              <IconButton
                editor={editor}
                action={A.undo}
                icon="undo"
                label="Undo (Ctrl+Z)"
                off={!editing || !s.past.length}
              />
              <IconButton
                editor={editor}
                action={A.redo}
                icon="redo"
                label="Redo (Ctrl+Shift+Z)"
                off={!editing || !s.future.length}
              />
            </Row>
            {s.phase === 'conflict' ? (
              <Row>
                <ActionButton editor={editor} action={A.latest}>
                  Load latest
                </ActionButton>
                <ActionButton editor={editor} action={A.overwrite} variant="danger">
                  Overwrite
                </ActionButton>
              </Row>
            ) : (
              <ActionButton
                editor={editor}
                action={A.save}
                variant="primary"
                disabled={!editing || s.draft === s.saved}
              >
                {saveLabel(s)}
              </ActionButton>
            )}
          </Row>
        </>
      }
    >
      <Looks editor={editor} s={s} />
      <Decorations editor={editor} s={s} geoms={geoms} forceWebGL={forceWebGL} />
    </Panel>
  );
}

const selectedItem = (editor: PlotEditor, s: EditorState): Placed | undefined =>
  s.selection === null ? undefined : editor.layout().placed.find(p => p.index === s.selection);

function IconButton({
  editor,
  action,
  icon,
  label,
  off,
  variant,
}: {
  editor: PlotEditor;
  action: Action;
  icon: IconName;
  label: string;
  off: boolean;
  variant?: ButtonProps['variant'];
}) {
  return (
    <ActionButton
      editor={editor}
      action={action}
      iconOnly
      aria-label={label}
      title={label}
      disabled={off}
      variant={variant}
    >
      <Icon name={icon} />
    </ActionButton>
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
  const selected = selectedItem(editor, s);
  const shown = decorationById.get(hovered ?? placing?.kind ?? selected?.deco.id ?? '') ?? null;
  const full = count >= MAX_ITEMS;
  const sheet = useSheet();

  return (
    <Section title="Decorations" aside={`${count} / ${MAX_ITEMS}`} disabled={s.phase !== 'editing'}>
      {/* a sheet has no room for it, but it takes the pictures of the tiles */}
      {sheet && thumbs ? null : (
        <div className={sheet ? 'preview-unseen' : undefined}>
          <ItemPreview
            geoms={geoms}
            shown={shown}
            spinning={hovered !== null || placing !== null}
            forceWebGL={forceWebGL}
            onThumbnails={thumbs ? undefined : baked}
          />
        </div>
      )}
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
        <IconButton
          editor={editor}
          action={A.turnLeft}
          icon="turnLeft"
          label="Turn left (Shift+R)"
          off={!(placing || selected)}
        />
        <IconButton
          editor={editor}
          action={A.turnRight}
          icon="turnRight"
          label="Turn right (R)"
          off={!(placing || selected)}
        />
        <IconButton
          editor={editor}
          action={A.remove}
          icon="trash"
          label="Remove (F)"
          off={!selected}
          variant="danger"
        />
      </Row>
    </Section>
  );
}

/**
 * What the selected screen shows, in the foot of the panel, where it is in view as soon as a screen is placed. Its
 * owner sees here that placing it shows these things to everybody who comes by.
 */
function SourceChoice({ editor, item, source }: { editor: PlotEditor; item: number; source: string | null }) {
  const app = SCREEN_APPS.find(a => a.id === source);
  return (
    <fieldset className="ui-section">
      <legend>This screen shows</legend>
      <Row>
        {SCREEN_APPS.map(a => (
          <SourceButton key={a.id} editor={editor} item={item} app={a} pressed={a === app} />
        ))}
      </Row>
      <Hint>
        {app ? `Visitors can ${isFeed(app) ? 'browse' : 'watch'} ${showing(app)}.` : 'Choose what visitors see.'}
      </Hint>
    </fieldset>
  );
}

const showing = (app: ScreenApp): string =>
  isFeed(app) ? `your ${app.name} ${app.feed.title.toLowerCase()}` : `your live streams on ${app.name}`;

function SourceButton({
  editor,
  item,
  app,
  pressed,
}: {
  editor: PlotEditor;
  item: number;
  app: ScreenApp;
  pressed: boolean;
}) {
  const click = useCallback(() => run(editor, { type: 'source', item, source: app.id }), [editor, item, app]);
  return (
    <Button size="small" pressed={pressed} onClick={click}>
      {app.name}
    </Button>
  );
}

function ToolHint({ placing, full }: { placing: boolean; full: boolean }): ReactNode {
  const touch = useTouch();
  if (full) {
    return <Hint>The plot is full. Remove an item to add another.</Hint>;
  }
  if (placing) {
    return (
      <Hint>
        {touch ? (
          'Tap a free cell to place it.'
        ) : (
          <>
            <Kbd>E</Kbd> or a click places, <Kbd>R</Kbd> turns, <Kbd>B</Kbd> stops.
          </>
        )}
      </Hint>
    );
  }
  return <Hint>Pick a decoration. Select an item in the garden, or drag it to move it.</Hint>;
}
