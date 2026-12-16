'use client';

import { useRef, useState } from 'react';
import type { AvatarEngine, Character, Mode, Scene, TrackingSource } from '@anime/avatar-engine';
import AnimeAvatar, { type AnimeAvatarHandle } from '@/components/avatar/AnimeAvatar';
import CaptureControls from './CaptureControls';
import StudioHeader from './StudioHeader';
import StudioSettings, { defaultSettings } from './StudioSettings';
import { useAvatarPreferences } from './useAvatarPreferences';
import styles from './Studio.module.css';

export interface AvatarStudioProps {
  avatars?: Partial<Record<Character, string>>;
  debug?: boolean;
  onEngine?: (engine: AvatarEngine) => void;
}

export default function AvatarStudio({ avatars, debug, onEngine }: AvatarStudioProps) {
  const avatar = useRef<AnimeAvatarHandle>(null);
  const { loaded, character, background, outfit, pickCharacter, pickBackground, saveOutfit } = useAvatarPreferences();
  const [mode, setMode] = useState<Mode>('auto');
  const [scene, setScene] = useState<Scene>('upper');
  const [settings, setSettings] = useState(defaultSettings);
  const [showCamera, setShowCamera] = useState(false);
  const [ready, setReady] = useState(false);
  const [starting, setStarting] = useState<TrackingSource>(null);
  const [tracking, setTracking] = useState<TrackingSource>(null);
  const [status, setStatus] = useState(
    'Move your finger or mouse over the scene and the avatar looks at it. Tap Wave test to see the arm move. Press Start camera for full face and body tracking.'
  );
  const [meta, setMeta] = useState('');

  function handleTracking(source: TrackingSource) {
    setStarting(null);
    setTracking(source);
    setShowCamera(source === 'video');
  }

  return (
    <main className={styles.studio} data-background={background}>
      <StudioHeader character={character} background={background} mode={mode} scene={scene}
        onCharacter={pickCharacter} onBackground={pickBackground} onMode={setMode} />

      {loaded && (
        <AnimeAvatar ref={avatar} character={character} mode={mode} background={background}
          {...settings} outfit={outfit} showCamera={showCamera} avatars={avatars} debug={debug}
          onStatus={setStatus} onMeta={setMeta} onScene={setScene} onTracking={handleTracking}
          onStarting={source => { setStarting(source); setShowCamera(false); }}
          onReady={engine => { setReady(true); onEngine?.(engine); }} />
      )}

      <p id="msg" className={styles.status} aria-live="polite">{status}</p>
      <CaptureControls avatar={avatar} ready={ready} starting={starting} tracking={tracking}
        showCamera={showCamera} onTogglePreview={() => setShowCamera(value => !value)} />
      <StudioSettings settings={settings} outfit={outfit} onSettings={setSettings} onOutfit={saveOutfit} />
      <p id="meta" className={styles.meta}>{meta}</p>
    </main>
  );
}
