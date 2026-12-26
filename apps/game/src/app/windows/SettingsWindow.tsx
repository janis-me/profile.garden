// Settings apply at once and are saved (settings.ts).
import { type ReactNode, useCallback, useState } from 'react';
import { type DebugFlag, type Quality, usePrefs, VIEW_DISTANCE } from '../../settings.ts';
import { Choice, type ChoiceOption } from '../../ui/Choice.tsx';
import { Hint, Panel, Section } from '../../ui/Panel.tsx';
import { Slider } from '../../ui/Slider.tsx';
import { type Tab, TabPanel, Tabs } from '../../ui/Tabs.tsx';
import { Toggle } from '../../ui/Toggle.tsx';
import { useUi } from '../ui.ts';

type Page = 'graphics' | 'sound' | 'views';

const PAGES: readonly Tab<Page>[] = [
  { id: 'graphics', label: 'Graphics' },
  { id: 'sound', label: 'Sound' },
  { id: 'views', label: 'Views' },
];

const QUALITY: readonly ChoiceOption<Quality>[] = [
  { value: 'high', label: 'High', title: 'Shadows, ambient occlusion and grass' },
  { value: 'low', label: 'Low', title: 'For weak graphics cards' },
];

const metres = (m: number) => `${m} m`;
const back = () => useUi.getState().back();

const PAGE: Readonly<Record<Page, ReactNode>> = {
  graphics: <GraphicsPage />,
  sound: <SoundPage />,
  views: <ViewsPage />,
};

export function SettingsWindow() {
  const [page, setPage] = useState<Page>('graphics');
  return (
    <Panel title="Settings" icon="gear" onClose={back}>
      <Tabs label="Settings pages" tabs={PAGES} value={page} onChange={setPage} />
      <TabPanel id={page}>{PAGE[page]}</TabPanel>
    </Panel>
  );
}

const percent = (v: number) => `${Math.round(v * 100)} %`;

function SoundPage() {
  const sound = usePrefs(s => s.sound);
  const setSound = usePrefs(s => s.setSound);
  const volume = usePrefs(s => s.volume);
  const setVolume = usePrefs(s => s.setVolume);
  return (
    <>
      <Toggle label="Sounds" hint="Turns all of them off at once (N)" checked={sound} onChange={setSound} />
      <Slider
        label="Volume"
        min={0}
        max={1}
        step={0.05}
        value={volume}
        format={percent}
        disabled={!sound}
        onChange={setVolume}
      />
    </>
  );
}

function GraphicsPage() {
  const viewDistance = usePrefs(s => s.viewDistance);
  const quality = usePrefs(s => s.quality);
  const setViewDistance = usePrefs(s => s.setViewDistance);
  const setQuality = usePrefs(s => s.setQuality);
  return (
    <>
      <div className="ui-setting">
        <span>Quality</span>
        <Choice label="Quality" options={QUALITY} value={quality} onChange={setQuality} />
      </div>
      <Hint>Low turns off shadows, ambient occlusion, the glow and the grass.</Hint>
      <Slider
        label="View distance"
        min={VIEW_DISTANCE.min}
        max={VIEW_DISTANCE.max}
        step={VIEW_DISTANCE.step}
        value={viewDistance}
        format={metres}
        onChange={setViewDistance}
      />
      <Hint>A long view needs a strong graphics card and takes longer to appear.</Hint>
    </>
  );
}

function ViewsPage() {
  const camera = useUi(s => s.camera);
  const setCamera = useUi(s => s.setCamera);
  const firstPerson = useUi(s => s.firstPerson);
  const setFirstPerson = useUi(s => s.setFirstPerson);
  const fly = useCallback((on: boolean) => setCamera(on ? 'fly' : 'walk'), [setCamera]);
  return (
    <>
      <Toggle
        label="First person"
        hint="Look out of your character's eyes (V)"
        checked={firstPerson}
        onChange={setFirstPerson}
      />
      <Toggle
        label="Free camera"
        hint="Fly over the world instead of walking"
        checked={camera === 'fly'}
        onChange={fly}
      />
      <Section title="For developers">
        <DebugToggle flag="stats" label="Frame statistics" hint="Frame rate, draw calls, chunks and position (F3)" />
        <DebugToggle flag="colliders" label="Hitboxes" hint="The physics shapes around the player" />
      </Section>
    </>
  );
}

function DebugToggle({ flag, label, hint }: { flag: DebugFlag; label: string; hint: string }) {
  const on = usePrefs(s => s.debug[flag]);
  const setDebug = usePrefs(s => s.setDebug);
  const change = useCallback((v: boolean) => setDebug(flag, v), [setDebug, flag]);
  return <Toggle label={label} hint={hint} checked={on} onChange={change} />;
}
