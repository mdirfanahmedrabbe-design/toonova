import type { ScenePlan, VillageLook } from './lib/world/types';

export type BodyId = 'slim' | 'average' | 'stocky' | 'tall' | 'petite';
export type HairId = 'short' | 'bob' | 'long' | 'bun' | 'curly' | 'spiky' | 'buzz' | 'ponytail';
export type EyeId = 'round' | 'almond' | 'wide' | 'sleepy' | 'sparkle';
export type BrowId = 'soft' | 'bold' | 'arched' | 'straight' | 'express';
export type RestMouthId = 'smile' | 'neutral' | 'pout' | 'grin';
export type OutfitId = 'hoodie' | 'tee' | 'jacket' | 'sweater' | 'panjabi' | 'saree' | 'lungi' | 'frock';

export type MouthShape = 'closed' | 'A' | 'E' | 'I' | 'O' | 'U' | 'M';
export type Expression = 'neutral' | 'happy' | 'sad' | 'angry' | 'surprised' | 'blink' | 'browsUp';
export type BgPresetId = 'golden' | 'studio' | 'night' | 'meadow' | 'pop' | 'village';

export interface Actor {
  id: string;
  name: string;
  builtin?: boolean;
  body: BodyId;
  skin: string;
  hair: HairId;
  hairColor: string;
  eyes: EyeId;
  eyeColor: string;
  brows: BrowId;
  mouth: RestMouthId;
  outfit: OutfitId;
  outfitColor: string;
  gender?: 'male' | 'female';
  age?: number;
  /** Voice preset id kept from the village world store. */
  voiceId?: string;
  /** Permanent village look kept from the world store. */
  villageLook?: VillageLook;
  createdAt: number;
}

export interface Pose {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  headTilt: number;
}

export interface BackgroundValue {
  preset: BgPresetId;
  color1: string;
  color2: string;
  /** Village location id when preset is 'village'. */
  locationId?: string;
}

export interface Keyframe<T> {
  id: string;
  time: number;
  value: T;
}

export interface Tracks {
  pose: Keyframe<Pose>[];
  jaw: Keyframe<number>[];
  mouth: Keyframe<MouthShape>[];
  expression: Keyframe<Expression>[];
  background: Keyframe<BackgroundValue>[];
}

export type TrackId = keyof Tracks;

export interface Layer {
  id: string;
  name: string;
  src: string;
  type: 'front' | 'back';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
}

export interface AudioClip {
  name: string;
  dataUrl: string;
  duration: number;
}

export interface Project {
  id: string;
  name: string;
  fps: number;
  duration: number;
  actor: Actor;
  tracks: Tracks;
  layers: Layer[];
  audio?: AudioClip;
  /** Latest saved agent scene plan for this project (stage 2). */
  plan?: ScenePlan;
  /** Recent agent plans saved with this project. */
  planHistory?: ScenePlan[];
  createdAt: number;
  updatedAt: number;
}

export interface Profile {
  name: string;
  plan: 'free' | 'pro';
}

export interface SelectedKey {
  track: TrackId;
  id: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'info' | 'success' | 'error';
}
