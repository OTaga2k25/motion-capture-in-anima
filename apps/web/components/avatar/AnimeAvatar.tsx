'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ActivityState, AvatarEngine, Character, Mode, Scene, TrackingSource } from '@anime/avatar-engine';
import { ROOMS_SVG, DESK_SVG } from '@anime/avatar-engine';
import { backgroundCodes, type Background, type Outfit } from './appearance';
import styles from './AnimeAvatar.module.css';

export interface AnimeAvatarProps {
  character: Character;
  mode: Mode;
  background: Background;
  mirror?: boolean;
  trackBody?: boolean;
  flatCamera?: boolean;
  zoom?: number;
  outfit?: Outfit;
  showCamera?: boolean;
  /** Anime phone in her hand when you hold one (default on). */
  phone?: boolean;
  avatars?: Partial<Record<Character, string>>;
  debug?: boolean;
  onStatus?: (text: string) => void;
  onMeta?: (text: string) => void;
  onStarting?: (source: NonNullable<TrackingSource>) => void;
  onTracking?: (source: TrackingSource) => void;
  /** Called when the framing changes, including automatic sit/stand switches. */
  onScene?: (scene: Scene) => void;
  /** Privacy pause on or off ('hidden' when the tab or app was left). */
  onPaused?: (paused: boolean, reason?: 'button' | 'hidden') => void;
  /** What you are doing changed: dozing, smiling, exercise, bed, cleaning, phone. */
  onActivity?: (state: ActivityState) => void;
  /** Phone finder status, for showing next to the phone setting. */
  onPhoneStatus?: (status: string) => void;
  onReady?: (engine: AvatarEngine) => void;
}

export type AnimeAvatarHandle = Pick<AvatarEngine,
  'startCamera' | 'useVideoFile' | 'stopTracking' | 'loadAvatarFile' | 'waveTest' | 'recenter' | 'pause' | 'resume'> & { engine: AvatarEngine | null };

/** The anime avatar stage: room, avatar, desk and camera preview. Runs only in the browser. */
const AnimeAvatar = forwardRef<AnimeAvatarHandle, AnimeAvatarProps>(function AnimeAvatar(props, ref) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const engineRef = useRef<AvatarEngine | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [loadingText, setLoadingText] = useState('Loading 3D engine…');
  const [scene, setScene] = useState<Scene>(props.mode === 'full' ? 'full' : 'upper');
  const [paused, setPaused] = useState(false);
  const [labels, setLabels] = useState<string[]>([]);

  // create the engine once; it loads three.js and the avatar in the browser
  useEffect(() => {
    let cancelled = false;
    let engine: AvatarEngine | null = null;
    import('@anime/avatar-engine').then(({ createAvatarEngine }) => {
      if (cancelled || !stageRef.current || !canvasRef.current || !videoRef.current) return;
      const p = propsRef.current;
      engine = createAvatarEngine({
        container: stageRef.current,
        canvas: canvasRef.current,
        video: videoRef.current,
        character: p.character,
        mode: p.mode,
        avatars: p.avatars,
        debug: p.debug,
        on: {
          status: t => propsRef.current.onStatus?.(t),
          loading: t => setLoadingText(t),
          meta: t => propsRef.current.onMeta?.(t),
          starting: s => propsRef.current.onStarting?.(s),
          tracking: s => propsRef.current.onTracking?.(s),
          scene: s => { setScene(s); propsRef.current.onScene?.(s); },
          paused: (v, why) => { setPaused(v); propsRef.current.onPaused?.(v, why); },
          activity: st => { setLabels(st.labels); propsRef.current.onActivity?.(st); },
          phoneStatus: s => propsRef.current.onPhoneStatus?.(s)
        }
      });
      engine.setMirror(p.mirror ?? true);
      engine.setTrackBody(p.trackBody ?? true);
      engine.setFlatCamera(p.flatCamera ?? true);
      engine.setZoom(p.zoom ?? 0.68);
      engine.setPhone(p.phone ?? true);
      engine.setOutfit('top', p.outfit?.top ?? null);
      engine.setOutfit('bottom', p.outfit?.bottom ?? null);
      engineRef.current = engine;
      p.onReady?.(engine);
    }).catch(e => {
      if (!cancelled) setLoadingText('The 3D engine did not load. ' + (e?.message || e));
    });
    return () => { cancelled = true; engine?.dispose(); engineRef.current = null; };
  }, []);

  // pass setting changes to the engine
  useEffect(() => { engineRef.current?.setCharacter(props.character); }, [props.character]);
  useEffect(() => { engineRef.current?.setMode(props.mode); }, [props.mode]);
  useEffect(() => { engineRef.current?.setMirror(props.mirror ?? true); }, [props.mirror]);
  useEffect(() => { engineRef.current?.setTrackBody(props.trackBody ?? true); }, [props.trackBody]);
  useEffect(() => { engineRef.current?.setFlatCamera(props.flatCamera ?? true); }, [props.flatCamera]);
  useEffect(() => { engineRef.current?.setZoom(props.zoom ?? 0.68); }, [props.zoom]);
  useEffect(() => { engineRef.current?.setPhone(props.phone ?? true); }, [props.phone]);
  useEffect(() => { engineRef.current?.setOutfit('top', props.outfit?.top ?? null); }, [props.outfit?.top]);
  useEffect(() => { engineRef.current?.setOutfit('bottom', props.outfit?.bottom ?? null); }, [props.outfit?.bottom]);

  useImperativeHandle(ref, () => ({
    get engine() { return engineRef.current; },
    startCamera: () => engineRef.current?.startCamera() ?? Promise.resolve(),
    useVideoFile: (f: File) => engineRef.current?.useVideoFile(f) ?? Promise.resolve(),
    stopTracking: () => engineRef.current?.stopTracking(),
    loadAvatarFile: (f: File) => engineRef.current?.loadAvatarFile(f) ?? Promise.resolve(),
    waveTest: () => engineRef.current?.waveTest(),
    recenter: () => engineRef.current?.recenter(),
    pause: () => engineRef.current?.pause() ?? false,
    resume: () => engineRef.current?.resume() ?? Promise.resolve()
  }), []);

  return (
    <div id="stage" className={styles.stage} ref={stageRef} data-c={backgroundCodes[props.background]} data-m={scene === 'full' ? 'full' : 'desk'}>
      <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ROOMS_SVG }} />
      <div id="floor" className={styles.floor} />
      <canvas id="cv" ref={canvasRef} aria-label="3D anime avatar that copies your face and body" />
      <svg id="fg" className={styles.foreground} viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: DESK_SVG }} />
      <video id="pv" ref={videoRef} playsInline muted className={props.showCamera ? `${styles.preview} show` : styles.preview}
        style={{ transform: (props.mirror ?? true) ? 'scaleX(-1)' : 'none' }} />
      {paused && <div id="brb" className={styles.brb} role="status">Be right back</div>}
      {!paused && labels.length > 0 && (
        <ul id="activity" className={styles.activity} aria-live="polite" aria-label="What you are doing">
          {labels.map(l => <li key={l.replace(/ × \d+$/, '')}>{l}</li>)}
        </ul>
      )}
      <div id="load" className={styles.loading}>{loadingText}</div>
    </div>
  );
});

export default AnimeAvatar;
