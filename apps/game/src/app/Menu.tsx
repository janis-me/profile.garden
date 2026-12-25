// The game menu (Esc, or the Menu button on touch screens): the first page goes to a handle's plot and holds the
// account (sign in, my plot, sign out); then graphics, controls and debug views. Settings apply at once and are saved.
// On small screens the menu is a sheet from the bottom.
import { type ReactNode, useCallback } from 'react';
import { AccountControls } from '../plot/EditPanel.tsx';
import type { PlotEditor } from '../plot/editor.ts';
import { type DebugFlag, type Quality, usePrefs, VIEW_DISTANCE } from '../settings.ts';
import { Button } from '../ui/Button.tsx';
import { Choice, type ChoiceOption } from '../ui/Choice.tsx';
import { Hint, Kbd, Section } from '../ui/Panel.tsx';
import { Slider } from '../ui/Slider.tsx';
import { type Tab, TabPanel, Tabs } from '../ui/Tabs.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import type { WorldData } from './load.ts';
import { closeMenuOr } from './menuKeys.ts';
import { Search } from './Search.tsx';
import { type MenuPage, useUi } from './ui.ts';

const PAGES: readonly Tab<MenuPage>[] = [
  { id: 'game', label: 'Game' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'controls', label: 'Controls' },
  { id: 'debug', label: 'Debug' },
];

const QUALITY: readonly ChoiceOption<Quality>[] = [
  { value: 'high', label: 'High', title: 'Shadows, ambient occlusion and grass' },
  { value: 'low', label: 'Low', title: 'For weak graphics cards' },
];

const CONTROLS: readonly { title: string; keys: readonly [string, string][] }[] = [
  {
    title: 'Walking',
    keys: [
      ['W A S D', 'Walk'],
      ['Space', 'Jump'],
      ['Shift', 'Run'],
      ['V', 'First or third person'],
      ['Mouse', 'Look around (drag on touch screens)'],
    ],
  },
  {
    title: 'At a plot',
    keys: [
      ['E', "Main action: the owner's profiles, or edit your own plot"],
      ['M', 'Second action: message the owner, or your own profiles'],
      ['1 to 9', 'Open a profile from the list'],
      ['B  Esc', 'Back'],
    ],
  },
  {
    title: 'Anywhere',
    keys: [
      ['/', 'Go to a handle'],
      ['Esc', 'Menu, or back'],
      ['F3', 'Frame statistics'],
    ],
  },
];

const metres = (m: number) => `${m} m`;
const close = () => closeMenuOr(useUi.getState(), false);

export function Menu({
  editor,
  world,
  onHome,
  onNotice,
}: {
  editor: PlotEditor;
  world: WorldData;
  onHome: () => void;
  onNotice: (text: string) => void;
}) {
  const open = useUi(s => s.menu);
  const page = useUi(s => s.page);
  const setPage = useUi(s => s.setPage);
  const home = useCallback(() => {
    close();
    onHome();
  }, [onHome]);

  if (!open) {
    return null;
  }
  return (
    <div className="menu-backdrop">
      <button type="button" className="menu-backdrop__close" aria-label="Close the menu" onClick={close} />
      <section className="ui-panel menu" aria-label="Menu">
        <header className="menu__head">
          <h2 className="ui-panel__title">profile.garden</h2>
          <Button variant="ghost" size="small" onClick={close} title="Esc">
            Close <Kbd>Esc</Kbd>
          </Button>
        </header>
        <Tabs label="Menu pages" tabs={PAGES} value={page} onChange={setPage} />
        <TabPanel id={page}>
          <Page page={page} editor={editor} world={world} onHome={home} onNotice={onNotice} />
        </TabPanel>
      </section>
    </div>
  );
}

interface GameProps {
  editor: PlotEditor;
  world: WorldData;
  onHome: () => void;
  onNotice: (text: string) => void;
}

function Page({ page, ...game }: GameProps & { page: MenuPage }): ReactNode {
  switch (page) {
    case 'game':
      return <GamePage {...game} />;
    case 'graphics':
      return <GraphicsPage />;
    case 'controls':
      return <ControlsPage />;
    case 'debug':
      return <DebugPage />;
    default:
      return null;
  }
}

function GamePage({ editor, world, onHome, onNotice }: GameProps) {
  return (
    <>
      <Button variant="primary" onClick={close}>
        Back to the garden
      </Button>
      <Section title="Go to a plot">
        <Search world={world} onNotice={onNotice} onDone={close} />
        <Hint>A handle like alice.bsky.social, or a DID. The address of the page follows, so it can be shared.</Hint>
      </Section>
      <Section title="Account">
        <AccountControls editor={editor} onHome={onHome} />
        <Hint>Sign in with your Bluesky account to edit your plot and to message other gardeners.</Hint>
      </Section>
    </>
  );
}

function GraphicsPage() {
  const viewDistance = usePrefs(s => s.viewDistance);
  const quality = usePrefs(s => s.quality);
  const setViewDistance = usePrefs(s => s.setViewDistance);
  const setQuality = usePrefs(s => s.setQuality);
  return (
    <Section title="Display">
      <Slider
        label="View distance"
        min={VIEW_DISTANCE.min}
        max={VIEW_DISTANCE.max}
        step={VIEW_DISTANCE.step}
        value={viewDistance}
        format={metres}
        onChange={setViewDistance}
      />
      <div className="ui-setting">
        <span>Quality</span>
        <Choice label="Quality" options={QUALITY} value={quality} onChange={setQuality} />
      </div>
      <Hint>Low turns off shadows, ambient occlusion and the grass. Changes apply at once.</Hint>
    </Section>
  );
}

function ControlsPage() {
  return (
    <>
      {CONTROLS.map(group => (
        <Section key={group.title} title={group.title}>
          <dl className="ui-keys">
            {group.keys.map(([keys, what]) => (
              <div key={keys} className="ui-keys__row">
                <dt>
                  <Kbd>{keys}</Kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ))}
    </>
  );
}

function DebugPage() {
  const camera = useUi(s => s.camera);
  const setCamera = useUi(s => s.setCamera);
  const fly = useCallback((on: boolean) => setCamera(on ? 'fly' : 'walk'), [setCamera]);
  return (
    <Section title="Views">
      <DebugToggle flag="stats" label="Frame statistics" hint="FPS, draw calls, chunks and position (F3)" />
      <DebugToggle flag="colliders" label="Hitboxes" hint="The physics shapes around the player" />
      <Toggle
        label="Free camera"
        hint="Fly instead of walking: WASD, E or Space up, Q or C down, Shift fast"
        checked={camera === 'fly'}
        onChange={fly}
      />
    </Section>
  );
}

function DebugToggle({ flag, label, hint }: { flag: DebugFlag; label: string; hint: string }) {
  const on = usePrefs(s => s.debug[flag]);
  const setDebug = usePrefs(s => s.setDebug);
  const change = useCallback((v: boolean) => setDebug(flag, v), [setDebug, flag]);
  return <Toggle label={label} hint={hint} checked={on} onChange={change} />;
}
