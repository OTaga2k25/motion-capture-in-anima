export type Character = 'girl' | 'boy';
/** 'auto' follows you: sitting shows the upper body, standing with your legs in view shows the full body. */
export type Mode = 'auto' | 'upper' | 'full';
export type Scene = 'upper' | 'full';

/** What you are doing, worked out from the trackers. */
export interface ActivityState {
  phone?: boolean;
  /** eyes closed for 2 s at the desk */
  dozing?: boolean;
  smiling?: boolean;
  /** lying down (full body) */
  lying?: boolean;
  /** lying with eyes closed or face not seen */
  sleeping?: boolean;
  exercise?: { kind: 'squat' | 'jack'; reps: number } | null;
  cleaning?: 'sweep' | 'wipe' | null;
  /** ready-made labels like "😴 Dozing off", "🏋️ Squats × 3" */
  labels: string[];
  key: string;
}
export type TrackingSource = 'cam' | 'video' | null;

export interface AvatarEngineEvents {
  /** A message for the person, such as tips or errors. */
  status?: (text: string) => void;
  /** Progress while files load; an empty string means done. */
  loading?: (text: string) => void;
  /** A line describing the loaded avatar and its licence holder. */
  meta?: (text: string) => void;
  /** The user can cancel while camera permission or model loading is pending. */
  starting?: (source: NonNullable<TrackingSource>) => void;
  /** Tracking started ('cam' or 'video') or stopped (null). */
  tracking?: (source: TrackingSource) => void;
  /** An avatar finished loading. */
  avatar?: (info: { name: string; perfectSync: boolean }) => void;
  /** The framing changed (also when 'auto' switches it). */
  scene?: (scene: Scene) => void;
  /** Privacy pause started (true) or ended (false). 'hidden' means the tab or app was left. */
  paused?: (paused: boolean, reason?: 'button' | 'hidden') => void;
  /** What you are doing changed (dozing, smiling, exercise, bed, cleaning, phone). */
  activity?: (state: ActivityState) => void;
  /** Phone finder status: 'off', 'loading', 'ready', 'seen 63%' or 'failed: …'. */
  phoneStatus?: (status: string) => void;
}

export interface AvatarEngineOptions {
  /** Sets the picture size; also accepts dropped .vrm files. */
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Receives the camera or a chosen video file. It can stay hidden. */
  video: HTMLVideoElement;
  character?: Character;
  mode?: Mode;
  avatars?: Partial<Record<Character, string>>;
  mediapipeUrl?: string;
  modelsUrl?: string;
  on?: AvatarEngineEvents;
  /** Exposes `engine.debug` for automated tests. */
  debug?: boolean;
}

export interface AvatarEngine {
  startCamera(): Promise<void>;
  useVideoFile(file: File): Promise<void>;
  stopTracking(): void;
  loadAvatarFile(file: File): Promise<void>;
  setCharacter(character: Character): void;
  setMode(mode: Mode): void;
  /** Show an anime phone in her hand when you hold a phone. Only phones are detected; nothing from the camera picture is shown. */
  setPhone(on: boolean): void;
  readonly phoneStatus: string;
  /** What is shown right now. */
  readonly scene: Scene;
  setMirror(on: boolean): void;
  setTrackBody(on: boolean): void;
  setFlatCamera(on: boolean): void;
  /** Picture height in metres in Upper body mode (default 0.68). */
  setZoom(zoom: number): void;
  /** A CSS colour, or null for the avatar's original colour. */
  setOutfit(part: 'top' | 'bottom', color: string | null): void;
  /** Privacy pause: turns the camera off and shows her still with "Be right back". False if nothing was tracking. */
  pause(): boolean;
  /** Turns the camera back on after a pause. Never happens by itself. */
  resume(): Promise<void>;
  readonly paused: boolean;
  /** An anime selfie: only the avatar drawing on a soft background, never the camera picture. */
  snapshot(size?: number, colors?: [string, string]): Promise<Blob | null>;
  waveTest(): void;
  recenter(): void;
  dispose(): void;
  readonly tracking: TrackingSource;
  readonly debug?: Record<string, unknown>;
}

export declare function createAvatarEngine(options: AvatarEngineOptions): AvatarEngine;
export declare const DEFAULT_AVATARS: Record<Character, string>;
export declare const DEFAULT_MEDIAPIPE: string;
export declare const DEFAULT_MODELS: string;
/** The pink and blue rooms (SVG content for a viewBox of 0 0 400 500). */
export declare const ROOMS_SVG: string;
/** The desk drawn in front of the avatar in Upper body mode (same viewBox). */
export declare const DESK_SVG: string;
