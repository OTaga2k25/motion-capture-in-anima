'use client';

import { useEffect, useRef, useState } from 'react';
import type { Character } from '@anime/avatar-engine';
import AnimeAvatar, { type AnimeAvatarHandle } from '@/components/avatar/AnimeAvatar';
import type { Profile } from '@/lib/community';
import styles from './Community.module.css';

interface SelfieCaptureProps {
  profile: Profile;
  avatars?: Partial<Record<Character, string>>;
  debug?: boolean;
  onUse: (image: Blob) => void;
  onClose: () => void;
}

/**
 * Takes an anime selfie: the avatar copies you through the camera, and the picture
 * holds only the avatar drawing. The camera stops when this closes.
 */
export default function SelfieCapture({ profile, avatars, debug, onUse, onClose }: SelfieCaptureProps) {
  const avatar = useRef<AnimeAvatarHandle>(null);
  const [ready, setReady] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [status, setStatus] = useState('Start the camera, strike a pose, then take the picture. Or take one without the camera.');
  const girl = profile.character === 'girl';

  useEffect(() => () => { avatar.current?.stopTracking(); }, []);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function take() {
    const blob = await avatar.current?.engine?.snapshot(480, girl ? ['#ffe3ec', '#ffc2d6'] : ['#e2ebff', '#b9cdff']);
    if (!blob) { setStatus('Could not take the picture. Try again.'); return; }
    setShot({ blob, url: URL.createObjectURL(blob) });
  }

  return (
    <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="selfie-title">
      <div className={styles.modalBody}>
        <div className={styles.row}>
          <h2 id="selfie-title">Anime selfie</h2>
          <button id="selfie-close" className={styles.link} onClick={onClose} aria-label="Close">Close</button>
        </div>
        {shot ? (
          <>
            <img id="selfie-shot" src={shot.url} alt="Your anime selfie" className={styles.shot} />
            <div className={styles.row}>
              <button id="selfie-use" className={styles.primary} onClick={() => { onUse(shot.blob); onClose(); }}>Use this picture</button>
              <button id="selfie-retake" onClick={() => setShot(null)}>Retake</button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.selfieStage}>
              <AnimeAvatar ref={avatar} character={profile.character} mode="upper" background={girl ? 'pink' : 'blue'}
                outfit={{ top: profile.top, bottom: profile.bottom }} avatars={avatars} debug={debug}
                onStatus={setStatus} onTracking={s => setTracking(!!s)}
                onReady={() => setReady(true)} />
            </div>
            <p className={styles.muted} aria-live="polite">{status}</p>
            <div className={styles.row}>
              <button id="selfie-cam" disabled={!ready} onClick={() => tracking ? avatar.current?.stopTracking() : void avatar.current?.startCamera()}>
                {tracking ? 'Stop camera' : 'Start camera'}
              </button>
              <button id="selfie-take" className={styles.primary} disabled={!ready} onClick={take}>Take picture</button>
            </div>
            <p className={styles.muted}>Only the anime drawing is saved. Your camera picture never leaves this device.</p>
          </>
        )}
      </div>
    </div>
  );
}
