import type { Outfit } from '@/components/avatar/appearance';
import styles from './Studio.module.css';

export const defaultSettings = {
  flatCamera: true,
  mirror: true,
  trackBody: true,
  phone: true,
  zoom: 0.68
};

type Settings = typeof defaultSettings;

interface StudioSettingsProps {
  settings: Settings;
  outfit: Outfit;
  onSettings: (settings: Settings) => void;
  onOutfit: (outfit: Outfit) => void;
  /** the phone finder's status, shown next to its switch */
  phoneStatus?: string;
}

const switches = [
  { id: 'o2d', key: 'flatCamera', label: 'Flat 2D camera' },
  { id: 'omir', key: 'mirror', label: 'Mirror me' },
  { id: 'obody', key: 'trackBody', label: 'Arms, legs and fingers' },
  { id: 'ophone', key: 'phone', label: 'Phone in hand', title: 'Show an anime phone when you hold a phone in view.' }
] as const;

const phoneText = (s: string) =>
  s === 'loading' ? 'loading…' : s === 'ready' ? 'ready, no phone seen' : s.startsWith('seen') ? `phone ${s.slice(5)}` : s.startsWith('failed') ? 'could not load' : '';

export default function StudioSettings({ settings, outfit, onSettings, onOutfit, phoneStatus = 'off' }: StudioSettingsProps) {
  return (
    <div className={styles.settings} role="group" aria-label="Avatar settings">
      {switches.map(item => (
        <label key={item.key} title={'title' in item ? item.title : undefined}>
          <input type="checkbox" id={item.id} checked={settings[item.key]}
            onChange={event => onSettings({ ...settings, [item.key]: event.target.checked })} />
          {item.label}
          {item.key === 'phone' && settings.phone && phoneText(phoneStatus) && (
            <small id="phone-status" className={styles.status} title={phoneStatus}>({phoneText(phoneStatus)})</small>
          )}
        </label>
      ))}
      <label>
        Zoom
        <input type="range" id="ozoom" min="0.35" max="1.4" step="0.01" value={settings.zoom}
          onChange={event => onSettings({ ...settings, zoom: event.target.valueAsNumber })} />
      </label>
      <label>
        Top colour
        <input type="color" id="ctop" value={outfit.top ?? '#ffffff'}
          onChange={event => onOutfit({ ...outfit, top: event.target.value })} />
      </label>
      <label>
        Bottom colour
        <input type="color" id="cbot" value={outfit.bottom ?? '#ffffff'}
          onChange={event => onOutfit({ ...outfit, bottom: event.target.value })} />
      </label>
      <button id="creset" onClick={() => onOutfit({ top: null, bottom: null })}>Original outfit</button>
    </div>
  );
}
