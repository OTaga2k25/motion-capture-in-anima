import type { ChangeEvent, RefObject } from 'react';
import type { TrackingSource } from '@anime/avatar-engine';
import type { AnimeAvatarHandle } from '@/components/avatar/AnimeAvatar';
import styles from './Studio.module.css';

interface CaptureControlsProps {
  avatar: RefObject<AnimeAvatarHandle | null>;
  ready: boolean;
  starting: TrackingSource;
  tracking: TrackingSource;
  showCamera: boolean;
  onTogglePreview: () => void;
}

export default function CaptureControls({
  avatar, ready, starting, tracking, showCamera, onTogglePreview
}: CaptureControlsProps) {
  const source = starting ?? tracking;

  function chooseFile(action: 'useVideoFile' | 'loadAvatarFile') {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      input.value = '';
      if (file) void avatar.current?.[action](file);
    };
  }

  return (
    <div className={styles.bar} role="group" aria-label="Capture controls">
      <button id="cam" className={styles.primary} disabled={!ready}
        onClick={() => source === 'cam' ? avatar.current?.stopTracking() : avatar.current?.startCamera()}>
        {starting === 'cam' ? 'Cancel camera' : source === 'cam' ? 'Stop camera' : 'Start camera'}
      </button>
      {source === 'video' && (
        <button id="stop-video" onClick={() => avatar.current?.stopTracking()}>
          {starting ? 'Cancel video' : 'Stop video'}
        </button>
      )}
      <label className={styles.file}>
        Use a selfie video
        <input id="vf" type="file" accept="video/*" disabled={!ready} onChange={chooseFile('useVideoFile')} />
      </label>
      <label className={styles.file}>
        Load my VRM avatar
        <input id="mf" type="file" accept=".vrm" disabled={!ready} onChange={chooseFile('loadAvatarFile')} />
      </label>
      <button id="wv" disabled={!ready} onClick={() => avatar.current?.waveTest()}>Wave test</button>
      <button id="rc" disabled={!ready} onClick={() => avatar.current?.recenter()}>Recenter</button>
      <button id="pvb" disabled={!tracking || !!starting} aria-pressed={showCamera} onClick={onTogglePreview}>
        {showCamera ? 'Hide preview' : 'Show preview'}
      </button>
    </div>
  );
}
