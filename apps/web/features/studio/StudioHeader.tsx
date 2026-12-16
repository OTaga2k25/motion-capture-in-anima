import type { Character, Mode, Scene } from '@anime/avatar-engine';
import type { Background } from '@/components/avatar/appearance';
import styles from './Studio.module.css';

interface StudioHeaderProps {
  character: Character;
  background: Background;
  mode: Mode;
  scene: Scene;
  onCharacter: (character: Character) => void;
  onBackground: (background: Background) => void;
  onMode: (mode: Mode) => void;
}

export default function StudioHeader({
  character, background, mode, scene, onCharacter, onBackground, onMode
}: StudioHeaderProps) {
  return (
    <header className={styles.header}>
      <h1>Anime mirror 3D</h1>
      <a href="/community" className={styles.community}>Anime circle →</a>
      <div className={styles.chips} role="group" aria-label="Character">
        <button id="ch-g" aria-pressed={character === 'girl'} onClick={() => onCharacter('girl')}>Girl</button>
        <button id="ch-b" aria-pressed={character === 'boy'} onClick={() => onCharacter('boy')}>Boy</button>
      </div>
      <div className={styles.chips} role="group" aria-label="Background">
        <button id="bg-g" aria-pressed={background === 'pink'} onClick={() => onBackground('pink')}>Pink room</button>
        <button id="bg-b" aria-pressed={background === 'blue'} onClick={() => onBackground('blue')}>Blue room</button>
        <button id="bg-gs" aria-pressed={background === 'green'} onClick={() => onBackground('green')}>Green screen</button>
      </div>
      <div className={styles.chips} role="group" aria-label="Scene">
        <button id="sc-auto" aria-pressed={mode === 'auto'} onClick={() => onMode('auto')}
          title="Switch framing when a seated or standing pose is clear"
          aria-label={mode === 'auto' ? `Auto, now ${scene === 'full' ? 'full body' : 'upper body'}` : 'Auto'}>
          Auto
        </button>
        <button id="sc-desk" aria-pressed={mode === 'upper'} onClick={() => onMode('upper')}>Upper body</button>
        <button id="sc-full" aria-pressed={mode === 'full'} onClick={() => onMode('full')}>Full body</button>
      </div>
    </header>
  );
}
