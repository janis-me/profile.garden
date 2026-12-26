// The photo mode on the screen: the frame, the shutter and a few options. The camera itself is in PhotoCamera.tsx.
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from '../app/load.ts';
import { notify, useUi } from '../app/ui.ts';
import { topWindow } from '../app/windowStack.ts';
import { errorText } from '../errorText.ts';
import { KEYS } from '../player/keys.ts';
import type { PlayerState } from '../player/state.ts';
import { sound } from '../sound/engine.ts';
import { Button } from '../ui/Button.tsx';
import { Choice, type ChoiceOption } from '../ui/Choice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Kbd, Panel, Row } from '../ui/Panel.tsx';
import { Slider } from '../ui/Slider.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { isTouch } from '../ui/touch.ts';
import { type Aspect, frameOn, TILT, ZOOM } from './frame.ts';
import { MARK, MARK_SIZE } from './mark.ts';
import { usePhoto } from './store.ts';
import { takePicture } from './take.ts';

const ASPECTS: readonly ChoiceOption<Aspect>[] = [
  { value: 'wide', label: 'Wide' },
  { value: 'square', label: 'Square' },
  { value: 'portrait', label: 'Portrait' },
];

const close = () => useUi.getState().back();
const showLast = () => useUi.getState().openWindow('share');
const times = (v: number) => `${v.toFixed(1)} x`;
const degrees = (v: number) => `${v}\u00b0`;
const setAspect = (aspect: Aspect) => usePhoto.getState().set({ aspect });
const setZoom = (zoom: number) => usePhoto.getState().set({ zoom });
const setTilt = (tilt: number) => usePhoto.getState().set({ tilt });
const toggleFacing = () => usePhoto.getState().set({ facing: !usePhoto.getState().facing });
const setFigure = (figure: boolean) => usePhoto.getState().set({ figure });
const setMark = (mark: boolean) => usePhoto.getState().set({ mark });

const greet = (player: PlayerState) => {
  player.pose.greetings++;
};
const nextFrame = () => new Promise(done => requestAnimationFrame(done));

export function PhotoOverlay({ game }: { game: Game }) {
  const open = useUi(s => topWindow(s.windows) === 'photo' && s.cameraTaken);
  return open ? <Finder game={game} /> : null;
}

/** Takes the picture behind the flash, which hides the moment it takes, and then shows it. */
function useShutter(game: Game): { taking: boolean; shoot: () => void } {
  const [taking, setTaking] = useState(false);
  const busy = useRef<boolean>(false);
  const shoot = useCallback(() => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setTaking(true);
    sound.play('shutter');
    // the flash is on the screen after the second frame
    nextFrame()
      .then(nextFrame)
      .then(() => takePicture(game))
      .then(showLast, (e: unknown) => notify(`Could not take the picture: ${errorText(e)}`))
      .finally(() => {
        busy.current = false;
        setTaking(false);
      });
  }, [game]);
  return { taking, shoot };
}

function Finder({ game }: { game: Game }) {
  const { player } = game;
  const [options, setOptions] = useState(!isTouch());
  const { taking, shoot } = useShutter(game);
  const picture = usePhoto(s => s.picture);
  const hello = useCallback(() => greet(player), [player]);
  const toggleOptions = useCallback(() => setOptions(o => !o), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.code === KEYS.primary) {
        shoot();
      } else if (player.flying || !usePhoto.getState().figure) {
        return;
      } else if (e.code === KEYS.secondary) {
        toggleFacing();
      } else if (e.code === KEYS.greet) {
        hello();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shoot, hello, player]);

  return (
    <div className="photo">
      <Frame />
      {options ? (
        <Panel title="Camera" icon="camera" className="photo__options" onClose={toggleOptions}>
          <Lens />
          {player.flying ? null : <Me hello={hello} />}
        </Panel>
      ) : null}
      <div className="photo__bar">
        <Button aria-label="Back to the garden" onClick={close}>
          <Icon name="back" />
          <Kbd>B</Kbd>
        </Button>
        <Button
          variant="primary"
          className="photo__shutter"
          aria-label="Take the picture"
          disabled={taking}
          onClick={shoot}
        >
          <Icon name="camera" scale={3} />
          <Kbd>E</Kbd>
        </Button>
        <Button iconOnly aria-label="Options" pressed={options} onClick={toggleOptions}>
          <Icon name="gear" />
        </Button>
        {picture ? (
          <button type="button" className="photo__last" aria-label="Show the last picture" onClick={showLast}>
            <img src={picture.url} alt="" />
          </button>
        ) : null}
      </div>
      {taking ? <div className="photo__flash" /> : null}
    </div>
  );
}

function Lens() {
  const aspect = usePhoto(s => s.aspect);
  const zoom = usePhoto(s => s.zoom);
  const tilt = usePhoto(s => s.tilt);
  const mark = usePhoto(s => s.mark);
  return (
    <>
      <Choice label="Frame" options={ASPECTS} value={aspect} onChange={setAspect} />
      <Slider label="Zoom" {...ZOOM} value={zoom} format={times} onChange={setZoom} />
      <Slider label="Tilt" {...TILT} value={tilt} format={degrees} onChange={setTilt} />
      <Toggle label="Show the game's name" checked={mark} onChange={setMark} />
    </>
  );
}

function Me({ hello }: { hello: () => void }) {
  const figure = usePhoto(s => s.figure);
  const facing = usePhoto(s => s.facing);
  return (
    <>
      <Toggle label="Show my character" checked={figure} onChange={setFigure} />
      <Row>
        <Button size="small" pressed={facing} disabled={!figure} onClick={toggleFacing}>
          Look at the camera
          <Kbd>F</Kbd>
        </Button>
        <Button size="small" disabled={!figure} onClick={hello}>
          <Icon name="wave" />
          Say hello
          <Kbd>G</Kbd>
        </Button>
      </Row>
    </>
  );
}

/** What will be in the picture; the rest of the screen is darker. */
function Frame() {
  const aspect = usePhoto(s => s.aspect);
  const mark = usePhoto(s => s.mark);
  const [screen, setScreen] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const onResize = () => setScreen({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const { width, height } = frameOn(screen, aspect);
  const style = { width, height, '--mark': `${Math.min(width, height) * MARK_SIZE}px` } as CSSProperties;
  return (
    <div className="photo__frame" style={style}>
      {mark ? <span className="photo__mark">{MARK}</span> : null}
    </div>
  );
}
