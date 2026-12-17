// Video Clone planner: makes NEW original clone residents (saved permanently in the world store),
// picks village backgrounds that differ from the original palette (consistent for the same place),
// asks the existing agent engine + free model pool for a clone plan, and always has an offline
// village-story fallback so the user never hits a dead end.
import type {
  AgentRunRole,
  DialogueLine,
  PlanRunProgress,
  Resident,
  ScenePlan,
  VillageLocation,
  VillageLook,
} from '../world/types';
import { VILLAGE_LOCATIONS, VILLAGE_STYLE } from '../villageStyle';
import { addResidentToWorld, findResidentByName, loadWorld, saveWorld } from '../world/store';
import { generateScenePlan, type GeneratePlanInput } from '../agents/engine';
import { correctBengali, correctTitle } from '../spell';
import type { CloneAnalysis, CloneShot } from './analyze';
import { colorDistance } from './analyze';

const SKIN_CHOICES = ['#C98B5A', '#B5764A', '#D9A06B', '#8E5A3A'];
const OUTFIT_CHOICES = ['#E2574C', '#F2A23B', '#2F8F6B', '#3B6FD4', '#D94F8A', '#F4B740', '#7A4FB5', '#E07A3F', '#2E8B8B', '#C24D7A'];
const NAME_POOL = [
  { name: 'মায়া রহমান', gender: 'female' as const, age: 27 },
  { name: 'রবি হোসেন', gender: 'male' as const, age: 32 },
  { name: 'টিয়া আক্তার', gender: 'female' as const, age: 9 },
  { name: 'নীলা বেগম', gender: 'female' as const, age: 30 },
  { name: 'সজীব মিয়া', gender: 'male' as const, age: 35 },
  { name: 'লতা দাস', gender: 'female' as const, age: 26 },
  { name: 'বাবু শেখ', gender: 'male' as const, age: 12 },
  { name: 'ঝুমুর রায়', gender: 'female' as const, age: 8 },
  { name: 'কাজল চৌধুরী', gender: 'female' as const, age: 29 },
  { name: 'রতন বর্মন', gender: 'male' as const, age: 33 },
];

function rid(prefix: string) {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${r}`;
}

function hashText(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function minDist(color: string, palette: string[]): number {
  if (!palette.length) return 200;
  return Math.min(...palette.map((p) => colorDistance(color, p)));
}

function paletteDiff(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 100;
  let sum = 0;
  for (const c of a) sum += minDist(c, b);
  return sum / a.length;
}

export interface CloneCastResult {
  cast: Resident[];
  notice: string;
}

/** Create 3 NEW original clone residents (different names, clothes and hair from the reference palette). */
export function createCloneCast(analysis: CloneAnalysis): CloneCastResult {
  const originalPalette = [...new Set([...analysis.palette, ...analysis.shots.map((s) => s.dominant)].filter(Boolean))];
  const world = loadWorld();
  const existingNames = new Set(world.residents.map((r) => r.name));
  const existingOutfits = new Set(world.residents.map((r) => r.look.outfitPrimary));
  const seed = hashText(analysis.sourceLabel + '|' + analysis.duration.toFixed(1) + '|' + originalPalette.join(','));
  const start = seed % NAME_POOL.length;
  const usedNames = new Set<string>();
  const cast: Resident[] = [];
  const specs = [
    { slot: 0, role: 'ক্লোন নায়িকা' },
    { slot: 1, role: 'ক্লোন সহনায়ক' },
    { slot: 2, role: 'ক্লোন শিশু চরিত্র' },
  ];
  for (let k = 0; k < specs.length; k++) {
    const spec = specs[k];
    // Pick a name from the pool that fits the role (woman / man / child) and is not in the world yet.
    const fits = (p: (typeof NAME_POOL)[number]) => (spec.slot === 0 ? p.gender === 'female' && p.age >= 18 : spec.slot === 1 ? p.gender === 'male' && p.age >= 18 : p.age < 16);
    let pick = NAME_POOL[(start + k * 3 + k) % NAME_POOL.length];
    for (let tries = 0; tries < NAME_POOL.length; tries++) {
      const cand = NAME_POOL[(start + k * 3 + tries) % NAME_POOL.length];
      if (fits(cand) && !existingNames.has(cand.name) && !usedNames.has(cand.name)) {
        pick = cand;
        break;
      }
    }
    // Clone look: brown skin, black hair, a clothing colour far from the original's palette and not used by neighbours.
    const skin = SKIN_CHOICES[(seed + k) % SKIN_CHOICES.length];
    const scored = OUTFIT_CHOICES.map((c) => ({
      c,
      score: minDist(c, originalPalette) + (existingOutfits.has(c) ? -60 : 0),
    })).sort((a, b) => b.score - a.score);
    const outfitPrimary = scored[k % Math.min(3, scored.length)]?.c ?? OUTFIT_CHOICES[k % OUTFIT_CHOICES.length];
    const accent = OUTFIT_CHOICES.find((c) => c !== outfitPrimary && colorDistance(c, outfitPrimary) > 120) || '#F4B740';
    const isChild = pick.age < 16;
    const style: VillageLook['style'] = pick.gender === 'female' ? (isChild ? 'frock' : 'saree') : isChild ? 'kurta' : k === 1 ? 'lungi' : 'panjabi';
    const look: Partial<VillageLook> = {
      skin,
      outfitPrimary,
      outfitAccent: accent,
      headwear: pick.gender === 'female' ? 'hijab' : 'topi',
      hijabStyle: isChild ? 'rounded' : 'long',
      topiColor: accent,
      hasBeard: pick.gender === 'male' && pick.age >= 40,
      hasGlasses: false,
      faceShape: pick.gender === 'female' ? 'round' : 'oval',
      ageLines: pick.age >= 40,
      eyeStyle: isChild ? 'round' : 'almond',
      build: pick.gender === 'male' ? 'average' : 'slim',
      outfitType: pick.gender === 'female' ? (isChild ? 'child-frock' : 'saree-hijab') : isChild ? 'child-kurta' : 'panjabi-topi',
      style,
      accessories: [],
      palette: [skin, outfitPrimary, accent, '#2A1F2D'],
    };
    const added = addResidentToWorld(
      {
        name: pick.name,
        age: pick.age,
        gender: pick.gender,
        role: spec.role,
        familyName: 'ক্লোন পরিবার',
        homeId: VILLAGE_LOCATIONS[(seed + k) % VILLAGE_LOCATIONS.length].id,
        personality: ['উদ্যমী', 'সৎ', 'হাসিখুশি'],
        bio: `${pick.name} এই ক্লোন গল্পের নতুন মৌলিক চরিত্র। চেহারা, জামার রং ও নাম মূল ভিডিও থেকে আলাদা রাখা হয়েছে।`,
        look,
        defaultActions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'],
      },
      'agent',
    );
    usedNames.add(pick.name);
    cast.push(added);
  }
  // Mark the clone characters as permanent clone actors in the world store so they can be reused.
  const fresh = loadWorld();
  const castIds = new Set(cast.map((c) => c.id));
  const merged = fresh.residents.map((r) => (castIds.has(r.id) ? { ...r, permanent: true, updatedAt: Date.now() } : r));
  saveWorld({ ...fresh, residents: merged });
  const finalCast = merged.filter((r) => castIds.has(r.id));
  return { cast: finalCast, notice: `${finalCast.length} new original clone characters saved permanently in the village world: ${finalCast.map((c) => c.name).join(', ')}.` };
}

export interface ClonePlaceGroup {
  group: number;
  palette: string[];
  location: VillageLocation;
}

/**
 * Choose village backgrounds that are clearly DIFFERENT from what fits the original shot colours,
 * and keep the same location for shots that look like the same place (similar palette/brightness).
 */
export function chooseCloneLocations(shots: CloneShot[]): { locations: VillageLocation[]; places: ClonePlaceGroup[] } {
  const groupOf: number[] = [];
  const reps: { group: number; dominant: string; brightness: number; palette: string[]; location: VillageLocation }[] = [];
  const used = new Set<string>();
  const locations: VillageLocation[] = [];
  shots.forEach((s, i) => {
    const pal = s.palette.length ? s.palette : [s.dominant];
    let rep = reps.find((r) => colorDistance(r.dominant, s.dominant) < 70 && Math.abs(r.brightness - s.brightness) < 0.18);
    if (!rep) {
      // Fresh place: rank all 15 locations by how DIFFERENT their palette is from the original shot.
      const ranked = VILLAGE_LOCATIONS.map((loc) => ({ loc, diff: paletteDiff(pal, loc.palette) })).sort((a, b) => b.diff - a.diff);
      const candidates = ranked.filter((r) => !used.has(r.loc.id));
      const pick = (candidates[Math.min(candidates.length - 1, reps.length % 3)] || candidates[0] || ranked[0]).loc;
      rep = { group: reps.length, dominant: s.dominant, brightness: s.brightness, palette: pal, location: pick };
      reps.push(rep);
      used.add(pick.id);
    }
    groupOf.push(rep.group);
    locations.push(rep.location);
    void i;
  });
  if (!locations.length) {
    const fallback = VILLAGE_LOCATIONS[0];
    locations.push(fallback);
    reps.push({ group: 0, dominant: '#888888', brightness: 0.5, palette: ['#888888'], location: fallback });
    groupOf.push(0);
  }
  return {
    locations,
    places: reps.map((r) => ({ group: r.group, palette: r.palette, location: r.location })),
  };
}

export interface ClonePlanContext {
  analysis: CloneAnalysis;
  cast: Resident[];
  locations: VillageLocation[];
  userText: string;
  referenceLabel: string;
  referenceKind: 'upload' | 'url';
  projectId: string;
  projectName: string;
}

const STORY_BEATS: { text: string; emotion: string; action: string }[][] = [
  [
    { text: 'গ্রামের সকাল শুরু হলো। আজ নতুন কিছু হবে!', emotion: 'খুশি', action: 'walk' },
    { text: 'চলো, সবাই মিলে কাজ শুরু করি।', emotion: 'খুশি', action: 'wave' },
  ],
  [
    { text: 'একি! এখানে তো কিছু একটা অন্যরকম দেখছি।', emotion: 'অবাক', action: 'talk' },
    { text: 'এটা কী করে হলো? একটু দেখি।', emotion: 'অবাক', action: 'talk' },
  ],
  [
    { text: 'চিন্তা নেই, আমরা মিলে সমাধান বের করব।', emotion: 'উষ্ণ', action: 'talk' },
    { text: 'হ্যাঁ, একসাথে হলে কোনো সমস্যা নেই।', emotion: 'উষ্ণ', action: 'nod' },
  ],
  [
    { text: 'দেখো, সবাই মিলে কাজ করলে সব সহজ হয়ে যায়।', emotion: 'খুশি', action: 'wave' },
    { text: 'সত্যিই তো, ভালো কাজের ফল ভালো হয়।', emotion: 'খুশি', action: 'talk' },
  ],
  [
    { text: 'আজকের দিনটা সত্যিই খুব ভালো কাটল।', emotion: 'খুশি', action: 'laugh' },
    { text: 'আবার দেখা হবে, ভালো থেকো।', emotion: 'খুশি', action: 'wave' },
  ],
];

function userDialogueLines(userText: string): string[] {
  return String(userText || '')
    .split(/[\n।?!.]+/)
    .map((s) => correctBengali(s.trim()))
    .filter((s) => s.length >= 2)
    .slice(0, 40);
}

function patchDialogueTimes(lines: DialogueLine[], duration: number) {
  const n = Math.max(1, lines.length);
  const lead = Math.min(0.35, duration * 0.12);
  const tail = Math.min(0.3, duration * 0.1);
  const span = Math.max(0.3, duration - lead - tail);
  const slot = span / n;
  lines.forEach((l, i) => {
    l.start = Math.round((lead + i * slot) * 100) / 100;
    l.end = Math.round((lead + i * slot + slot * 0.92) * 100) / 100;
  });
  return lines;
}

function cloneCamera(shot: CloneShot, i: number): string {
  if (shot.motion > 0.1) return i % 2 ? 'fast pan following the action' : 'quick push-in';
  if (shot.motion > 0.045) return i % 2 ? 'gentle pan' : 'slow push-in';
  if (shot.shotSize === 'close-up') return 'slow push-in on the face';
  if (shot.shotSize === 'wide') return 'steady wide shot with slight drift';
  return i % 2 ? 'slow slide left' : 'slow slide right';
}

function cloneActions(shot: CloneShot, dialogue: DialogueLine[], i: number): string[] {
  const out: string[] = [];
  for (const d of dialogue) if (d.action) out.push(d.action);
  if (!out.length) out.push(shot.motion > 0.06 ? 'walk' : 'stand');
  if (shot.motion > 0.09) out.push('walk');
  if (shot.shotSize === 'close-up') out.push('talk');
  if (i % 3 === 2) out.push('wave');
  return [...new Set(out)];
}

function locationPrompt(loc: VillageLocation) {
  return `${VILLAGE_STYLE.background_en}, ${loc.promptEn}, original flat-colour village cartoon, thick dark outlines, warm daylight`;
}

function localScenes(ctx: ClonePlanContext): ScenePlan['scenes'] {
  const { analysis, cast, locations, userText } = ctx;
  const beats = userDialogueLines(userText);
  const n = analysis.shots.length;
  const scenes: ScenePlan['scenes'] = analysis.shots.map((shot, i) => {
    const loc = locations[i];
    const beatIdx = i === 0 ? 0 : i === n - 1 ? STORY_BEATS.length - 1 : 1 + ((i - 1) % (STORY_BEATS.length - 2));
    const template = STORY_BEATS[beatIdx];
    const lines: DialogueLine[] = [];
    const maxLines = shot.duration < 2 ? 1 : 2;
    for (let k = 0; k < maxLines; k++) {
      const speaker = cast[(i + k) % cast.length];
      const tpl = template[k % template.length];
      const text = beats.length ? beats[(i * maxLines + k) % beats.length] : tpl.text;
      if (k > 0 && beats.length && text === lines[0].text) break;
      lines.push({
        speaker: speaker.name,
        characterId: speaker.id,
        text: correctBengali(text),
        emotion: tpl.emotion,
        action: tpl.action,
      });
    }
    // Keep at least one line even when the user text is shorter than the shot count.
    if (!lines.length) {
      const speaker = cast[i % cast.length];
      lines.push({ speaker: speaker.name, characterId: speaker.id, text: template[0].text, emotion: template[0].emotion, action: template[0].action });
    }
    patchDialogueTimes(lines, shot.duration);
    const chars = [...new Map(lines.map((l) => [l.characterId || l.speaker, cast.find((c) => c.id === l.characterId) || cast[0]])).values()];
    const emotion = lines[0]?.emotion || template[0].emotion;
    return {
      id: rid('sc'),
      index: i + 1,
      title: correctTitle(`${loc.nameBn} · ${shot.shotSize === 'wide' ? 'দূরের শট' : shot.shotSize === 'close-up' ? 'কাছের শট' : 'মাঝারি শট'}`),
      start: shot.start,
      duration: shot.duration,
      locationId: loc.id,
      locationName: loc.name,
      locationNameBn: loc.nameBn,
      summary: correctBengali(`${loc.nameBn}-এ ${cast[0]?.name || 'গ্রামবাসী'}দের নতুন গল্পের দৃশ্য।`),
      narration: lines.map((l) => l.text).join(' '),
      dialogue: lines,
      characterIds: chars.map((c) => c.id),
      characterNames: chars.map((c) => c.name),
      emotion,
      actions: cloneActions(shot, lines, i),
      shot: shot.shotSize,
      camera: cloneCamera(shot, i),
      backgroundPrompt: locationPrompt(loc),
      style: VILLAGE_STYLE.art_en,
    };
  });
  return scenes;
}

function assemblePlan(
  base: Partial<ScenePlan> | null,
  ctx: ClonePlanContext,
  source: ScenePlan['source'],
  extra: { roles?: AgentRunRole[]; modelUsed?: string; notes?: string[]; coordinatorNote?: string },
): ScenePlan {
  const { analysis, cast, locations } = ctx;
  const now = Date.now();
  const local = localScenes(ctx);
  const agentScenes = base?.scenes || [];
  const scenes = local.map((localScene, i) => {
    const a = agentScenes[i];
    const shot = analysis.shots[i];
    const loc = locations[i];
    let dialogue: DialogueLine[] = [];
    if (a && Array.isArray(a.dialogue) && a.dialogue.length) {
      dialogue = a.dialogue
        .filter((l) => l && String(l.text || '').trim())
        .slice(0, shot.duration < 2 ? 1 : 2)
        .map((l, k) => {
          const match = cast.find((c) => c.name === l.speaker || c.id === l.characterId);
          const speaker = match || cast[(i + k) % cast.length];
          return {
            speaker: speaker.name,
            characterId: speaker.id,
            text: correctBengali(String(l.text).trim()),
            emotion: correctBengali(String(l.emotion || localScene.emotion || 'উষ্ণ')),
            action: l.action || localScene.dialogue[k % localScene.dialogue.length]?.action || 'talk',
          };
        });
    }
    // Guarantee each clone shot has dialogue: use local lines, or keep the agent's enriched lines when present.
    if (!dialogue.length) dialogue = localScene.dialogue;
    // If the agent gave a good, different line, keep it; make sure the cast is the NEW clone cast only.
    patchDialogueTimes(dialogue, shot.duration);
    const chars = [...new Map(dialogue.map((l) => [l.characterId as string, cast.find((c) => c.id === l.characterId) || cast[0]])).values()];
    const emotion = dialogue[0]?.emotion || (a?.emotion ? correctBengali(String(a.emotion)) : localScene.emotion);
    return {
      ...localScene,
      ...(a
        ? {
            title: correctTitle(String(a.title || localScene.title)),
            summary: correctBengali(String(a.summary || localScene.summary)),
            shot: String(a.shot || localScene.shot),
            camera: String(a.camera || localScene.camera),
          }
        : {}),
      id: rid('sc'),
      index: i + 1,
      start: shot.start,
      duration: shot.duration,
      locationId: loc.id,
      locationName: loc.name,
      locationNameBn: loc.nameBn,
      dialogue,
      narration: dialogue.map((l) => l.text).join(' '),
      characterIds: chars.map((c) => c.id),
      characterNames: chars.map((c) => c.name),
      emotion,
      actions: a && Array.isArray(a.actions) && a.actions.length ? [...new Set([...a.actions.map(String), ...cloneActions(shot, dialogue, i)])].slice(0, 4) : cloneActions(shot, dialogue, i),
      backgroundPrompt: locationPrompt(loc),
      style: VILLAGE_STYLE.art_en,
      newResidents: undefined,
    };
  });
  const totalDuration = Math.round(scenes.reduce((sum, s) => sum + s.duration, 0) * 100) / 100;
  const title = correctTitle(String(base?.title || `${locations[0]?.nameBn || 'গ্রাম'}র ক্লোন গল্প`));
  const castIds = cast.map((c) => c.id);
  const castNames = cast.map((c) => c.name);
  const notes = [
    `Video Clone: ${analysis.shots.length} shots copied in structure and timing (${totalDuration.toFixed(1)}s, 30 fps). New original village characters and different village backgrounds were made for this clone. This is a fresh village-style animation, not a frame-perfect copy.`,
    ...(extra.notes || []),
  ];
  return {
    id: rid('plan'),
    projectId: ctx.projectId || 'clone',
    projectName: ctx.projectName || 'Video Clone',
    title,
    logline: correctBengali(String(base?.logline || `একটি মূল ভিডিওর শট-গঠন ও সময় ধরে বানানো নতুন বাংলা গ্রামের গল্প — নতুন চরিত্র, নতুন পটভূমি।`)),
    moral: correctBengali(String(base?.moral || 'সবাই মিলে কাজ করলে যেকোনো সমস্যার সমাধান হয়।')),
    style: VILLAGE_STYLE.id,
    styleName: VILLAGE_STYLE.name,
    styleNameBn: VILLAGE_STYLE.nameBn,
    sourceModule: 'video-to-video',
    sourceInstruction: base?.sourceInstruction || ctx.userText || 'Video Clone pipeline',
    source,
    language: 'bn',
    createdAt: now,
    updatedAt: now,
    totalDuration,
    scenes,
    characterIds: castIds,
    characterNames: castNames,
    locationIds: [...new Set(locations.map((l) => l.id))],
    locationNames: [...new Set(locations.map((l) => l.nameBn))],
    agentsUsed: extra.roles || [],
    coordinatorNote: extra.coordinatorNote || 'Clone planner keeps the reference shot list, timings and story pace; characters and places are new.',
    modelUsed: extra.modelUsed || 'Local clone planner (no AI model)',
    notes,
    newResidentIds: castIds,
    reference: {
      kind: ctx.referenceKind,
      label: ctx.referenceLabel,
      duration: analysis.duration,
      analyzed: true,
      note: analysis.method,
    },
  };
}

/** Offline clone plan (always works): built from the real shot analysis with a fresh village story. */
export function makeLocalClonePlan(ctx: ClonePlanContext): ScenePlan {
  return assemblePlan(null, ctx, 'local-draft', {
    notes: ['Plan written offline from the detected shot list (same shot count and durations). The agents were not needed.'],
  });
}

/** Ask the 100-role agent engine + free model pool for a richer clone plan; falls back offline on any failure. */
export async function runCloneAgents(
  ctx: ClonePlanContext,
  onProgress?: (p: PlanRunProgress) => void,
): Promise<{ plan: ScenePlan; usedAgent: boolean; error?: string }> {
  const { analysis, cast, locations } = ctx;
  const shotLines = analysis.shots
    .map((s, i) => `Shot ${i + 1}: ${s.duration.toFixed(2)}s, palette ${s.palette.join('/')}, brightness ${Math.round(s.brightness * 100)}%, motion ${s.motionLabel}, people ~${s.people}, shot ${s.shotSize}, place ${locations[i].nameBn} (${locations[i].id}), keyframe colours ${s.hueName}`)
    .join('\n');
  const castLines = cast.map((c) => `${c.name} (${c.gender === 'female' ? 'female' : 'male'}, age ${c.age}, ${c.role})`).join('; ');
  const instruction = [
    ctx.userText.trim() ? `Story / dialogue from the owner:\n${ctx.userText.trim()}` : 'No story text was given. Write a warm original village family story with a small problem, emotion, and a good lesson.',
    '',
    `Clone the reference video: exactly ${analysis.shots.length} scenes, each scene duration MUST stay equal to its detected shot (the timings are fixed). Copy the shot rhythm, motion and story pace.`,
    `The reference video had ${analysis.shots.length} shots, total ${analysis.duration.toFixed(1)}s, aspect ${analysis.aspect}, overall motion ${analysis.motionLabel}, palette ${analysis.palette.join(', ')}.`,
    'Reference shot list (durations, palettes, motion, people estimate, assigned NEW village background):',
    shotLines,
    '',
    `Use ONLY these NEW original clone characters (created for this clone, different from the original): ${castLines}.`,
    'Do NOT invent new speaker names. Every dialogue line speaker must be one of the clone character names above.',
    'The backgrounds are already chosen (listed per shot). Keep them. Do not change the locationId.',
    'Each scene needs: a short Bangla title, a Bangla summary, 1-2 short Bangla dialogue lines with speaker name, emotion (খুশি/দুঃখ/রাগ/অবাক/উষ্ণ) and action (talk/wave/walk/stand/laugh/sit/run/turn/farm), a camera move, shot size (close-up/medium/wide) and 2-4 actions.',
    'Write all dialogue in natural simple Bangla. Make the story original and family friendly.',
    'Return JSON only: {"title","logline","moral","scenes":[{"title","summary","locationId","dialogue":[{"speaker","text","emotion","action"}],"emotion","actions":[],"shot","camera"}]}',
  ].join('\n');

  try {
    const input: GeneratePlanInput = {
      module: 'video-to-video',
      instruction,
      sceneCount: analysis.shots.length,
      projectId: ctx.projectId,
      projectName: ctx.projectName,
      reference: {
        kind: ctx.referenceKind,
        label: ctx.referenceLabel,
        duration: analysis.duration,
        analyzed: true,
        note: analysis.method,
      },
      timings: analysis.shots.map((s) => ({ start: s.start, duration: s.duration, colorNote: s.dominant })),
      source: 'video-analysis',
      onProgress,
    };
    const result = await generateScenePlan(input);
    const plan = assemblePlan(result, ctx, 'video-analysis', {
      roles: result.agentsUsed,
      modelUsed: result.modelUsed,
      notes: result.notes.filter((n) => !/shot list/i.test(n)).slice(0, 3),
      coordinatorNote: result.coordinatorNote,
    });
    return { plan, usedAgent: true };
  } catch (err) {
    const plan = makeLocalClonePlan(ctx);
    plan.source = 'local-draft';
    plan.notes.unshift(`Free AI models did not answer (${err instanceof Error ? err.message.slice(0, 120) : 'unknown error'}). The clone plan was written offline from the real shot analysis so you never hit a dead end.`);
    return { plan, usedAgent: false, error: err instanceof Error ? err.message : 'Agent run failed.' };
  }
}

export function cloneCastFromNames(names: string[]): Resident[] {
  const out: Resident[] = [];
  for (const n of names) {
    const r = findResidentByName(n);
    if (r) out.push(r);
  }
  return out;
}
