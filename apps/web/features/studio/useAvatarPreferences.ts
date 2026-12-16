import { useEffect, useState } from 'react';
import type { Character } from '@anime/avatar-engine';
import { backgroundCodes, type Background, type Outfit } from '@/components/avatar/appearance';

const characterCodes: Record<Character, string> = { girl: 'g', boy: 'b' };
const backgrounds = Object.keys(backgroundCodes) as Background[];

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The current session still works when browser storage is disabled.
  }
}

function outfitKey(character: Character) {
  return 'am3-outfit-' + characterCodes[character];
}

function readOutfit(character: Character): Outfit {
  const color = (value: unknown) =>
    typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
  try {
    const saved = JSON.parse(read(outfitKey(character)) ?? '{}');
    return { top: color(saved?.top), bottom: color(saved?.bottom) };
  } catch {
    return { top: null, bottom: null };
  }
}

export function useAvatarPreferences() {
  const [loaded, setLoaded] = useState(false);
  const [character, setCharacter] = useState<Character>('girl');
  const [background, setBackground] = useState<Background>('pink');
  const [outfit, setOutfit] = useState<Outfit>({ top: null, bottom: null });

  // Read the existing browser keys after hydration, before starting the engine.
  useEffect(() => {
    const saved = read('am3-ch') === 'b' ? 'boy' : 'girl';
    const room = read('am3-bg') || characterCodes[saved];
    setCharacter(saved);
    setBackground(backgrounds.find(bg => backgroundCodes[bg] === room) ?? 'pink');
    setOutfit(readOutfit(saved));
    setLoaded(true);
  }, []);

  function pickBackground(room: Background) {
    setBackground(room);
    write('am3-bg', backgroundCodes[room]);
  }

  function pickCharacter(next: Character) {
    setCharacter(next);
    write('am3-ch', characterCodes[next]);
    setOutfit(readOutfit(next));
    if (background !== 'green') pickBackground(next === 'boy' ? 'blue' : 'pink');
  }

  function saveOutfit(next: Outfit) {
    setOutfit(next);
    const { top, bottom } = next;
    write(outfitKey(character), JSON.stringify({ top: top ?? undefined, bottom: bottom ?? undefined }));
  }

  return { loaded, character, background, outfit, pickCharacter, pickBackground, saveOutfit };
}
