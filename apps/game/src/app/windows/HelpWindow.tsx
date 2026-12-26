// How to play: the keys, or the touch controls.
import { Kbd, Panel, Section } from '../../ui/Panel.tsx';
import { useTouch } from '../../ui/touch.ts';
import { useUi } from '../ui.ts';

const CONTROLS: readonly { title: string; keys: readonly (readonly [keys: readonly string[], what: string])[] }[] = [
  {
    title: 'Walking',
    keys: [
      [['W', 'A', 'S', 'D'], 'Walk'],
      [['Space'], 'Jump'],
      [['Shift'], 'Run'],
      [['R'], 'Get on the skateboard, or off it'],
      [['G'], 'Say hello'],
      [['V'], 'First or third person'],
      [['Mouse'], 'Look around'],
    ],
  },
  {
    title: 'At a plot',
    keys: [
      [['E'], "The owner's profiles; at your own plot, edit it"],
      [['F'], 'Your profiles at your own plot; a message when the owner is not around'],
      [['L'], 'Like the plot, or take the like back'],
      [['1', '9'], 'Open a profile from the list'],
    ],
  },
  {
    title: 'At a gardener',
    keys: [
      [['E'], 'Message them'],
      [['F'], 'Their profiles'],
    ],
  },
  {
    title: 'On the map, with a garden chosen',
    keys: [
      [['E'], 'Travel there'],
      [['F'], "The owner's profiles"],
    ],
  },
  {
    title: 'On the map',
    keys: [
      [['Right click'], 'What you can do at that spot'],
      [['Enter'], 'The same at what is chosen, or in the middle'],
      [['L'], 'Like the chosen garden'],
    ],
  },
  {
    title: 'Anywhere',
    keys: [
      [['M'], 'Map'],
      [['/'], 'Search a gardener or a place'],
      [['B'], 'Back'],
      [['Esc'], 'Back, or the menu'],
      [['C'], 'Choose your character'],
      [['F3'], 'Frame statistics'],
    ],
  },
  {
    title: 'Free camera',
    keys: [
      [['Space', 'Q'], 'Up and down'],
      [['Shift'], 'Faster'],
    ],
  },
  {
    title: 'Editing your plot',
    keys: [
      [['E'], 'Place the decoration, or select the one under the pointer'],
      [['F'], 'Remove the selected one'],
      [['R'], 'Turn it (Shift: the other way)'],
      [['Ctrl', 'Z'], 'Undo'],
    ],
  },
];

const TOUCH: readonly string[] = [
  'Push the stick to walk, all the way to run.',
  'Drag anywhere else to look around, pinch to zoom.',
  'The buttons above Jump are the skateboard and a hello.',
  'At a plot or a gardener, what you can do there appears on the sign.',
  'The buttons at the top open the menu and the map.',
  'On the map, hold a finger on a spot to travel there or put a marker on it.',
];

const back = () => useUi.getState().back();

export function HelpWindow() {
  const touch = useTouch();
  return (
    <Panel title="Help" icon="book" onClose={back}>
      {touch ? (
        <Section title="Playing">
          <ul className="plain-list">
            {TOUCH.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {(touch ? [] : CONTROLS).map(group => (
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
