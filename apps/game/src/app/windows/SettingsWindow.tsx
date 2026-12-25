// Settings apply at once and are saved (settings.ts).
import { useCallback, useState } from 'react';
import { type DebugFlag, type Quality, usePrefs, VIEW_DISTANCE } from '../../settings.ts';
import { Choice, type ChoiceOption } from '../../ui/Choice.tsx';
import { Hint, Panel, Section } from '../../ui/Panel.tsx';
import { Slider } from '../../ui/Slider.tsx';
import { type Tab, TabPanel, Tabs } from '../../ui/Tabs.tsx';
import { Toggle } from '../../ui/Toggle.tsx';
import { useUi } from '../ui.ts';

type Page = 'graphics' | 'views';

const PAGES: readonly Tab<Page>[] = [
  { id: 'graphics', label: 'Graphics' },
  { id: 'views', label: 'Views' },
];

const QUALITY: readonly ChoiceOption<Quality>[] = [
  { value: 'high', label: 'High', title: 'Shadows, ambient occlusion and grass' },
  { value: 'low', label: 'Low', title: 'For weak graphics cards' },
];

const metres = (m: number) => `${m} m`;
const back = () => useUi.getState().back();

export function SettingsWindow() {
  const [page, setPage] = useState<Page>('graphics');
  return (
    <Panel title="Settings" icon="gear" onClose={back}>
      <Tabs label="Settings pages" tabs={PAGES} value={page} onChange={setPage} />
      <TabPanel id={page}>{page === 'graphics' ? <GraphicsPage /> : <ViewsPage />}</TabPanel>
    </Panel>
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
      <Hint>Low turns off shadows, ambient occlusion and the grass.</Hint>
      <Slider
        label="View distance"
        min={VIEW_DISTANCE.min}
        max={VIEW_DISTANCE.max}
        step={VIEW_DISTANCE.step}
        value={viewDistance}
        format={metres}
        onChange={setViewDistance}
      />
    </>
  );
}

function ViewsPage() {
  const camera = useUi(s => s.camera);
  const setCamera = useUi(s => s.setCamera);
  const fly = useCallback((on: boolean) => setCamera(on ? 'fly' : 'walk'), [setCamera]);
  return (
    <>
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
