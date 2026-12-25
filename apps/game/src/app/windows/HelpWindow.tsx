// The keys of the game and where its parts come from.
import { Kbd, Panel, Section } from '../../ui/Panel.tsx';
import { useUi } from '../ui.ts';

const CONTROLS: readonly { title: string; keys: readonly (readonly [keys: readonly string[], what: string])[] }[] = [
  {
    title: 'Walking',
    keys: [
      [['W', 'A', 'S', 'D'], 'Walk'],
      [['Space'], 'Jump'],
      [['Shift'], 'Run'],
      [['V'], 'First or third person'],
      [['Mouse'], 'Look around (drag on touch screens)'],
    ],
  },
  {
    title: 'At a plot',
    keys: [
      [['E'], "The owner's profiles; at your own plot, edit it"],
      [['M'], 'Message the owner; at your own plot, your profiles'],
      [['1', '9'], 'Open a profile from the list'],
      [['B'], 'Back'],
    ],
  },
  {
    title: 'Anywhere',
    keys: [
      [['Esc'], 'Back, or this menu'],
      [['F3'], 'Frame statistics'],
    ],
  },
  {
    title: 'Free camera',
    keys: [
      [['E', 'Q'], 'Up and down'],
      [['Shift'], 'Faster'],
    ],
  },
];

const back = () => useUi.getState().back();

export function HelpWindow() {
  return (
    <Panel title="Help" icon="book" onClose={back}>
      {CONTROLS.map(group => (
        <Section key={group.title} title={group.title}>
          <dl className="ui-keys">
            {group.keys.map(([keys, what]) => (
              <div key={what} className="ui-keys__row">
                <dt>
                  {keys.map(k => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ))}
    </Panel>
  );
}
