// Village character rig: flat-colour 2D Bangladeshi village people, thick dark outlines,
// big expressive eyes and village clothes. All drawing goes through the story renderer
// (villageRender.ts) so the studio, exports, actor builder, landing and story modules
// show the same character style.
import type { Actor, Expression, MouthShape, OutfitId } from '../types';
import type { Resident, VillageLook, VoiceTraits } from './world/types';
import { PROPORTIONS } from './actorData';
import { clamp } from './color';
import { drawVillageCharacter } from './video/villageRender';
import type { VowelShape } from './video/voice';

export const INK = '#2A1F2D';

export interface RigLook {
  expression: Expression;
  jaw: number;
  mouth: MouthShape;
}

export interface DrawRigOptions {
  shadow?: boolean;
  alpha?: number;
  ghostTint?: string;
}

const HAIR_BLACK = '#1B1515';

const EMOTION: Record<Expression, string> = {
  neutral: 'উষ্ণ',
  happy: 'খুশি',
  sad: 'দুঃখ',
  angry: 'রাগ',
  surprised: 'অবাক',
  blink: 'উষ্ণ',
  browsUp: 'অবাক',
};

const MOUTH_OPEN: Record<MouthShape, number> = {
  closed: 0,
  M: 0.1,
  A: 0.82,
  E: 0.56,
  I: 0.42,
  O: 0.72,
  U: 0.5,
};

function isVillageOutfit(outfit: OutfitId): outfit is 'panjabi' | 'saree' | 'lungi' | 'frock' {
  return outfit === 'panjabi' || outfit === 'saree' || outfit === 'lungi' || outfit === 'frock';
}

function accentFor(actor: Actor): string {
  if (actor.villageLook?.outfitAccent) return actor.villageLook.outfitAccent;
  if (actor.outfit === 'saree') return '#F2A23B';
  if (actor.outfit === 'frock') return '#F4B740';
  if (actor.outfit === 'lungi') return '#2F8F6B';
  return '#F4B740';
}

/** Turn any studio actor into a village resident so the story rig can draw it. */
export function actorToResident(actor: Actor): Resident {
  const base = actor.villageLook;
  const femaleByLook =
    actor.outfit === 'saree' ||
    actor.outfit === 'frock' ||
    actor.hair === 'bun' ||
    actor.hair === 'long' ||
    actor.hair === 'bob' ||
    actor.hair === 'ponytail';
  const gender: 'male' | 'female' = actor.gender ?? (femaleByLook ? 'female' : 'male');
  const age = actor.age ?? (gender === 'female' ? 28 : 30);
  const isChild = age < 16;
  const isFemale = gender === 'female';
  const outfitType = isFemale ? (isChild ? 'child-frock' : 'saree-hijab') : isChild ? 'child-kurta' : 'panjabi-topi';
  const style: VillageLook['style'] = isVillageOutfit(actor.outfit)
    ? actor.outfit
    : isFemale
      ? isChild
        ? 'frock'
        : 'saree'
      : isChild
        ? 'kurta'
        : 'panjabi';
  const look: VillageLook = {
    skin: actor.skin,
    outfitPrimary: actor.outfitColor,
    outfitAccent: accentFor(actor),
    headwear: isFemale ? 'hijab' : 'topi',
    hijabStyle: base?.hijabStyle ?? (isChild ? 'rounded' : 'long'),
    topiColor: base?.topiColor ?? '#F5F0E6',
    hasBeard: base?.hasBeard ?? (gender === 'male' && age >= 50),
    beardColor: base?.beardColor ?? '#ECE7DD',
    hasGlasses: base?.hasGlasses ?? false,
    faceShape: base?.faceShape ?? 'round',
    eyeStyle: actor.eyes === 'almond' ? 'almond' : actor.eyes === 'sparkle' ? 'smiling' : 'round',
    build: base?.build ?? (actor.body === 'stocky' ? 'sturdy' : actor.body === 'slim' || actor.body === 'tall' ? 'slim' : 'average'),
    ageLines: age >= 58,
    outfitType,
    style,
    accessories: base?.accessories ?? [],
    palette: [actor.skin, actor.outfitColor, accentFor(actor)],
  };
  return {
    id: actor.id,
    sheetNo: 'TOON-A',
    name: actor.name,
    age,
    gender,
    role: '',
    roleKey: '',
    familyId: '',
    familyName: '',
    homeId: '',
    homeName: '',
    personality: [],
    bio: '',
    look,
    voiceId: actor.voiceId ?? '',
    voiceTraits: {} as VoiceTraits,
    defaultActions: ['দাঁড়িয়ে থাকে'],
    source: 'template',
    permanent: false,
    createdAt: actor.createdAt,
    updatedAt: actor.createdAt,
  };
}

interface VillageDrawState {
  resident: Resident;
  emotion: string;
  open: number;
  shape: VowelShape;
  speaking: boolean;
  blink: boolean;
}

function villageState(actor: Actor, look: RigLook): VillageDrawState {
  const open = Math.max(clamp(look.jaw, 0, 1), MOUTH_OPEN[look.mouth] ?? 0);
  const shape: VowelShape = look.mouth === 'closed' ? 'A' : look.mouth;
  return {
    resident: actorToResident(actor),
    emotion: EMOTION[look.expression] ?? 'উষ্ণ',
    open,
    shape,
    speaking: open > 0.06,
    blink: look.expression === 'blink',
  };
}

export function drawCharacter(ctx: CanvasRenderingContext2D, actor: Actor, look: RigLook, options: DrawRigOptions = {}) {
  const p = PROPORTIONS[actor.body] ?? PROPORTIONS.average;
  const targetH = p.leg + p.torso + 1.5 * p.headR;
  const scale = targetH / 205;
  const st = villageState(actor, look);
  ctx.save();
  if (options.alpha !== undefined) ctx.globalAlpha *= clamp(options.alpha, 0, 1);
  drawVillageCharacter(ctx, st.resident, {
    x: 0,
    y: 0,
    scale,
    facing: 1,
    action: 'stand',
    actionTime: 0.82,
    phase: 0,
    emotion: st.emotion,
    mouthOpen: st.open,
    mouthShape: st.shape,
    speaking: st.speaking,
    blink: st.blink,
  });
  ctx.restore();
}

export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  size: number,
  look: RigLook = { expression: 'neutral', jaw: 0, mouth: 'closed' },
) {
  const st = villageState(actor, look);
  const scale = size / 102;
  const isChild = st.resident.age < 16;
  const headCenter = isChild ? 113.65 * 0.74 : 167.5;
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.translate(size / 2, size * 0.45 + headCenter * scale);
  drawVillageCharacter(ctx, st.resident, {
    x: 0,
    y: 0,
    scale,
    facing: 1,
    action: 'stand',
    actionTime: 0.82,
    phase: 0,
    emotion: st.emotion,
    mouthOpen: st.open,
    mouthShape: st.shape,
    speaking: st.speaking,
    blink: st.blink,
  });
  ctx.restore();
}

export { HAIR_BLACK };
