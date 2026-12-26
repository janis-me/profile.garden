// Movement on touch screens: ecctrl's stick at the left thumb and buttons at the right one, drawn like the rest of the
// UI. Pushing the stick all the way runs. Dragging anywhere else turns the view (the camera controls do that).
// moveInput.ts reads both.
import { Joystick, VirtualButton } from 'ecctrl/input';
import { type CSSProperties, useCallback } from 'react';
import { useUi } from '../app/ui.ts';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { TOUCH } from './moveInput.ts';
import type { PlayerState } from './state.ts';

// ecctrl styles its parts inline, so the look has to be given the same way
const PLACE: CSSProperties = { position: 'absolute', zIndex: 'auto' };
const STICK: CSSProperties = { ...PLACE, left: 0, bottom: 0, width: 148, height: 148, borderRadius: 0 };
const BASE: CSSProperties = {
  width: 108,
  height: 108,
  background: 'rgb(251 241 213 / 45%)',
  border: 0,
  boxShadow: 'var(--frame)',
  borderRadius: 0,
};
const KNOB: CSSProperties = {
  width: 52,
  height: 52,
  background: 'var(--color-marigold)',
  boxShadow: 'var(--outline), inset 0 calc(-2 * var(--px)) 0 var(--color-marigold-shade)',
  borderRadius: 0,
};
const BUTTON: CSSProperties = { ...PLACE, right: 14, width: 76, height: 64, background: 'none', borderRadius: 0 };
const JUMP: CSSProperties = { ...BUTTON, bottom: 14 };
const SINK: CSSProperties = { ...BUTTON, bottom: 14, right: 104 };
const CAP: CSSProperties = {
  width: '100%',
  height: '100%',
  font: 'var(--text-m) / 1 var(--font-body)',
  color: 'var(--color-ink)',
  background: 'var(--color-paper)',
  boxShadow: 'var(--outline), inset 0 calc(-2 * var(--px)) 0 var(--color-paper-line)',
  borderRadius: 0,
};

const toggleBoard = () => {
  const ui = useUi.getState();
  ui.setRiding(!ui.riding);
};

export function TouchControls({ player }: { player: PlayerState }) {
  const riding = useUi(s => s.riding);
  const greet = useCallback(() => {
    player.pose.greetings++;
  }, [player]);
  const flying = useUi(s => s.camera === 'fly');
  return (
    <div className="touch-controls">
      {flying ? null : (
        <div className="touch-actions">
          <Button iconOnly aria-label="Say hello" onClick={greet}>
            <Icon name="wave" />
          </Button>
          <Button iconOnly aria-label="Skateboard" aria-pressed={riding} onClick={toggleBoard}>
            <Icon name="board" />
          </Button>
        </div>
      )}
      <Joystick joystickMaxRadius={46} joystickWrapperStyle={STICK} joystickBaseStyle={BASE} joystickKnobStyle={KNOB} />
      {flying ? <VirtualButton id={TOUCH.sink} label="Down" buttonWrapperStyle={SINK} buttonCapStyle={CAP} /> : null}
      <VirtualButton id={TOUCH.jump} label={flying ? 'Up' : 'Jump'} buttonWrapperStyle={JUMP} buttonCapStyle={CAP} />
    </div>
  );
}
