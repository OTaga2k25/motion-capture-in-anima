'use client';

import { useEffect, useRef, useState } from 'react';
import type { AvatarEngine, Character, Mode, Scene, TrackingSource } from '@anime/avatar-engine';
import AnimeAvatar, { type AnimeAvatarHandle, type Background } from './AnimeAvatar';

type Outfit = { top: string | null; bottom: string | null };
const CH_CODE: Record<Character, string> = { girl: 'g', boy: 'b' };
const BG_FROM: Record<string, Background> = { g: 'pink', b: 'blue', gs: 'green' };
const BG_CODE: Record<Background, string> = { pink: 'g', blue: 'b', green: 'gs' };

// one viewer's settings, kept in this browser (same keys as the original page)
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const readOutfit = (c: Character): Outfit => {
  try { const o = JSON.parse(read('am3-outfit-' + CH_CODE[c]) || '{}'); return { top: o.top ?? null, bottom: o.bottom ?? null }; }
  catch { return { top: null, bottom: null }; }
};

export interface AvatarStudioProps {
  avatars?: Partial<Record<Character, string>>;
  debug?: boolean;
  onEngine?: (engine: AvatarEngine) => void;
}

/** The full anime mirror screen: avatar stage plus all controls. */
export default function AvatarStudio({ avatars, debug, onEngine }: AvatarStudioProps) {
  const avatar = useRef<AnimeAvatarHandle>(null);
  const [loaded, setLoaded] = useState(false);
  const [character, setCharacter] = useState<Character>('girl');
  const [background, setBackground] = useState<Background>('pink');
  const [mode, setMode] = useState<Mode>('auto');
  const [scene, setScene] = useState<Scene>('upper');
  const [mirror, setMirror] = useState(true);
  const [trackBody, setTrackBody] = useState(true);
  const [flatCamera, setFlatCamera] = useState(true);
  const [zoom, setZoom] = useState(0.68);
  const [phone, setPhone] = useState(true);
  const [outfit, setOutfit] = useState<Outfit>({ top: null, bottom: null });
  const [showCamera, setShowCamera] = useState(false);
  const [ready, setReady] = useState(false);
  const [starting, setStarting] = useState<TrackingSource>(null);
  const [tracking, setTracking] = useState<TrackingSource>(null);
  const source = starting ?? tracking;
  const [status, setStatus] = useState('Move your finger or mouse over the scene and the avatar looks at it. Tap Wave test to see the arm move. Press Start camera for full face and body tracking.');
  const [meta, setMeta] = useState('');

  // saved settings are read after the first render, in the browser
  useEffect(() => {
    const c: Character = read('am3-ch') === 'b' ? 'boy' : 'girl';
    setCharacter(c);
    setBackground(BG_FROM[read('am3-bg') || CH_CODE[c]] || 'pink');
    setOutfit(readOutfit(c));
    setLoaded(true);
  }, []);
  useEffect(() => { document.body.classList.toggle('b', background === 'blue'); }, [background]);

  const pickCharacter = (c: Character) => {
    setCharacter(c); write('am3-ch', CH_CODE[c]);
    setOutfit(readOutfit(c));
    if (background !== 'green') pickBackground(c === 'boy' ? 'blue' : 'pink');
  };
  const pickBackground = (b: Background) => { setBackground(b); write('am3-bg', BG_CODE[b]); };
  const paint = (part: keyof Outfit, color: string | null) => {
    const next = { ...outfit, [part]: color };
    setOutfit(next);
    const saved: Record<string, string> = {};
    if (next.top) saved.top = next.top;
    if (next.bottom) saved.bottom = next.bottom;
    write('am3-outfit-' + CH_CODE[character], JSON.stringify(saved));
  };

  return (
    <>
      <header>
        <h1>Anime mirror 3D</h1>
        <div className="chips" role="group" aria-label="Character">
          <button id="ch-g" className={character === 'girl' ? 'on' : ''} onClick={() => pickCharacter('girl')}>Girl</button>
          <button id="ch-b" className={character === 'boy' ? 'on' : ''} onClick={() => pickCharacter('boy')}>Boy</button>
        </div>
        <div className="chips" role="group" aria-label="Background">
          <button id="bg-g" className={background === 'pink' ? 'on' : ''} onClick={() => pickBackground('pink')}>Pink room</button>
          <button id="bg-b" className={background === 'blue' ? 'on' : ''} onClick={() => pickBackground('blue')}>Blue room</button>
          <button id="bg-gs" className={background === 'green' ? 'on' : ''} onClick={() => pickBackground('green')}>Green screen</button>
        </div>
        <div className="chips" role="group" aria-label="Scene">
          <button id="sc-auto" className={mode === 'auto' ? 'on' : ''} onClick={() => setMode('auto')}
            title="Switch framing when a seated or standing pose is clear"
            aria-label={mode === 'auto' ? `Auto, now ${scene === 'full' ? 'full body' : 'upper body'}` : 'Auto'}>Auto</button>
          <button id="sc-desk" className={mode === 'upper' ? 'on' : ''} onClick={() => setMode('upper')}>Upper body</button>
          <button id="sc-full" className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')}>Full body</button>
        </div>
      </header>

      {loaded && (
        <AnimeAvatar ref={avatar} character={character} mode={mode} background={background} mirror={mirror}
          trackBody={trackBody} flatCamera={flatCamera} zoom={zoom} phone={phone} outfit={outfit} showCamera={showCamera}
          avatars={avatars} debug={debug} onStatus={setStatus} onMeta={setMeta} onScene={setScene}
          onStarting={s => { setStarting(s); setShowCamera(false); }}
          onTracking={s => { setStarting(null); setTracking(s); setShowCamera(s === 'video'); }}
          onReady={e => { setReady(true); onEngine?.(e); }} />
      )}

      <p id="msg" aria-live="polite">{status}</p>
      <div className="bar">
        <button id="cam" className="main" disabled={!ready}
          onClick={() => source === 'cam' ? avatar.current?.stopTracking() : avatar.current?.startCamera()}>
          {starting === 'cam' ? 'Cancel camera' : source === 'cam' ? 'Stop camera' : 'Start camera'}
        </button>
        {source === 'video' && (
          <button id="stop-video" onClick={() => avatar.current?.stopTracking()}>
            {starting ? 'Cancel video' : 'Stop video'}
          </button>
        )}
        <label className="btn">Use a selfie video<input id="vf" type="file" accept="video/*"
          disabled={!ready} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) avatar.current?.useVideoFile(f); }} /></label>
        <label className="btn">Load my VRM avatar<input id="mf" type="file" accept=".vrm"
          onChange={e => { const f = e.target.files?.[0]; if (f) avatar.current?.loadAvatarFile(f); }} /></label>
        <button id="wv" onClick={() => avatar.current?.waveTest()}>Wave test</button>
        <button id="rc" onClick={() => avatar.current?.recenter()}>Recenter</button>
        <button id="pvb" disabled={!tracking || !!starting} aria-pressed={showCamera}
          className={showCamera ? 'on' : ''} onClick={() => setShowCamera(v => !v)}>{showCamera ? 'Hide preview' : 'Show preview'}</button>
      </div>
      <div className="set">
        <label><input type="checkbox" id="o2d" checked={flatCamera} onChange={e => setFlatCamera(e.target.checked)} /> Flat 2D camera</label>
        <label><input type="checkbox" id="omir" checked={mirror} onChange={e => setMirror(e.target.checked)} /> Mirror me</label>
        <label><input type="checkbox" id="obody" checked={trackBody} onChange={e => setTrackBody(e.target.checked)} /> Arms, legs and fingers</label>
        <label title="Only phones are looked for. She holds our anime phone; nothing from your camera is shown."><input type="checkbox" id="ophone" checked={phone} onChange={e => setPhone(e.target.checked)} /> Phone in hand</label>
        <label>Zoom <input type="range" id="ozoom" min="0.35" max="1.4" step="0.01" value={zoom} onChange={e => setZoom(+e.target.value)} /></label>
        <label>Top colour <input type="color" id="ctop" value={outfit.top ?? '#ffffff'} onChange={e => paint('top', e.target.value)} /></label>
        <label>Bottom colour <input type="color" id="cbot" value={outfit.bottom ?? '#ffffff'} onChange={e => paint('bottom', e.target.value)} /></label>
        <button id="creset" onClick={() => { setOutfit({ top: null, bottom: null }); write('am3-outfit-' + CH_CODE[character], '{}'); }}>Original outfit</button>
      </div>
      <p id="meta">{meta}</p>
    </>
  );
}
