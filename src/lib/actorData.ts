import type {
  Actor,
  BackgroundValue,
  BodyId,
  BgPresetId,
  BrowId,
  EyeId,
  Expression,
  HairId,
  MouthShape,
  OutfitId,
  Pose,
  RestMouthId,
} from '../types';
import type { Resident } from './world/types';
import { VILLAGE_LOCATIONS } from './villageStyle';

export const BODY_OPTIONS: { id: BodyId; label: string }[] = [
  { id: 'slim', label: 'Slim' },
  { id: 'average', label: 'Average' },
  { id: 'stocky', label: 'Stocky' },
  { id: 'tall', label: 'Tall' },
  { id: 'petite', label: 'Petite' },
];

export const HAIR_OPTIONS: { id: HairId; label: string }[] = [
  { id: 'short', label: 'Short' },
  { id: 'bob', label: 'Bob' },
  { id: 'long', label: 'Long' },
  { id: 'bun', label: 'Top bun' },
  { id: 'curly', label: 'Curls' },
  { id: 'spiky', label: 'Spiky' },
  { id: 'buzz', label: 'Buzz' },
  { id: 'ponytail', label: 'Ponytail' },
];

export const EYE_OPTIONS: { id: EyeId; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'almond', label: 'Almond' },
  { id: 'wide', label: 'Wide' },
  { id: 'sleepy', label: 'Sleepy' },
  { id: 'sparkle', label: 'Sparkle' },
];

export const BROW_OPTIONS: { id: BrowId; label: string }[] = [
  { id: 'soft', label: 'Soft' },
  { id: 'bold', label: 'Bold' },
  { id: 'arched', label: 'Arched' },
  { id: 'straight', label: 'Straight' },
  { id: 'express', label: 'Lively' },
];

export const REST_MOUTH_OPTIONS: { id: RestMouthId; label: string }[] = [
  { id: 'smile', label: 'Smile' },
  { id: 'neutral', label: 'Calm' },
  { id: 'pout', label: 'Pout' },
  { id: 'grin', label: 'Grin' },
];

export const OUTFIT_OPTIONS: { id: OutfitId; label: string }[] = [
  { id: 'panjabi', label: 'Panjabi' },
  { id: 'saree', label: 'Saree' },
  { id: 'lungi', label: 'Lungi + vest' },
  { id: 'frock', label: 'Frock' },
  { id: 'tee', label: 'T-shirt' },
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'jacket', label: 'Jacket' },
  { id: 'sweater', label: 'Sweater' },
];

export const SKIN_TONES = [
  { name: 'Wheat brown', value: '#C98B5A' },
  { name: 'Golden brown', value: '#D9A06B' },
  { name: 'Deep brown', value: '#B5764A' },
  { name: 'Earth brown', value: '#8E5A3A' },
  { name: 'Dark brown', value: '#6E4329' },
  { name: 'Light tan', value: '#F0C29B' },
  { name: 'Fair', value: '#FFE0CC' },
];

export const HAIR_COLORS = [
  { name: 'Black', value: '#1B1515' },
  { name: 'Ink', value: '#2A1F2D' },
  { name: 'Espresso', value: '#4A2F27' },
  { name: 'Chestnut', value: '#7A4A2E' },
  { name: 'Auburn', value: '#B5522F' },
  { name: 'Honey gold', value: '#E6B450' },
  { name: 'Silver', value: '#C9CED6' },
  { name: 'Teal', value: '#1E7F82' },
  { name: 'Violet', value: '#6D4FD1' },
  { name: 'Bubblegum', value: '#F07CA8' },
];

export const EYE_COLORS = [
  { name: 'Dark brown', value: '#3B2318' },
  { name: 'Brown', value: '#6B4423' },
  { name: 'Amber', value: '#C37B2B' },
  { name: 'Green', value: '#3E8E5A' },
  { name: 'Teal', value: '#2A9D9A' },
  { name: 'Blue', value: '#3C6FD8' },
  { name: 'Violet', value: '#6D4CFF' },
  { name: 'Gray', value: '#7A8599' },
];

export const OUTFIT_COLORS = [
  { name: 'Red', value: '#E2574C' },
  { name: 'Marigold', value: '#F2A23B' },
  { name: 'Coral', value: '#F26B4E' },
  { name: 'Leaf green', value: '#2F8F6B' },
  { name: 'Sky blue', value: '#3B6FD4' },
  { name: 'Gulabi', value: '#D94F8A' },
  { name: 'Sunshine', value: '#F4B740' },
  { name: 'Violet', value: '#7A4FB5' },
  { name: 'Cream', value: '#EFE6DA' },
  { name: 'Charcoal', value: '#343A4A' },
];

export const MOUTH_SHAPES: { id: MouthShape; label: string }[] = [
  { id: 'closed', label: 'Closed' },
  { id: 'A', label: 'A · ah' },
  { id: 'E', label: 'E · eh' },
  { id: 'I', label: 'I · ee' },
  { id: 'O', label: 'O · oh' },
  { id: 'U', label: 'U · oo' },
  { id: 'M', label: 'M · mm' },
];

export const EXPRESSION_OPTIONS: { id: Expression; label: string }[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
  { id: 'sad', label: 'Sad' },
  { id: 'angry', label: 'Angry' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'blink', label: 'Blink' },
  { id: 'browsUp', label: 'Brows up' },
];

export const BG_PRESETS: {
  id: BgPresetId;
  label: string;
  color1: string;
  color2: string;
  swatch: string;
}[] = [
  { id: 'golden', label: 'Golden hour', color1: '#FFD6A5', color2: '#FF8E72', swatch: 'linear-gradient(135deg,#FFD6A5,#FF8E72 55%,#9C4A61)' },
  { id: 'studio', label: 'Mint studio', color1: '#1A4650', color2: '#0E2833', swatch: 'linear-gradient(135deg,#2DD4BF,#1A4650 50%,#0E2833)' },
  { id: 'night', label: 'Starry night', color1: '#1C1E54', color2: '#3B2A68', swatch: 'linear-gradient(135deg,#3B2A68,#1C1E54 60%,#111132)' },
  { id: 'meadow', label: 'Meadow', color1: '#BDEBFF', color2: '#E9FBCF', swatch: 'linear-gradient(135deg,#BDEBFF,#E9FBCF 50%,#4CC38A)' },
  { id: 'pop', label: 'Peach pop', color1: '#FFD6E8', color2: '#FFB199', swatch: 'linear-gradient(135deg,#FFD6E8,#FFB199 55%,#7C5CFF)' },
];

export function backgroundPreset(id: BgPresetId): BackgroundValue {
  const p = BG_PRESETS.find((x) => x.id === id) ?? BG_PRESETS[0];
  return { preset: p.id, color1: p.color1, color2: p.color2 };
}

export const DEFAULT_VILLAGE_LOCATION = 'tin-house';

/** Village location background value (all 15 original locations). */
export function villageBackground(locationId?: string): BackgroundValue {
  const loc = VILLAGE_LOCATIONS.find((l) => l.id === locationId) ?? VILLAGE_LOCATIONS[0];
  return { preset: 'village', locationId: loc.id, color1: loc.palette[0], color2: loc.palette[1] };
}

export const DEFAULT_EXPRESSION: Expression = 'neutral';
export const DEFAULT_MOUTH: MouthShape = 'closed';

/* ------------------------ Village cast (built-in actors) ------------------------ */

export const BUILTIN_ACTORS: Actor[] = [
  {
    id: 'builtin-milo',
    name: 'Milo',
    builtin: true,
    body: 'average',
    skin: '#C98B5A',
    hair: 'short',
    hairColor: '#1B1515',
    eyes: 'wide',
    eyeColor: '#3B2318',
    brows: 'bold',
    mouth: 'grin',
    outfit: 'lungi',
    outfitColor: '#F2A23B',
    gender: 'male',
    age: 12,
    createdAt: 0,
  },
  {
    id: 'builtin-nova',
    name: 'Nova',
    builtin: true,
    body: 'tall',
    skin: '#B5764A',
    hair: 'bun',
    hairColor: '#1B1515',
    eyes: 'round',
    eyeColor: '#3B2318',
    brows: 'arched',
    mouth: 'smile',
    outfit: 'saree',
    outfitColor: '#E2574C',
    gender: 'female',
    age: 28,
    createdAt: 0,
  },
  {
    id: 'builtin-juno',
    name: 'Juno',
    builtin: true,
    body: 'petite',
    skin: '#D9A06B',
    hair: 'long',
    hairColor: '#1B1515',
    eyes: 'sparkle',
    eyeColor: '#3B2318',
    brows: 'soft',
    mouth: 'grin',
    outfit: 'frock',
    outfitColor: '#2F8F6B',
    gender: 'female',
    age: 9,
    createdAt: 0,
  },
];

export const NEW_ACTOR_BASE: Omit<Actor, 'id' | 'name' | 'createdAt'> = {
  body: 'average',
  skin: '#C98B5A',
  hair: 'short',
  hairColor: '#1B1515',
  eyes: 'wide',
  eyeColor: '#3B2318',
  brows: 'bold',
  mouth: 'smile',
  outfit: 'panjabi',
  outfitColor: '#F26B4E',
  gender: 'male',
  age: 30,
};

/** Convert a permanent village resident into a studio actor. Keeps id, name, look and voice id. */
export function residentToActor(r: Resident): Actor {
  const l = r.look;
  const isFemale = r.gender === 'female';
  const isChild = r.age < 16;
  const body: BodyId = l.build === 'sturdy' ? 'stocky' : isChild ? 'petite' : l.build === 'slim' || r.age >= 58 ? 'slim' : 'average';
  const hair: HairId = isFemale ? (isChild ? 'ponytail' : l.hijabStyle === 'long' ? 'long' : 'bun') : 'short';
  const eyes: EyeId = l.eyeStyle === 'almond' ? 'almond' : l.eyeStyle === 'smiling' ? 'sparkle' : 'wide';
  const outfit: OutfitId = isFemale ? (isChild ? 'frock' : 'saree') : isChild ? 'panjabi' : l.hasBeard || r.age >= 50 ? 'panjabi' : 'lungi';
  return {
    id: r.id,
    name: r.name,
    builtin: true,
    body,
    skin: l.skin,
    hair,
    hairColor: '#1B1515',
    eyes,
    eyeColor: '#3B2318',
    brows: l.ageLines ? 'bold' : isFemale ? 'arched' : 'bold',
    mouth: l.eyeStyle === 'smiling' ? 'grin' : 'smile',
    outfit,
    outfitColor: l.outfitPrimary,
    gender: r.gender,
    age: r.age,
    voiceId: r.voiceId,
    villageLook: l,
    createdAt: 0,
  };
}

export interface Proportions {
  leg: number;
  torso: number;
  shoulder: number;
  waist: number;
  hip: number;
  headR: number;
  armW: number;
}

export const PROPORTIONS: Record<BodyId, Proportions> = {
  slim: { leg: 178, torso: 216, shoulder: 122, waist: 84, hip: 106, headR: 106, armW: 26 },
  average: { leg: 156, torso: 196, shoulder: 140, waist: 106, hip: 122, headR: 116, armW: 34 },
  stocky: { leg: 140, torso: 192, shoulder: 166, waist: 146, hip: 150, headR: 122, armW: 42 },
  tall: { leg: 188, torso: 228, shoulder: 136, waist: 98, hip: 116, headR: 108, armW: 31 },
  petite: { leg: 126, torso: 170, shoulder: 118, waist: 88, hip: 108, headR: 118, armW: 30 },
};

export function actorHeight(actor: Actor) {
  const p = PROPORTIONS[actor.body] ?? PROPORTIONS.average;
  return p.leg + p.torso + 1.54 * p.headR;
}

export function defaultPose(actor: Actor): Pose {
  const s = Math.round((590 / actorHeight(actor)) * 100) / 100;
  return { x: 640, y: 678, scale: s, rotation: 0, headTilt: 0 };
}
