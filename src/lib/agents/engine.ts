// Agent engine: coordinator → role subtasks in parallel (limited concurrency) → merged result.
// Stage 2 produces scene plans, character drafts and edit plans. Real rendering comes later.
import { BENGALI_RULES, correctBengali, correctTitle } from '../spell';
import { VILLAGE_LOCATIONS, VILLAGE_RULES_EN, VILLAGE_STYLE, VILLAGE_STYLE_PROMPT } from '../villageStyle';
import { ACTION_LIBRARY, normalizeAction } from '../video/villageRender';
import { AGENT_ROLES, getRole, type AgentRole } from './roles';
import { AllModelsFailedError, CancelledError, HONEST_ALL_FAILED_BN, askLLM, type LLMStatusEvent } from './pool';
import { ensureResidentForName, findResidentByName, loadWorld } from '../world/store';
import type {
  AgentRunRole,
  CharacterDraft,
  DialogueLine,
  EditPlan,
  EditPlanCut,
  PlanRunProgress,
  PlanScene,
  Resident,
  ScenePlan,
  VideoSegment,
} from '../world/types';

export type CoordinatorTask = 'scene-plan' | 'character' | 'edit-plan';

const uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const round2 = (n: number) => Math.round(n * 100) / 100;

/* ------------------------------- JSON helpers ------------------------------ */

export function extractJson(text: string): unknown {
  let t = String(text || '').trim();
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = t.search(/[\{\[]/);
  if (start < 0) throw new Error('No JSON found in the answer.');
  const open = t[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (c === '\\' && inStr) {
      esc = true;
      continue;
    }
    if (c === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) {
        const slice = t.slice(start, i + 1);
        try {
          return JSON.parse(slice);
        } catch {
          try {
            return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1'));
          } catch {
            throw new Error('The model returned broken JSON.');
          }
        }
      }
    }
  }
  throw new Error('The JSON answer was incomplete.');
}

export function unwrapJson(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length === 1) {
    const only = keys[0].toLowerCase();
    if (['data', 'result', 'output', 'plan', 'response', 'answer', 'character', 'edit'].includes(only) && obj[keys[0]] && typeof obj[keys[0]] === 'object') {
      return obj[keys[0]];
    }
  }
  return value;
}

function asText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map((x) => asText(x)).filter(Boolean).join(' ');
  return '';
}

function asStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => asText(x)).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return v.split(/[,\n،;]+/).map((s) => s.trim()).filter(Boolean);
  return [];
}

/* ------------------------------- Scene counts ------------------------------- */

const BN_DIGITS: Record<string, string> = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
const toEnglishDigits = (s: string) => String(s || '').replace(/[০-৯]/g, (d) => BN_DIGITS[d] || d);

export function sceneCountForInstruction(instruction: string, fallback = 6): number {
  const s = toEnglishDigits(instruction || '').toLowerCase();
  const mins = s.match(/(\d+(?:\.\d+)?)\s*(?:মিনিট|minutes?|mins?\b)/i);
  if (mins) {
    const m = Math.max(0.5, Math.min(3, Number(mins[1])));
    return Math.max(3, Math.min(12, Math.round(m * 6)));
  }
  const count = s.match(/(\d{1,2})\s*(?:টা\s*)?(?:দৃশ্য|scene|scenes)/i);
  if (count) return Math.max(2, Math.min(12, Number(count[1])));
  if (/ছোট\s*(ভিডিও|গল্প)|short\s*(video|story)|কম\s*দৃশ্য/.test(s)) return 4;
  if (/বড়\s*(ভিডিও|গল্প)|long\s*(video|story)|বেশি\s*দৃশ্য/.test(s)) return 8;
  return Math.max(2, Math.min(12, fallback));
}

/* --------------------------------- Roles ----------------------------------- */

export function selectRoles(instruction: string, taskType: CoordinatorTask, maxRoles = 5): { roles: AgentRole[]; coordinatorNote: string } {
  const text = String(instruction || '').toLowerCase();
  const mandatory =
    taskType === 'scene-plan'
      ? ['story-01', 'screenplay-01', 'character-02', 'village-01']
      : taskType === 'edit-plan'
        ? ['editing-01', 'editing-02', 'editing-03', 'editing-04']
        : ['character-02', 'character-01', 'character-03', 'character-09'];
  const picked: AgentRole[] = [];
  const add = (r?: AgentRole) => {
    if (r && !picked.some((p) => p.id === r.id)) picked.push(r);
  };
  const limit = Math.max(mandatory.length, maxRoles);
  mandatory.forEach((id) => add(getRole(id)));
  const scoreRole = (role: AgentRole) => {
    let score = 0;
    for (const kw of role.keywords) {
      const k = kw.toLowerCase();
      if (k.length >= 2 && text.includes(k)) score += k.length >= 4 ? 2 : 1;
    }
    for (const w of role.name.toLowerCase().split(/\s+/)) {
      if (w.length >= 5 && text.includes(w)) score += 1;
    }
    return score;
  };
  const scored = AGENT_ROLES.filter((r) => !picked.some((p) => p.id === r.id))
    .map((role) => ({ role, score: scoreRole(role) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.role.id.localeCompare(b.role.id));
  const cats = new Set(picked.map((p) => p.category));
  for (const x of scored) {
    if (picked.length >= limit) break;
    if (!cats.has(x.role.category)) {
      add(x.role);
      cats.add(x.role.category);
    }
  }
  for (const x of scored) {
    if (picked.length >= limit) break;
    add(x.role);
  }
  const fillers =
    taskType === 'scene-plan'
      ? ['lipsync-01', 'editing-01', 'camera-01', 'qa-02', 'voice-01']
      : taskType === 'edit-plan'
        ? ['camera-05', 'qa-02', 'voice-10']
        : ['character-04', 'voice-01', 'qa-02'];
  for (const id of fillers) {
    if (picked.length >= limit) break;
    add(getRole(id));
  }
  const roles = picked.slice(0, limit);
  const extra = scored.filter((x) => roles.some((r) => r.id === x.role.id) && !mandatory.includes(x.role.id));
  const coordinatorNote = `Coordinator picked ${roles.length} of ${AGENT_ROLES.length} roles: ${roles.map((r) => r.name).join(', ')}.${
    extra.length ? ` Extra match from your instruction: ${extra.map((x) => x.role.name).join(', ')}.` : ''
  }`;
  return { roles, coordinatorNote };
}

const AGENT_SYSTEM = `${VILLAGE_STYLE_PROMPT}
${VILLAGE_RULES_EN.join(' ')}
${BENGALI_RULES}
You are part of Toonova's 100-role village cartoon agent team. Follow your role brief. Return valid JSON only. No markdown fences, no extra text. All story text must be standard Bengali. JSON keys stay in English.`;

const ROLE_HINTS: Record<string, string> = {
  story: 'Return JSON with this shape: {"title":"", "logline":"", "moral":"", "storyBeats":["", ""]}. storyBeats should give one short Bengali beat per scene, in order.',
  screenplay: 'Return JSON with this shape: {"keyLines":[{"speaker":"resident name","text":"","emotion":"","action":"হাত নেড়ে ডাকে"}], "dialogueNotes":""}. Give 1 to 2 short, natural Bengali lines per scene. Every line needs an "action" for the speaker\'s full body motion while talking.',
  character: 'Return JSON with this shape: {"cast":[{"name":"exact resident name from the roster","role":"","why":""}], "newCharacters":[{"name":"","age":30,"gender":"female","role":"","personality":["",""],"reason":""}], "lookNotes":""}. Prefer the existing 100 residents. Add a newCharacter only when truly needed.',
  village: 'Return JSON with this shape: {"locations":[{"id":"one of the 15 location ids","why":"","moments":[""]}], "artNotes":""}. Use the location ids exactly as listed.',
  voice: 'Return JSON with this shape: {"voicePlan":[{"speaker":"","voice":"","mood":""}], "music":"", "sfx":[""]}. Use the permanent voice types of the residents.',
  lipsync: 'Return JSON with this shape: {"performanceNotes":[{"scene":1,"emotion":"","expression":"","actions":["হাঁটে","কথা বলে"],"lipSyncHint":""}], "pacingHint":""}. Actions may use any rig action: দাঁড়িয়ে থাকে, হাঁটে, দৌড়ায়, বসে পড়ে, দাঁড়িয়ে ওঠে, খায়, চা পান করে, কথা বলে হাত নাড়ে, হাত নেড়ে ডাকে, চাষের কাজ করে, রান্না করে, মাথায় করে বহন করে, কাজ করে, লাফ দেয়, কাঁদে, হাসে, ঘুমায়, মাথা ঘোরায়.',
  camera: 'Return JSON with this shape: {"shotPlan":[{"scene":1,"shot":"","camera":"","transition":""}], "pacingHint":""}. Keep shots simple: wide, medium, close-up, two-shot.',
  editing: 'Return JSON with this shape: {"editNotes":[""], "transitions":[""], "captions":""}.',
  qa: 'Return JSON with this shape: {"checks":[""], "warnings":[""]}. Check spelling, village rules, continuity and family-friendly tone.',
  publishing: 'Return JSON with this shape: {"titleIdeas":[""], "publishNotes":""}.',
};

function buildRosterText(): string {
  const world = loadWorld();
  return world.residents.map((r) => `${r.name} (${r.age}, ${r.gender === 'female' ? 'মহিলা' : 'পুরুষ'}, ${r.role}, ${r.homeId})`).join('; ');
}

function locationLine(): string {
  return VILLAGE_LOCATIONS.map((l) => `${l.id} = ${l.nameBn} (${l.name})`).join(', ');
}

function timingText(timings?: GeneratePlanInput['timings']): string {
  if (!timings?.length) return '';
  return `\nReference video timings (seconds, keep this order and count): ${timings
    .map((t, i) => `scene ${i + 1}: ${t.start.toFixed(1)}–${(t.start + t.duration).toFixed(1)}s${t.colorNote ? ` (${t.colorNote})` : ''}`)
    .join('; ')}.`;
}

interface PlanContext {
  module: ScenePlan['sourceModule'];
  instruction: string;
  sceneCount: number;
  timings?: GeneratePlanInput['timings'];
}

function roleUserPrompt(role: AgentRole, ctx: PlanContext, roster: string, locs: string): string {
  return `You are the ${role.name} (${role.nameBn}) — ${role.categoryName} agent in Toonova's village cartoon studio.
Your brief: ${role.brief}
Permanent style: ${VILLAGE_STYLE.nameBn} (${VILLAGE_STYLE.id}). ${VILLAGE_STYLE.look}
${VILLAGE_STYLE.characters_bn}
Village locations (use these ids only): ${locs}
Village residents (name, age, gender, role, home): ${roster}
User instruction: """${ctx.instruction}"""
Scene count: ${ctx.sceneCount}. Each scene is about 8–10 seconds.${timingText(ctx.timings)}
${role.category === 'village' ? 'Choose from the 15 location ids above. Do not invent location ids.' : ''}
${role.category === 'character' ? 'Prefer existing residents from the roster. Add a newCharacter only when the story truly needs someone new.' : ''}
Write all story text in standard Bengali (শুদ্ধ বাংলা). Keep JSON keys in English. Return ONLY valid JSON, no markdown, no explanation.
${ROLE_HINTS[role.category] || 'Return a small useful JSON object for your role.'}`;
}

function mergeUserPrompt(ctx: PlanContext, findings: { role: string; category: string; findings: Record<string, unknown> }[], roster: string, locs: string): string {
  const locList = VILLAGE_LOCATIONS.map((l) => `${l.id} = ${l.nameBn} (${l.name})`).join('\n');
  return `You are the Coordinator-Merger of Toonova's village cartoon studio. Use the role findings below to write ONE complete storyboard / scene plan JSON.

Permanent style: ${VILLAGE_STYLE.nameBn} (${VILLAGE_STYLE.id}). ${VILLAGE_STYLE.look}
${VILLAGE_STYLE.characters_bn}
${VILLAGE_STYLE.backgrounds_bn}
User instruction: """${ctx.instruction}"""
Scene count: ${ctx.sceneCount}. Each scene is about 8–10 seconds.${timingText(ctx.timings)}
Village locations:
${locList}
Village residents (name, age, gender, role, home): ${roster}
Role findings:
${JSON.stringify(findings).slice(0, 12000)}

Return ONLY one JSON object with this exact shape:
{"title":"","logline":"","moral":"","scenes":[{"title":"","locationId":"pond","duration":9,"summary":"","narration":"","dialogue":[{"speaker":"resident name","text":"","emotion":"আনন্দিত","action":"হাত নেড়ে ডাকে"}],"characters":["resident name"],"emotion":"উষ্ণ","actions":["হাঁটে","কথা বলে"],"shot":"মাঝারি শট","camera":"সামনের কোণ"}],"newCharacters":[{"name":"","age":30,"gender":"female","role":"","personality":["",""],"reason":""}]}

Rules:
- Give exactly ${ctx.sceneCount} scenes in a clear arc: warm opening, small problem, effort, turning point, moral ending.
- Use the residents' exact names from the roster for speakers and characters. Add a newCharacter only if the story truly needs someone not in the roster.
- locationId must be one of: ${VILLAGE_LOCATIONS.map((l) => l.id).join(', ')}.
- Every scene needs title, locationId, summary, 1–3 short dialogue lines, characters, emotion, and 2–4 simple actions.
- ${ACTION_PROMPT_LINE} Every dialogue line needs its own "action": choose the best full-body action for that line's words and emotion.
- All story text (title, logline, moral, summaries, narration, dialogue, emotion, actions, action, shot) must be standard Bengali (শুদ্ধ বাংলা). JSON keys stay in English.
- Return ONLY valid JSON.`;
}

/* ------------------------------- Progress ---------------------------------- */

function makeRoles(roles: AgentRole[], taskType: CoordinatorTask): AgentRunRole[] {
  return roles.map((role) => ({
    roleId: role.id,
    name: role.name,
    nameBn: role.nameBn,
    category: role.category,
    task: taskLabel(role, taskType),
    status: 'pending',
  }));
}

function taskLabel(role: AgentRole, taskType: CoordinatorTask): string {
  if (taskType === 'edit-plan') {
    if (role.id === 'editing-01') return 'Plan the edit flow and export targets';
    if (role.id === 'editing-02') return 'Build the cut list with in/out timings';
    if (role.id === 'editing-03') return 'Trim dead air at scene heads and tails';
    if (role.id === 'editing-04') return 'Plan optional short captions';
    return role.brief;
  }
  if (taskType === 'character') {
    if (role.id === 'character-02') return 'Choose name, age, gender, role and home';
    if (role.id === 'character-01') return 'Design personality and flat 2D look notes';
    if (role.id === 'character-03') return 'Write family ties and a Bengali bio';
    if (role.id === 'character-09') return 'Match a permanent voice type and default actions';
    return role.brief;
  }
  switch (role.category) {
    case 'story':
      return 'Shape the story arc, theme and moral';
    case 'screenplay':
      return 'Draft short natural Bengali dialogue';
    case 'character':
      return 'Cast residents and add a new resident only if needed';
    case 'village':
      return 'Pick village locations and art notes for each scene';
    case 'voice':
      return 'Plan voices, music mood and simple sound effects';
    case 'lipsync':
      return 'Plan expressions, actions and lip sync hints';
    case 'camera':
      return 'Plan shots, camera angles and transitions';
    case 'editing':
      return 'Plan cuts, pacing and transitions';
    case 'qa':
      return 'Check spelling, culture rules and continuity';
    case 'publishing':
      return 'Suggest title and publishing notes';
    default:
      return role.brief;
  }
}

type EmitFn = (p: PlanRunProgress) => void;

function makeEmitter(roles: AgentRunRole[], onProgress?: EmitFn) {
  const logs: string[] = [];
  let modelUsed = '';
  const pushLog = (line: string) => {
    if (!line) return;
    if (logs[logs.length - 1] !== line) logs.push(line);
    if (logs.length > 60) logs.shift();
  };
  const emit = (phase: PlanRunProgress['phase'], message: string, extra: Partial<PlanRunProgress> = {}) => {
    onProgress?.({
      phase,
      message,
      roles: roles.map((r) => ({ ...r })),
      modelUsed: extra.modelUsed ?? (modelUsed || undefined),
      logs: [...logs],
      ...extra,
    });
  };
  return { emit, pushLog, logs, setModel: (m: string) => (modelUsed = m), getModel: () => modelUsed };
}

function poolStatusLogger(pushLog: (line: string) => void) {
  return (ev: LLMStatusEvent) => {
    if (ev.kind === 'switch' || ev.kind === 'limited' || ev.kind === 'dead' || ev.kind === 'wait' || ev.kind === 'error') pushLog(ev.message);
  };
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const n = Math.max(1, Math.min(limit, items.length));
  const workers = Array.from({ length: n }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

/* ------------------------------- Normalizers ------------------------------- */

const EMOTION_MAP: Record<string, string> = {
  happy: 'আনন্দিত',
  joy: 'আনন্দিত',
  joyful: 'আনন্দিত',
  sad: 'বিষণ্ণ',
  sadness: 'বিষণ্ণ',
  angry: 'রাগান্বিত',
  anger: 'রাগান্বিত',
  surprised: 'বিস্মিত',
  surprise: 'বিস্মিত',
  neutral: 'স্বাভাবিক',
  calm: 'শান্ত',
  worried: 'উদ্বিগ্ন',
  worry: 'উদ্বিগ্ন',
  hopeful: 'আশাবাদী',
  hope: 'আশাবাদী',
  warm: 'উষ্ণ',
  funny: 'হাস্যরসাত্মক',
  excited: 'উৎসাহী',
  grateful: 'কৃতজ্ঞ',
  shy: 'লাজুক',
  determined: 'দৃঢ়',
  love: 'ভালোবাসাপূর্ণ',
  loving: 'ভালোবাসাপূর্ণ',
  caring: 'যত্নশীল',
  curious: 'কৌতূহলী',
};

function mapEmotion(raw: unknown): string {
  const s = asText(raw).trim();
  if (!s) return 'স্বাভাবিক';
  const mapped = EMOTION_MAP[s.toLowerCase()];
  return correctBengali(mapped || s).slice(0, 40) || 'স্বাভাবিক';
}

const LOCATION_KEYWORDS: Record<string, string[]> = {
  'tin-house': ['টিন', 'tin', 'ছাদ', 'roof', 'বৃষ্টি', 'rain', 'উঠান', 'courtyard', 'বারান্দা', 'house'],
  'mud-house': ['মাটি', 'মাটির', 'mud', 'খড়', 'thatched', 'কুঁড়েঘর', 'কাঁচা'],
  'tube-well': ['নলকূপ', 'tube well', 'tubewell', 'pump', 'কলসি', 'পানি তোলে'],
  pond: ['পুকুর', 'pond', 'ঘাট', 'ghat', 'হাঁস', 'duck', 'মাছ', 'fish'],
  'paddy-field': ['ধান', 'paddy', 'ক্ষেত', 'মাঠ', 'field', 'farm', 'কৃষক', 'ফসল', 'monsoon', 'বর্ষা'],
  bazaar: ['বাজার', 'bazaar', 'market', 'দোকান', 'কেনাকাটা'],
  'tea-stall': ['চায়ের', 'চা ', 'tea', 'কেটলি', 'stall'],
  school: ['স্কুল', 'school', 'ক্লাস', 'class', 'শিক্ষক', 'পড়া', 'student'],
  mosque: ['মসজিদ', 'mosque', 'নামাজ', 'namaz', 'ঈদ', 'eid', 'ইমাম', 'মুয়াজ্জিন'],
  'brick-road': ['ইট', 'brick', 'রাস্তা', 'road', 'পথ', 'রিকশা'],
  trees: ['গাছ', 'tree', 'বাঁশ', 'bamboo', 'আমগাছ', 'mango', 'বাগান', 'grove', 'জঙ্গল'],
};

function resolveLocation(rawId: unknown, rawLocation: unknown, sceneText: string, index: number) {
  const id = asText(rawId).trim().toLowerCase();
  const direct = VILLAGE_LOCATIONS.find((l) => l.id === id);
  if (direct) return direct;
  const name = asText(rawLocation).trim();
  if (name) {
    const low = name.toLowerCase();
    const byName = VILLAGE_LOCATIONS.find((l) => name.includes(l.nameBn) || l.nameBn.includes(name) || low.includes(l.name.toLowerCase()) || l.id === low);
    if (byName) return byName;
    for (const l of VILLAGE_LOCATIONS) {
      if (LOCATION_KEYWORDS[l.id]?.some((k) => low.includes(k.toLowerCase()))) return l;
    }
  }
  const hay = `${name} ${sceneText}`.toLowerCase();
  let best: { loc: (typeof VILLAGE_LOCATIONS)[number]; score: number } | null = null;
  for (const l of VILLAGE_LOCATIONS) {
    let score = 0;
    for (const k of LOCATION_KEYWORDS[l.id] || []) if (hay.includes(k.toLowerCase())) score += k.length > 4 ? 2 : 1;
    if (score > 0 && (!best || score > best.score)) best = { loc: l, score };
  }
  return best?.loc ?? VILLAGE_LOCATIONS[index % VILLAGE_LOCATIONS.length];
}

const NARRATOR_RE = /^(narrator|voiceover|voice over|বর্ণনাকারী|ভয়েসওভার|গল্পকথক|n\/a|none|সবাই|সকল|\s*)$/i;
const GENERIC_SPEAKER_RE =
  /^(মা|বাবা|দাদু|দাদি|দাদী|নানি|নানু|নাতি|নাতনি|ভাই|বোন|বউ|স্বামী|ছেলে|মেয়ে|শিশু|বৃদ্ধ|বৃদ্ধা|শিক্ষক|শিক্ষিকা|কৃষক|জেলে|দোকানদার|প্রতিবেশী|বন্ধু|মানুষ|গ্রামের মানুষ|গ্রামবাসী|সবাই|child|mother|father|boy|girl|man|woman|teacher|farmer|narrator|voiceover|villager)$/i;

function isNarrator(s: string) {
  return NARRATOR_RE.test(String(s || '').trim());
}

function isGenericSpeaker(s: string) {
  return GENERIC_SPEAKER_RE.test(String(s || '').trim()) || isNarrator(s);
}

interface NormalizeOptions {
  modelUsed: string;
  notes: string[];
  source: ScenePlan['source'];
  coordinatorNote: string;
  sceneCount?: number;
}

function normalizePlan(rawInput: Record<string, unknown>, input: GeneratePlanInput, roles: AgentRunRole[], opts: NormalizeOptions): ScenePlan {
  const raw = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const rawScenes = Array.isArray(raw.scenes) ? (raw.scenes as unknown[]).filter((s) => s && typeof s === 'object') : [];
  if (!rawScenes.length) throw new Error('The answer did not contain any scenes.');

  const explicitNew = new Map<string, Record<string, unknown>>();
  const collectNew = (list: unknown) => {
    if (Array.isArray(list)) {
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const o = item as Record<string, unknown>;
        const name = asText(o.name).trim();
        if (name) explicitNew.set(name.toLowerCase(), o);
      }
    }
  };
  collectNew(raw.newCharacters);
  for (const s of rawScenes as Record<string, unknown>[]) collectNew(s.newCharacters);

  const createdIds: string[] = [];
  const residentIdByName = new Map<string, string>();
  const resolvePerson = (rawName: unknown, hint?: Record<string, unknown>): Resident | null => {
    const name = correctBengali(asText(rawName).trim()).slice(0, 60);
    if (!name || isNarrator(name)) return null;
    if (isGenericSpeaker(name)) return null;
    const existing = findResidentByName(name);
    if (existing) {
      residentIdByName.set(name.toLowerCase(), existing.id);
      return existing;
    }
    const knownHint = hint || explicitNew.get(name.toLowerCase());
    const hintGender = knownHint?.gender === 'female' || knownHint?.gender === 'male' ? (knownHint.gender as 'female' | 'male') : undefined;
    const homeId = asText(knownHint?.homeId).trim();
    const created = ensureResidentForName(
      name,
      {
        name,
        age: Number(knownHint?.age) || undefined,
        gender: hintGender,
        role: asText(knownHint?.role).trim() || undefined,
        personality: asStringArray(knownHint?.personality),
        homeId: VILLAGE_LOCATIONS.some((l) => l.id === homeId) ? homeId : undefined,
      },
      'agent',
    );
    if (!createdIds.includes(created.id) && !created.permanent) {
      // Only list residents created during this run (not ones that existed before as custom).
      const existedBefore = residentIdByName.has(created.id);
      if (!existedBefore) createdIds.push(created.id);
    }
    residentIdByName.set(name.toLowerCase(), created.id);
    return created;
  };

  const scenes: PlanScene[] = rawScenes.slice(0, 12).map((rawScene, i) => {
    const rs = rawScene as Record<string, unknown>;
    const rawLoc = asText(rs.location).trim();
    const combined = `${rawLoc} ${asText(rs.title)} ${asText(rs.summary || rs.description)} ${asText(rs.narration)} ${asText(rs.dialogue)}`;
    const loc = resolveLocation(rs.locationId, rawLoc, combined, i);
    const title = correctTitle(asText(rs.title) || `${loc.nameBn}-এ একটি দৃশ্য`).slice(0, 90) || `${loc.nameBn}-এ একটি দৃশ্য`;
    const sceneEmotion = mapEmotion(rs.emotion || rs.mood || 'স্বাভাবিক');

    const charIds: string[] = [];
    const charNames: string[] = [];
    const addChar = (person: Resident | null) => {
      if (!person) return;
      if (!charIds.includes(person.id)) charIds.push(person.id);
      if (!charNames.includes(person.name)) charNames.push(person.name);
    };
    const rawChars = Array.isArray(rs.characters) ? (rs.characters as unknown[]) : asStringArray(rs.characters);
    const newHere: string[] = [];
    for (const c of rawChars) {
      const cObj = c && typeof c === 'object' ? (c as Record<string, unknown>) : null;
      const cName = cObj ? asText(cObj.name) : asText(c);
      const person = resolvePerson(cName, cObj || undefined);
      addChar(person);
      if (person && explicitNew.has(correctBengali(cName).toLowerCase())) newHere.push(person.name);
    }

    const rawDialogue = Array.isArray(rs.dialogue) ? (rs.dialogue as unknown[]) : rs.dialogue ? [rs.dialogue] : [];
    const dialogue: DialogueLine[] = [];
    const fallbackSpeaker = charNames[0] || asText(rs.speaker) || 'গ্রামের মানুষ';
    for (const item of rawDialogue.slice(0, 4)) {
      if (typeof item === 'string') {
        const text = correctBengali(item).trim();
        if (text) dialogue.push({ speaker: isGenericSpeaker(fallbackSpeaker) ? fallbackSpeaker : correctBengali(fallbackSpeaker), text: text.slice(0, 220), emotion: sceneEmotion, action: pickLineAction(text, dialogue.length, sceneEmotion) });
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const d = item as Record<string, unknown>;
      const text = correctBengali(asText(d.text || d.line || d.dialogue)).trim();
      if (!text) continue;
      let speaker = correctBengali(asText(d.speaker || d.character || d.name).trim()) || fallbackSpeaker;
      const person = resolvePerson(speaker);
      if (person) {
        addChar(person);
        speaker = person.name;
      } else if (isGenericSpeaker(speaker) && charNames.length) {
        const castMatch = loadWorld().residents.find((r) => r.id === charIds[0]);
        if (castMatch) speaker = castMatch.name;
      }
      const lineEmotion = mapEmotion(d.emotion || sceneEmotion);
      const rawAction = correctBengali(asText(d.action || d.act || d.motion || d.gesture).trim());
      dialogue.push({
        speaker: speaker.slice(0, 60),
        characterId: person?.id || (charIds.length ? charIds[0] : undefined),
        text: text.slice(0, 220),
        emotion: lineEmotion,
        action: normalizeAction(rawAction) ? rawAction : pickLineAction(text, dialogue.length, lineEmotion),
      });
    }

    if (!charIds.length) {
      // Make sure every scene has at least one resident from the persistent world.
      const world = loadWorld();
      const fallbackResident = world.residents[i % Math.max(1, world.residents.length)];
      if (fallbackResident) addChar(fallbackResident);
    }

    const actionsRaw = [...asStringArray(rs.actions), asText(rs.action)].filter(Boolean);
    let actions = actionsRaw.map((a) => correctBengali(a).trim()).filter(Boolean).slice(0, 5);
    if (!actions.length) {
      const firstResident = loadWorld().residents.find((r) => r.id === charIds[0]);
      actions = (firstResident?.defaultActions || ['হাঁটে', 'কথা বলে']).slice(0, 3);
    }

    const summary = correctBengali(asText(rs.summary || rs.description || rs.narration || dialogue[0]?.text || 'গ্রামের ছোট্ট একটি দৃশ্য')).slice(0, 400);
    const narration = correctBengali(asText(rs.narration)).slice(0, 300);
    const rawDur = Number(rs.duration);
    const duration = Number.isFinite(rawDur) && rawDur > 1 ? Math.max(3, Math.min(20, rawDur)) : 9;
    if (newHere.length) {
      (rs as Record<string, unknown>).__newHere = newHere;
    }
    const sceneNewDrafts = explicitNew.size
      ? [...explicitNew.values()]
          .map((n) => ({ name: asText(n.name), age: Number(n.age) || undefined, gender: n.gender === 'female' || n.gender === 'male' ? (n.gender as 'female' | 'male') : undefined, role: asText(n.role) || undefined, personality: asStringArray(n.personality), reason: asText(n.reason) || undefined }))
          .filter((n) => newHere.includes(correctBengali(n.name)))
      : undefined;
    return {
      id: uid('scene'),
      index: i + 1,
      title,
      start: 0,
      duration,
      locationId: loc.id,
      locationName: loc.name,
      locationNameBn: loc.nameBn,
      summary,
      narration,
      dialogue,
      characterIds: charIds,
      characterNames: charNames,
      emotion: sceneEmotion,
      actions,
      shot: correctBengali(asText(rs.shot) || 'মাঝারি শট').slice(0, 50),
      camera: correctBengali(asText(rs.camera) || 'সামনের কোণ').slice(0, 50),
      backgroundPrompt: `${VILLAGE_STYLE.background_en}, ${loc.promptEn}`,
      style: VILLAGE_STYLE.id,
      ...(sceneNewDrafts && sceneNewDrafts.length ? { newResidents: sceneNewDrafts } : {}),
    };
  });

  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    scenes[i].index = i + 1;
    scenes[i].start = round2(cursor);
    scenes[i].duration = round2(scenes[i].duration);
    cursor += scenes[i].duration;
  }

  const world = loadWorld();
  const allCharIds = [...new Set(scenes.flatMap((s) => s.characterIds))];
  const allCharNames = allCharIds.map((id) => world.residents.find((r) => r.id === id)?.name).filter((n): n is string => !!n);
  for (const s of scenes) {
    for (const n of s.characterNames) if (!allCharNames.includes(n)) allCharNames.push(n);
  }
  const allLocIds = [...new Set(scenes.map((s) => s.locationId))];
  const allLocNames = [...new Set(scenes.map((s) => s.locationNameBn))];
  const totalDuration = round2(cursor);
  const notes = [...opts.notes];
  if (input.reference?.note) notes.push(input.reference.note);
  return {
    id: uid('plan'),
    projectId: input.projectId,
    projectName: input.projectName,
    title: correctTitle(asText(raw.title || raw.titleBn) || 'গ্রামের ছোট্ট গল্প').slice(0, 100) || 'গ্রামের ছোট্ট গল্প',
    logline: correctBengali(asText(raw.logline || raw.summary || raw.description || scenes[0]?.summary || '')).slice(0, 400),
    moral: correctBengali(asText(raw.moral || raw.lesson || 'ভালোবাসা আর একতার মধ্যেই আসল সুখ।')).slice(0, 240),
    style: VILLAGE_STYLE.id,
    styleName: VILLAGE_STYLE.name,
    styleNameBn: VILLAGE_STYLE.nameBn,
    sourceModule: input.module,
    sourceInstruction: input.instruction,
    source: opts.source,
    language: 'bn',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    totalDuration,
    scenes,
    characterIds: allCharIds,
    characterNames: allCharNames,
    locationIds: allLocIds,
    locationNames: allLocNames,
    agentsUsed: roles,
    coordinatorNote: opts.coordinatorNote,
    modelUsed: opts.modelUsed,
    notes,
    ...(createdIds.length ? { newResidentIds: createdIds } : {}),
    ...(input.reference ? { reference: input.reference } : {}),
  };
}

/* ------------------------------ Local fallback ------------------------------ */

function defaultCast(): Resident[] {
  const world = loadWorld();
  const firstFamily = world.residents.slice(0, 4);
  return firstFamily.length ? firstFamily : world.residents.slice(0, 4);
}

function castForInstruction(instruction: string): Resident[] {
  const world = loadWorld();
  const mentioned = world.residents.filter((r) => {
    const first = r.name.split(' ')[0];
    return instruction.includes(r.name) || (first.length >= 3 && instruction.includes(first));
  });
  const out: Resident[] = [];
  const add = (r?: Resident) => {
    if (r && !out.some((x) => x.id === r.id)) out.push(r);
  };
  mentioned.forEach(add);
  defaultCast().forEach(add);
  // Add a neighbour from another family so scenes can vary.
  add(world.residents[4]);
  return out.slice(0, 6);
}

function deriveLocalTitle(instruction: string): string {
  const cleaned = String(instruction || '')
    .replace(/(make|create|build|generate|please|a|an|the|video|story|scene plan|storyboard|about|on|for|একটি|একটা|ভিডিও|গল্প|দৃশ্য|পরিকল্পনা|বানাও|তৈরি|করো|করুন|চাই|নিয়ে|সম্পর্কে)/gi, ' ')
    .replace(/[^\u0980-\u09FFA-Za-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter(Boolean).slice(0, 5).join(' ');
  return correctTitle(words || 'গ্রামের ছোট্ট গল্প').slice(0, 80) || 'গ্রামের ছোট্ট গল্প';
}

/**
 * Pick a fitting full-body action for one dialogue line. A real keyword in the line wins
 * (cook, eat, wave, walk, cry ...), otherwise the mood and line position pick a lively action.
 */
export function pickLineAction(text: string, index = 0, emotion = ''): string {
  const t = String(text || '');
  const rules: [RegExp, string][] = [
    [/রান্না|তরকারি|উনুন|হাঁড়ি|রান্নাঘর/, 'রান্না করে'],
    [/খাও|খাবার|ভাত|লুচি|মিষ্টি|পিঠা|খেতে/, 'খায়'],
    [/চা|পানি|পান কর|গ্লাস/, 'চা পান করে'],
    [/চাষ|ধান|মাটি|কোদাল|ফসল|বাগান/, 'চাষের কাজ করে'],
    [/বহন|ভার|কাঁধে|মাথায় নিয়ে|বাজার থেকে/, 'মাথায় করে বহন করে'],
    [/কাঁদ|কষ্ট|দুঃখ/, 'কাঁদে'],
    [/হাস|আনন্দ|খুশি/, 'হাসে'],
    [/ঘুম|বিশ্রাম/, 'ঘুমায়'],
    [/দৌড়/, 'দৌড়ায়'],
    [/হেঁটে|হাঁট|চলো|যাই|আসো/, 'হাঁটে'],
    [/বসো|বসে|বোস/, 'বসে পড়ে'],
    [/দাঁড়া|উঠে/, 'দাঁড়িয়ে ওঠে'],
    [/লাফ/, 'লাফ দেয়'],
    [/ডাক|স্বাগত|বিদায়|আসসালামু|এসো/, 'হাত নেড়ে ডাকে'],
    [/এদিক|ওদিক|দেখো|তাকাও/, 'মাথা ঘোরায়'],
    [/কাজ|সাহায্য|করো/, 'কাজ করে'],
    [/ভয়|আতঙ্ক/, 'হাত নাড়ে'],
  ];
  for (const [re, act] of rules) if (re.test(t)) return act;
  const e = String(emotion || '');
  if (/রাগ|বিরক্ত|angry/.test(e)) return 'হাত নাড়ে';
  if (/দুঃখ|বিষণ্ন|উদ্বিগ্ন|sad/.test(e)) return 'হাত নাড়ে';
  if (/আনন্দ|খুশি|হাসি|happy/.test(e)) return 'হাসে';
  if (/ভয়|scared/.test(e)) return 'হাঁটে';
  const fallback = ['হাত নাড়ে', 'হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মাথা ঘোরায়', 'হাসে'];
  return fallback[index % fallback.length];
}

/** Prompt text that tells the storyboard agents about the action library. */
export const ACTION_PROMPT_LINE =
  'Every dialogue line must also have an "action" (full-body motion while speaking) chosen from: ' +
  ACTION_LIBRARY.map((a) => `${a.bn} (${a.en})`).join(', ') +
  '. Pick an action that fits the words and the mood, e.g. wave when greeting, cook at the stove, eat while tasting food, carry a basket, sit down to rest, cry when sad, laugh when happy.';

const LOCAL_BEATS = [
  { title: 'শুরুর সকাল', narration: 'সকালের নরম রোদে গ্রামের ছোট্ট একটি ঘটনা শুরু হলো।', emotion: 'উষ্ণ' },
  { title: 'ছোট্ট সমস্যা', narration: 'পরিবারের সবার মনে ছোট্ট একটা চিন্তা নেমে এলো।', emotion: 'উদ্বিগ্ন' },
  { title: 'খোঁজের পথ', narration: 'সবাই মিলে সমস্যার সমাধান খুঁজতে বের হলো।', emotion: 'কৌতূহলী' },
  { title: 'সবার চেষ্টা', narration: 'ছোট ছোট চেষ্টা মিলে বড় একটা পরিবর্তন এলো।', emotion: 'আশাবাদী' },
  { title: 'ভালোবাসার মোড়', narration: 'একটু ভুল বোঝাবুঝি হলেও ভালোবাসা সবাইকে কাছে টেনে আনল।', emotion: 'আবেগপূর্ণ' },
  { title: 'শিক্ষার শেষ', narration: 'গ্রামের মানুষ একসাথে হাসল, আর মন ভালো হয়ে গেল।', emotion: 'আনন্দিত' },
];

function makeLocalRawScene(ctx: PlanContext, index: number, cast: Resident[], instruction: string): Record<string, unknown> {
  const beat = LOCAL_BEATS[index % LOCAL_BEATS.length];
  const loc = resolveLocation('', '', `${instruction} ${beat.narration}`, index);
  const speakerA = cast[index % cast.length] || defaultCast()[0];
  const speakerB = cast[(index + 1) % cast.length] || speakerA;
  const speakerC = cast[(index + 2) % cast.length] || speakerA;
  const linesByBeat = [
    [`${speakerA?.name || 'রহিম'}: আজ সকাল থেকেই মনে হচ্ছে, আজ কিছু একটা ভালো হবে।`],
    [`${speakerB?.name || 'আয়েশা'}: চিন্তা করো না, আমরা সবাই মিলে দেখি কী করা যায়।`],
    [`${speakerC?.name || 'জসিম'}: চলো, প্রথমে খোঁজ নিই কোথায় সমস্যাটা হয়েছে।`],
    [`${speakerA?.name || 'রহিম'}: দেখো, ছোট্ট একটা সাহায্যেও কাজ অনেক সহজ হয়ে যায়।`],
    [`${speakerB?.name || 'আয়েশা'}: ভুল বোঝাবুঝি হলে ক্ষমা করে দিলে মন হালকা হয়।`],
    [`${speakerC?.name || 'জসিম'}: আজকের দিনটা আমাদের সবাইকে অনেক কিছু শিখিয়ে গেল।`],
  ];
  const beatLines = linesByBeat[index % linesByBeat.length];
  // Full-body actions chosen with each local-draft line (greeting wave, walking, working, laughing ...).
  const beatActions = ['হাত নেড়ে ডাকে', 'হাঁটে', 'চাষের কাজ করে', 'রান্না করে', 'বসে', 'হাসে'];
  const dialogue = [
    ...beatLines.map((line, li) => {
      const [speaker, ...rest] = line.split(': ');
      const text = rest.join(': ');
      return { speaker, text, emotion: beat.emotion, action: beatActions[(index + li) % beatActions.length] };
    }),
    { speaker: speakerB?.name || 'আয়েশা', text: 'আসসালামু আলাইকুম, সবাই ভালো আছেন তো?', emotion: 'উষ্ণ', action: 'হাত নেড়ে ডাকে' },
  ];
  const title = beat.title;
  return {
    title,
    locationId: loc.id,
    duration: 9,
    summary: beat.narration,
    narration: beat.narration,
    dialogue,
    characters: [speakerA?.name, speakerB?.name, speakerC?.name].filter(Boolean),
    emotion: beat.emotion,
    actions: (speakerA?.defaultActions || ['হাঁটে', 'কথা বলে', 'হাত নাড়ে']).slice(0, 3),
    shot: index % 3 === 0 ? 'মাঝারি শট' : index % 3 === 1 ? 'কাছের শট' : 'দুইজনের শট',
    camera: 'সামনের কোণ',
  };
}

function localRawPlan(ctx: PlanContext & { cast?: Resident[] }): Record<string, unknown> {
  const cast = ctx.cast && ctx.cast.length ? ctx.cast : castForInstruction(ctx.instruction);
  const count = Math.max(2, Math.min(12, ctx.sceneCount));
  const scenes = Array.from({ length: count }, (_, i) => makeLocalRawScene(ctx, i, cast, ctx.instruction));
  const title = deriveLocalTitle(ctx.instruction);
  return {
    title,
    logline: `${title} — গ্রামের একটি পরিবারের ছোট্ট গল্প, শেষে একটি নরম নৈতিক শিক্ষা।`,
    moral: correctBengali('ভালোবাসা, ধৈর্য আর একতা দিয়ে যেকোনো সমস্যার সমাধান হয়।'),
    scenes,
  };
}

function localMergeFromFragments(
  roles: AgentRole[],
  fragments: (Record<string, unknown> | null)[],
  ctx: PlanContext,
): Record<string, unknown> {
  const base = localRawPlan(ctx);
  const baseScenes = base.scenes as Record<string, unknown>[];
  const all: Record<string, unknown>[] = fragments.filter((f): f is Record<string, unknown> => !!f && typeof f === 'object');
  const story = all.find((f) => f.storyBeats || f.logline || f.title || f.moral);
  const screenplay = all.find((f) => Array.isArray(f.keyLines) || typeof f.dialogueNotes === 'string');
  const character = all.find((f) => Array.isArray(f.cast) || Array.isArray(f.newCharacters));
  const village = all.find((f) => Array.isArray(f.locations));
  const lipsync = all.find((f) => Array.isArray(f.performanceNotes));
  const camera = all.find((f) => Array.isArray(f.shotPlan));
  if (story) {
    if (asText(story.title)) base.title = asText(story.title);
    if (asText(story.logline)) base.logline = asText(story.logline);
    if (asText(story.moral)) base.moral = asText(story.moral);
  }
  const beats = asStringArray(story?.storyBeats);
  const locs = Array.isArray(village?.locations) ? (village!.locations as Record<string, unknown>[]) : [];
  const keyLines = Array.isArray(screenplay?.keyLines) ? (screenplay!.keyLines as Record<string, unknown>[]) : [];
  const castList = Array.isArray(character?.cast) ? (character!.cast as unknown[]).map((c) => (c && typeof c === 'object' ? asText((c as Record<string, unknown>).name) : asText(c))).filter(Boolean) : [];
  const newChars = Array.isArray(character?.newCharacters) ? (character!.newCharacters as Record<string, unknown>[]) : [];
  const perf = Array.isArray(lipsync?.performanceNotes) ? (lipsync!.performanceNotes as Record<string, unknown>[]) : [];
  const shots = Array.isArray(camera?.shotPlan) ? (camera!.shotPlan as Record<string, unknown>[]) : [];
  const clampScenes = baseScenes.slice(0, Math.max(2, Math.min(12, beats.length || baseScenes.length)));
  clampScenes.forEach((scene, i) => {
    if (beats[i]) {
      scene.title = baseScenes[i] ? LOCAL_BEATS[i % LOCAL_BEATS.length].title : scene.title;
      scene.summary = beats[i];
      scene.narration = beats[i];
    }
    const locRaw = locs[i];
    if (locRaw) {
      const loc = resolveLocation(locRaw.id, locRaw.why || locRaw.name, '', i);
      scene.locationId = loc.id;
    }
    if (castList.length) {
      const names = [castList[i % castList.length], castList[(i + 1) % castList.length], castList[(i + 2) % castList.length]].filter(Boolean);
      scene.characters = [...new Set(names)];
    }
    const sceneLines = keyLines.filter((_, idx) => idx % Math.max(1, clampScenes.length) === i).slice(0, 2);
    if (sceneLines.length) {
      scene.dialogue = sceneLines.map((l, li) => {
        const lineEmotion = correctBengali(asText(l.emotion) || 'উষ্ণ');
        const rawAction = correctBengali(asText(l.action || '').trim());
        const text = correctBengali(asText(l.text));
        return { speaker: asText(l.speaker), text: asText(l.text), emotion: lineEmotion, action: normalizeAction(rawAction) ? rawAction : pickLineAction(text, li, lineEmotion) };
      });
      if (sceneLines[0] && asText(sceneLines[0].speaker) && !asStringArray(scene.characters).includes(asText(sceneLines[0].speaker))) {
        (scene.characters as string[]).push(asText(sceneLines[0].speaker));
      }
    }
    const p = perf[i];
    if (p) {
      if (asText(p.emotion)) scene.emotion = asText(p.emotion);
      const acts = asStringArray(p.actions);
      if (acts.length) scene.actions = acts;
    }
    const sh = shots[i];
    if (sh) {
      if (asText(sh.shot)) scene.shot = asText(sh.shot);
      if (asText(sh.camera)) scene.camera = asText(sh.camera);
    }
  });
  return { ...base, scenes: clampScenes, newCharacters: newChars };
}

/** Explicit local draft (no AI). Used only when the user clicks the fallback button. */
export function makeLocalPlan(input: GeneratePlanInput): ScenePlan {
  const ctx: PlanContext & { cast?: Resident[] } = {
    module: input.module,
    instruction: input.instruction,
    sceneCount: input.timings?.length ? input.timings.length : sceneCountForInstruction(input.instruction, typeof input.sceneCount === 'number' ? input.sceneCount : 6),
    timings: input.timings,
  };
  const { roles, coordinatorNote } = selectRoles(input.instruction, 'scene-plan', 4);
  const runRoles: AgentRunRole[] = roles.map((r) => ({
    roleId: r.id,
    name: r.name,
    nameBn: r.nameBn,
    category: r.category,
    task: taskLabel(r, 'scene-plan'),
    status: 'fallback',
    note: 'Local draft used instead of an AI model.',
  }));
  const raw = localRawPlan(ctx);
  let plan = normalizePlan(raw, input, runRoles, {
    modelUsed: 'Local draft planner (no AI model)',
    notes: ['This is a local draft plan made without AI. Start the free pool for a full agent run.'],
    source: 'local-draft',
    coordinatorNote: `Local planner used. ${coordinatorNote}`,
  });
  if (input.timings?.length) plan = applyTimings(plan, input.timings, input, runRoles);
  plan.source = 'local-draft';
  return plan;
}

function applyTimings(plan: ScenePlan, timings: NonNullable<GeneratePlanInput['timings']>, input: GeneratePlanInput, roles: AgentRunRole[]): ScenePlan {
  const ctx: PlanContext = {
    module: input.module,
    instruction: input.instruction,
    sceneCount: timings.length,
    timings,
  };
  const cast = plan.characterIds
    .map((id) => loadWorld().residents.find((r) => r.id === id))
    .filter((r): r is Resident => !!r);
  const scenes: PlanScene[] = [];
  for (let i = 0; i < timings.length; i++) {
    const t = timings[i];
    const base = plan.scenes[i];
    if (base) {
      scenes.push({ ...base, index: i + 1, start: round2(t.start), duration: round2(Math.max(0.5, t.duration)) });
    } else {
      // Not enough agent scenes for the detected cuts: fill remaining beats locally.
      const rawScene = makeLocalRawScene(ctx, i, cast.length ? cast : defaultCast(), input.instruction);
      const one = normalizePlan(
        { title: plan.title, logline: plan.logline, moral: plan.moral, scenes: [rawScene] },
        input,
        roles,
        { modelUsed: plan.modelUsed, notes: [], source: plan.source, coordinatorNote: plan.coordinatorNote, sceneCount: 1 },
      );
      scenes.push({ ...one.scenes[0], index: i + 1, start: round2(t.start), duration: round2(Math.max(0.5, t.duration)) });
    }
  }
  const world = loadWorld();
  const charIds = [...new Set(scenes.flatMap((s) => s.characterIds))];
  const charNames = charIds.map((id) => world.residents.find((r) => r.id === id)?.name).filter((n): n is string => !!n);
  return {
    ...plan,
    scenes,
    totalDuration: round2(scenes.reduce((sum, s) => sum + s.duration, 0)),
    characterIds: charIds,
    characterNames: charNames,
    locationIds: [...new Set(scenes.map((s) => s.locationId))],
    locationNames: [...new Set(scenes.map((s) => s.locationNameBn))],
  };
}

/* ----------------------------- Scene plan run ------------------------------ */

export interface GeneratePlanInput {
  module: ScenePlan['sourceModule'];
  instruction: string;
  sceneCount?: number | 'auto';
  projectId: string;
  projectName: string;
  reference?: ScenePlan['reference'];
  timings?: { start: number; duration: number; colorNote?: string }[];
  source?: ScenePlan['source'];
  maxRoles?: number;
  concurrency?: number;
  onProgress?: (p: PlanRunProgress) => void;
  signal?: AbortSignal;
}

export async function generateScenePlan(input: GeneratePlanInput): Promise<ScenePlan> {
  const instruction = String(input.instruction || '').trim();
  if (!instruction) throw new Error('Please write an instruction first.');
  const signal = input.signal;
  const baseCount = typeof input.sceneCount === 'number' ? input.sceneCount : 6;
  const sceneCount = input.timings?.length ? input.timings.length : sceneCountForInstruction(instruction, baseCount);
  const ctx: PlanContext = { module: input.module, instruction, sceneCount, timings: input.timings };
  const roster = buildRosterText();
  const locs = locationLine();
  const { roles, coordinatorNote } = selectRoles(`${instruction} ${timingText(input.timings)}`, 'scene-plan', input.maxRoles ?? 5);
  const roleRuns = makeRoles(roles, 'scene-plan');
  const { emit, pushLog, setModel, getModel } = makeEmitter(roleRuns, input.onProgress);
  emit('coordinating', `Coordinator is reading your instruction and choosing roles…`);
  await new Promise((r) => setTimeout(r, 120));
  emit('running', coordinatorNote);

  const fragments: (Record<string, unknown> | null)[] = [];
  const errors: string[] = [];
  const modelLabels = new Set<string>();

  await mapLimit(
    roles.map((_, idx) => idx),
    Math.max(1, Math.min(input.concurrency ?? 2, roles.length)),
    async (idx) => {
      const role = roles[idx];
      roleRuns[idx].status = 'running';
      emit('running', `${role.name} is working: ${roleRuns[idx].task}`);
      try {
        const out = await askLLM({
          system: AGENT_SYSTEM,
          user: roleUserPrompt(role, ctx, roster, locs),
          temperature: 0.65,
          maxTokens: 1000,
          perAttemptMs: 8500,
          deadlineMs: 28000,
          maxRounds: 2,
          backoffMs: [1200, 2500],
          signal,
          onStatus: poolStatusLogger(pushLog),
        });
        const parsed = unwrapJson(extractJson(out.text));
        fragments[idx] = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { value: parsed };
        roleRuns[idx].status = 'done';
        roleRuns[idx].model = out.by;
        roleRuns[idx].ms = out.ms;
        modelLabels.add(out.by);
        setModel(out.by);
        pushLog(`${role.name} finished with ${out.by} in ${(out.ms / 1000).toFixed(1)}s.`);
        emit('running', `${role.name} finished.`);
      } catch (err) {
        if (err instanceof CancelledError) throw err;
        roleRuns[idx].status = 'fallback';
        roleRuns[idx].note = err instanceof AllModelsFailedError ? 'All models were busy. Local fallback will cover this role.' : `Step failed: ${err instanceof Error ? err.message : String(err)}`;
        errors.push(`${role.name}: ${err instanceof Error ? err.message : String(err)}`);
        pushLog(`${role.name} could not get a model. The job continues with the other roles.`);
        emit('running', `${role.name} moved to local fallback. Other roles keep working.`);
      }
    },
  );
  if (signal?.aborted) throw new CancelledError();

  const okCount = fragments.filter(Boolean).length;
  if (okCount === 0) {
    emit('error', 'All agent steps failed.', { error: HONEST_ALL_FAILED_BN, honestBn: HONEST_ALL_FAILED_BN });
    throw new AllModelsFailedError(0, errors);
  }

  // Merge the findings into one plan.
  emit('merging', 'Coordinator is merging the role findings into one scene plan…');
  const notes: string[] = [];
  if (okCount < roles.length) notes.push(`${roles.length - okCount} of ${roles.length} role steps used a local fallback because the free models were busy. The job still finished.`);
  let raw: Record<string, unknown> | null = null;
  const findings = roles
    .map((role, i) => ({ role: role.name, category: role.category, findings: fragments[i] }))
    .filter((x): x is { role: string; category: string; findings: Record<string, unknown> } => !!x.findings);
  try {
    const merged = await askLLM({
      system: AGENT_SYSTEM,
      user: mergeUserPrompt(ctx, findings, roster, locs),
      temperature: 0.6,
      maxTokens: 3200,
      perAttemptMs: 15000,
      deadlineMs: 45000,
      maxRounds: 2,
      backoffMs: [1500, 3000],
      signal,
      onStatus: poolStatusLogger(pushLog),
    });
    const parsed = unwrapJson(extractJson(merged.text));
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).scenes) && ((parsed as Record<string, unknown>).scenes as unknown[]).length) {
      raw = parsed as Record<string, unknown>;
      modelLabels.add(merged.by);
      setModel(merged.by);
      pushLog(`Merge finished with ${merged.by}.`);
    } else {
      pushLog('The merged answer was not a valid scene plan. Merging the role findings locally.');
    }
  } catch (err) {
    if (err instanceof CancelledError) throw err;
    pushLog('Merge models were busy. Merging the role findings locally instead.');
  }
  if (!raw) {
    raw = localMergeFromFragments(roles, fragments, ctx);
    notes.push('The final merge used a local fallback because the merge models were busy. Your roles and story plan are still saved.');
  }

  const source = input.source ?? (input.module === 'video-to-video' ? (input.reference?.analyzed ? 'video-analysis' : 'video-url') : 'agents');
  emit('saving', 'Validating Bengali text and saving the scene plan…');
  let plan = normalizePlan(raw, input, roleRuns, {
    modelUsed: modelLabels.size ? [...modelLabels].join(' · ') : 'Local fallback merge',
    notes,
    source,
    coordinatorNote,
    sceneCount,
  });
  if (input.timings?.length) plan = applyTimings(plan, input.timings, input, roleRuns);
  if (input.reference?.note && !plan.notes.includes(input.reference.note)) plan.notes.push(input.reference.note);
  emit('done', `Scene plan ready: ${plan.scenes.length} scenes, ${plan.totalDuration.toFixed(1)}s.`, { modelUsed: getModel() || plan.modelUsed });
  return plan;
}

/* --------------------------- Text to character ----------------------------- */

export interface CharacterAgentResult {
  draft: CharacterDraft;
  roles: AgentRunRole[];
  modelUsed: string;
  notes: string[];
}

const VOICE_PRESETS: CharacterDraft['voicePresetId'][] = ['meye', 'chele', 'baccha', 'buro', 'gram-golpo'];

function guessGender(text: string, name: string): 'female' | 'male' {
  const s = `${text} ${name}`;
  if (/মহিলা|মেয়ে|নারী|হিজাব|বউ|মা|দিদি|আপা|female|woman|girl|mother|she\b/i.test(s)) return 'female';
  return 'male';
}

function guessHome(text: string): string | undefined {
  const found = LOCATION_KEYWORDS;
  let best: { id: string; score: number } | null = null;
  for (const [id, kws] of Object.entries(found)) {
    let score = 0;
    for (const k of kws) if (text.toLowerCase().includes(k.toLowerCase())) score++;
    if (score > 0 && (!best || score > best.score)) best = { id, score };
  }
  return best?.id;
}

function extractNameFromText(text: string): string {
  const s = String(text || '');
  const bn = s.match(/(?:নাম(?:ে)?|নামের)\s*([\u0980-\u09FF]+(?:\s+[\u0980-\u09FF]+)?)/);
  if (bn) return bn[1].trim();
  const en = s.match(/(?:named|called|name is)\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)?)/i);
  if (en) return en[1].trim();
  const quoted = s.match(/[“"']([^"”']{2,30})[”"']/);
  if (quoted && /^[\u0980-\u09FFA-Za-z\s]+$/.test(quoted[1])) return quoted[1].trim();
  const world = loadWorld();
  const mentioned = world.residents.find((r) => s.includes(r.name.split(' ')[0]));
  if (mentioned) return mentioned.name.split(' ')[0];
  return '';
}

export function makeLocalCharacterDraft(description: string): CharacterDraft {
  const text = String(description || '').trim();
  const name = correctBengali(extractNameFromText(text) || 'নতুন গ্রামবাসী');
  const gender = guessGender(text, name);
  const ageMatch = toEnglishDigits(text).match(/(\d{1,2})\s*(?:বছর|বছরের|years?|yrs?)/i);
  const age = ageMatch ? Math.max(5, Math.min(85, Number(ageMatch[1]))) : /বাচ্চা|শিশু|ছেলে|মেয়ে|child|kid|boy|girl/i.test(text) ? 10 : /বুড়ো|দাদু|দাদি|বৃদ্ধ|old|elder/i.test(text) ? 65 : 30;
  const roleMatch = text.match(/(কৃষক|জেলে|শিক্ষক|শিক্ষিকা|দোকানদার|চা-দোকানদার|বাবুর্চি|রিকশাচালক|কুমার|কামার|সেলাইকর্মী|ইমাম|শিক্ষার্থী|গৃহিণী|দাইমা|মৌয়াল|ডাক্তার|নার্স|কবি|গল্পকথক|student|farmer|fisherman|teacher|shopkeeper|cook|tailor|imam|doctor)/i);
  const role = roleMatch ? correctBengali(roleMatch[1]) : age < 16 ? 'শিক্ষার্থী' : gender === 'female' ? 'গৃহিণী' : 'গ্রামবাসী';
  const traits: string[] = [];
  if (/দয়ালু|kind|দয়া/.test(text)) traits.push('দয়ালু');
  if (/হাসিখুশি|cheerful|হাসি/.test(text)) traits.push('হাসিখুশি');
  if (/সাহসী|brave|সাহস/.test(text)) traits.push('সাহসী');
  if (/শান্ত|calm|quiet/.test(text)) traits.push('শান্ত');
  if (/পরিশ্রমী|hardworking|পরিশ্রম/.test(text)) traits.push('পরিশ্রমী');
  if (/রসিক|funny|হাস্যরস/.test(text)) traits.push('রসিক');
  if (/কৌতূহলী|curious/.test(text)) traits.push('কৌতূহলী');
  if (!traits.length) traits.push('উষ্ণ ও যত্নশীল', 'পরিশ্রমী', 'সৎ');
  while (traits.length < 3) {
    const next = ['হাসিখুশি', 'ধৈর্যশীল', 'ভরসাযোগ্য', 'দয়ালু'].find((p) => !traits.includes(p));
    if (next) traits.push(next);
    else break;
  }
  const homeId = guessHome(text);
  const voicePresetId: CharacterDraft['voicePresetId'] = age < 16 ? 'baccha' : age >= 58 ? (gender === 'male' ? 'buro' : 'gram-golpo') : gender === 'female' ? 'meye' : 'chele';
  const defaultActions = age < 16 ? ['হাঁটে', 'দৌড়ায়', 'কথা বলে', 'হাত নাড়ে'] : ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'];
  const cleanDesc = correctBengali(text).slice(0, 160);
  return {
    name,
    age,
    gender,
    role,
    personality: traits.slice(0, 4),
    bio: correctBengali(`${name} গ্রামের একজন ${role}। ${cleanDesc ? `তার সম্পর্কে: ${cleanDesc}` : ''}`),
    homeId,
    voicePresetId,
    defaultActions,
  };
}

function characterRoleHint(role: AgentRole): string {
  if (role.id === 'character-02') return 'Return JSON: {"name":"","age":30,"gender":"female","role":"","familyName":"","homeId":"one of the 11 location ids","why":""}. Give a natural Bangladeshi village name.';
  if (role.id === 'character-01') return 'Return JSON: {"personality":["","",""],"lookNotes":"","outfitIdeas":""}. Respect flat-colour 2D, thick outlines, hijab for women/girls (no head flowers), panjabi-topi for men/boys.';
  if (role.id === 'character-03') return 'Return JSON: {"bio":"","familyRole":"","villageTie":""}. Write a short warm Bengali bio (2 sentences).';
  if (role.id === 'character-09') return 'Return JSON: {"voicePresetId":"meye|chele|baccha|buro|gram-golpo","defaultActions":["হাঁটে","কথা বলে"],"voiceNotes":""}. Pick one voicePresetId from that list.';
  return 'Return JSON: {"notes":""}.';
}

function characterRolePrompt(role: AgentRole, description: string): string {
  return `You are the ${role.name} (${role.nameBn}) — ${role.categoryName} agent in Toonova's village cartoon studio.
Your brief: ${role.brief}
Permanent style: ${VILLAGE_STYLE.nameBn}. ${VILLAGE_STYLE.look} ${VILLAGE_STYLE.characters_bn}
Village locations (ids): ${locationLine()}
User description of a new village resident: """${description}"""
Create an ORIGINAL Bangladeshi village character that fits the description and the permanent style. All text in standard Bengali (শুদ্ধ বাংলা). Keep JSON keys in English. Return ONLY valid JSON.
${characterRoleHint(role)}`;
}

export async function generateCharacterFromText(
  description: string,
  opts: { onProgress?: (p: PlanRunProgress) => void; signal?: AbortSignal } = {},
): Promise<CharacterAgentResult> {
  const text = String(description || '').trim();
  if (!text) throw new Error('Please describe the character first.');
  const { roles, coordinatorNote } = selectRoles(text, 'character', 4);
  const roleRuns = makeRoles(roles, 'character');
  const { emit, pushLog, setModel, getModel } = makeEmitter(roleRuns, opts.onProgress);
  emit('coordinating', 'Coordinator is choosing character roles…');
  await new Promise((r) => setTimeout(r, 100));
  emit('running', coordinatorNote);
  const fragments: (Record<string, unknown> | null)[] = [];
  const errors: string[] = [];
  const labels = new Set<string>();
  await mapLimit(
    roles.map((_, idx) => idx),
    2,
    async (idx) => {
      const role = roles[idx];
      roleRuns[idx].status = 'running';
      emit('running', `${role.name} is designing the resident: ${roleRuns[idx].task}`);
      try {
        const out = await askLLM({
          system: AGENT_SYSTEM,
          user: characterRolePrompt(role, text),
          temperature: 0.7,
          maxTokens: 700,
          perAttemptMs: 8500,
          deadlineMs: 28000,
          maxRounds: 2,
          backoffMs: [1200, 2500],
          signal: opts.signal,
          onStatus: poolStatusLogger(pushLog),
        });
        const parsed = unwrapJson(extractJson(out.text));
        fragments[idx] = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { value: parsed };
        roleRuns[idx].status = 'done';
        roleRuns[idx].model = out.by;
        roleRuns[idx].ms = out.ms;
        labels.add(out.by);
        setModel(out.by);
        pushLog(`${role.name} finished with ${out.by}.`);
        emit('running', `${role.name} finished.`);
      } catch (err) {
        if (err instanceof CancelledError) throw err;
        roleRuns[idx].status = 'fallback';
        roleRuns[idx].note = 'Local fallback will cover this role.';
        errors.push(`${role.name}: ${err instanceof Error ? err.message : String(err)}`);
        pushLog(`${role.name} could not get a model. The other roles keep working.`);
        emit('running', `${role.name} moved to local fallback.`);
      }
    },
  );
  if (opts.signal?.aborted) throw new CancelledError();
  if (!fragments.some(Boolean)) {
    emit('error', 'All character agents failed.', { error: HONEST_ALL_FAILED_BN, honestBn: HONEST_ALL_FAILED_BN });
    throw new AllModelsFailedError(0, errors);
  }
  emit('merging', 'Merging the role suggestions into one character sheet…');
  const local = makeLocalCharacterDraft(text);
  const all = fragments.filter((f): f is Record<string, unknown> => !!f && typeof f === 'object');
  const pickText = (keys: string[]) => {
    for (const f of all) for (const k of keys) if (asText(f[k]).trim()) return asText(f[k]).trim();
    return '';
  };
  const name = correctBengali(pickText(['name', 'characterName']) || local.name).slice(0, 60) || local.name;
  const genderRaw = pickText(['gender']).toLowerCase();
  const gender: 'female' | 'male' = /female|মহিলা|মেয়ে|woman|girl|স্ত্রী/i.test(genderRaw) || (!genderRaw && local.gender === 'female') ? 'female' : 'male';
  const ageRaw = pickText(['age']);
  const ageNum = Number(toEnglishDigits(ageRaw).replace(/[^\d.]/g, ''));
  const age = ageNum >= 5 && ageNum <= 90 ? Math.round(ageNum) : local.age;
  const role = correctBengali(pickText(['role', 'profession', 'job', 'পেশা']) || local.role).slice(0, 50) || local.role;
  const homeRaw = pickText(['homeId', 'home']).trim().toLowerCase();
  const homeId = VILLAGE_LOCATIONS.some((l) => l.id === homeRaw) ? homeRaw : guessHome(`${text} ${pickText(['home', 'villageTie'])}`) || local.homeId;
  let personality: string[] = [];
  for (const f of all) {
    const arr = asStringArray(f.personality);
    if (arr.length) {
      personality = arr.map((p) => correctBengali(p).trim()).filter(Boolean);
      break;
    }
  }
  if (!personality.length) personality = local.personality;
  while (personality.length < 3) {
    const next = ['হাসিখুশি', 'ধৈর্যশীল', 'ভরসাযোগ্য', 'দয়ালু', 'উষ্ণ ও যত্নশীল'].find((p) => !personality.includes(p));
    if (!next) break;
    personality.push(next);
  }
  const bioRaw = pickText(['bio', 'backstory']);
  const bio = correctBengali(bioRaw || local.bio).slice(0, 500);
  const presetRaw = pickText(['voicePresetId', 'voice']).trim().toLowerCase();
  const voicePresetId = (VOICE_PRESETS as string[]).includes(presetRaw) ? (presetRaw as CharacterDraft['voicePresetId']) : local.voicePresetId;
  let actions: string[] = [];
  for (const f of all) {
    const arr = asStringArray(f.defaultActions).length ? asStringArray(f.defaultActions) : asStringArray(f.actions);
    if (arr.length) {
      actions = arr.map((a) => correctBengali(a).trim()).filter(Boolean).slice(0, 6);
      break;
    }
  }
  if (!actions.length) actions = local.defaultActions || ['হাঁটে', 'কথা বলে', 'হাত নাড়ে'];
  const lookNotes = pickText(['lookNotes', 'outfitIdeas']);
  const draft: CharacterDraft = {
    name,
    age,
    gender,
    role,
    familyName: pickText(['familyName']) ? correctBengali(pickText(['familyName'])) : undefined,
    homeId,
    personality: personality.slice(0, 4),
    bio,
    lookNotes: correctBengali(lookNotes).slice(0, 400) || undefined,
    voicePresetId,
    defaultActions: actions,
  };
  const notes: string[] = [];
  if (fragments.filter(Boolean).length < roles.length) notes.push('Some character roles used a local fallback because the free models were busy.');
  emit('done', `${draft.name} is ready: ${draft.age}, ${draft.role}.`, { modelUsed: getModel() || 'Local merge' });
  return { draft, roles: roleRuns.map((r) => ({ ...r })), modelUsed: labels.size ? [...labels].join(' · ') : 'Local merge', notes };
}

/* ------------------------------- Edit plan --------------------------------- */

export interface EditPlanProgress {
  phase: PlanRunProgress['phase'];
  message: string;
  roles: AgentRunRole[];
  logs: string[];
  modelUsed?: string;
}

function editRoleHint(role: AgentRole): string {
  if (role.id === 'editing-01') return 'Return JSON: {"title":"","summary":"","pacing":"","exportTargets":["MP4 720p","WebM 720p"],"cutNotes":[""]}.';
  if (role.id === 'editing-02') return 'Return JSON: {"cuts":[{"sceneIndex":1,"trimStart":0.2,"trimEnd":0.3,"transition":"cut","note":""}]}. trimStart/trimEnd are seconds to remove from that scene start/end (0 to 1.5).';
  if (role.id === 'editing-03') return 'Return JSON: {"trims":[{"sceneIndex":1,"trimStart":0.2,"trimEnd":0.3,"reason":""}],"pacing":""}.';
  if (role.id === 'editing-04') return 'Return JSON: {"captions":[{"sceneIndex":1,"text":""}],"captionNote":""}. Keep captions short (under 70 Bengali characters).';
  return 'Return JSON: {"notes":[""]}.';
}

function compactPlanForPrompt(plan: ScenePlan): string {
  return plan.scenes
    .map((s) => {
      const dlg = s.dialogue.map((d) => `${d.speaker}: ${d.text}`).join(' | ');
      return `#${s.index} "${s.title}" (${s.start.toFixed(1)}s + ${s.duration.toFixed(1)}s, ${s.locationName}, ${s.emotion}) characters: ${s.characterNames.join(', ')}; dialogue: ${dlg || s.narration}; actions: ${s.actions.join(', ')}`;
    })
    .join('\n');
}

function wantsCaptions(text: string) {
  return /caption|subtitle|ক্যাপশন|সাবটাইটেল|লেখা দেখাও/i.test(text) && !/no caption|without caption|ক্যাপশন\s*(নয়|ছাড়া|চাই না)|সাবটাইটেল\s*(নয়|ছাড়া)/i.test(text);
}

function wantsNoMusic(text: string) {
  return /no music|without music| music\s*নয়|গান\s*(নয়|ছাড়া)|সংগীত\s*(নয়|ছাড়া)/i.test(text);
}

function buildEditPlanFromFragments(plan: ScenePlan, instruction: string, fragments: (Record<string, unknown> | null)[], roles: AgentRunRole[], modelUsed: string): EditPlan {
  const all = fragments.filter((f): f is Record<string, unknown> => !!f && typeof f === 'object');
  const meta = all.find((f) => f.summary || f.title || Array.isArray(f.exportTargets)) || {};
  const trimByScene = new Map<number, { trimStart: number; trimEnd: number; transition: string; note: string }>();
  const applyTrim = (sceneIndex: number, trimStart: number, trimEnd: number, transition?: string, note?: string) => {
    const scene = plan.scenes.find((s) => s.index === sceneIndex);
    if (!scene) return;
    const maxTrim = Math.min(1.5, scene.duration * 0.25);
    const start = Math.max(0, Math.min(maxTrim, Number.isFinite(trimStart) ? trimStart : 0.2));
    const end = Math.max(0, Math.min(maxTrim, Number.isFinite(trimEnd) ? trimEnd : 0.3));
    const prev = trimByScene.get(sceneIndex);
    trimByScene.set(sceneIndex, {
      trimStart: prev?.trimStart ?? start,
      trimEnd: prev?.trimEnd ?? end,
      transition: transition || prev?.transition || 'cut',
      note: note || prev?.note || '',
    });
  };
  for (const f of all) {
    if (Array.isArray(f.cuts)) {
      for (const c of f.cuts as Record<string, unknown>[]) {
        if (!c || typeof c !== 'object') continue;
        const idx = Number(c.sceneIndex ?? c.scene ?? c.index);
        if (!Number.isFinite(idx)) continue;
        const inStart = Number(c.trimStart ?? c.inPoint ?? 0.2);
        const inEnd = Number(c.trimEnd ?? (c.outPoint !== undefined ? 0.3 : 0.3));
        applyTrim(idx, Number.isFinite(inStart) ? inStart : 0.2, Number.isFinite(inEnd) ? inEnd : 0.3, asText(c.transition) || undefined, asText(c.note) || undefined);
      }
    }
    if (Array.isArray(f.trims)) {
      for (const c of f.trims as Record<string, unknown>[]) {
        if (!c || typeof c !== 'object') continue;
        const idx = Number(c.sceneIndex ?? c.scene ?? c.index);
        if (!Number.isFinite(idx)) continue;
        applyTrim(idx, Number(c.trimStart ?? c.inPoint ?? 0.2), Number(c.trimEnd ?? 0.3), undefined, asText(c.reason) || asText(c.note) || undefined);
      }
    }
  }
  const transitions = ['cut', 'soft fade', 'cut', 'warm dip', 'cut', 'soft fade'];
  const captionsAllowed = wantsCaptions(instruction);
  const capMap = new Map<number, string>();
  if (captionsAllowed) {
    for (const f of all) {
      if (!Array.isArray(f.captions)) continue;
      for (const c of f.captions as Record<string, unknown>[]) {
        const idx = Number(c.sceneIndex ?? c.scene ?? c.index);
        const txt = correctBengali(asText(c.text)).slice(0, 90);
        if (Number.isFinite(idx) && txt) capMap.set(idx, txt);
      }
    }
  }
  let cursor = 0;
  const cuts: EditPlanCut[] = [];
  const captions: { at: number; text: string }[] = [];
  const musicCues: { at: number; cue: string }[] = [];
  for (const scene of plan.scenes) {
    const t = trimByScene.get(scene.index);
    const maxTrim = Math.min(1.5, scene.duration * 0.25);
    const trimStart = t ? Math.max(0, Math.min(maxTrim, t.trimStart)) : 0.2;
    const trimEnd = t ? Math.max(0, Math.min(maxTrim, t.trimEnd)) : 0.3;
    const duration = Math.max(1, round2(scene.duration - trimStart - trimEnd));
    const outPoint = round2(trimStart + duration);
    const transition = t?.transition || transitions[(scene.index - 1) % transitions.length];
    const cut: EditPlanCut = {
      id: uid('cut'),
      sceneIndex: scene.index,
      title: scene.title,
      inPoint: round2(trimStart),
      outPoint,
      duration,
      transition,
      audioCue: wantsNoMusic(instruction) ? 'Dialogue and natural ambience only' : scene.emotion === 'আনন্দিত' ? 'Light flute and claps' : scene.emotion === 'উদ্বিগ্ন' ? 'Soft low flute' : 'Warm gentle flute',
      note: t?.note || `Trim ${trimStart.toFixed(2)}s at head and ${trimEnd.toFixed(2)}s at tail.`,
    };
    if (captionsAllowed) {
      const cap = capMap.get(scene.index) || correctBengali(scene.dialogue[0]?.text || scene.narration || scene.title).slice(0, 80);
      if (cap) {
        cut.caption = cap;
        captions.push({ at: round2(cursor + 0.15), text: cap });
      }
    }
    cuts.push(cut);
    if (!wantsNoMusic(instruction)) musicCues.push({ at: round2(cursor), cue: cut.audioCue || 'Warm gentle flute' });
    cursor += duration;
  }
  const exportTargetsRaw = asStringArray(meta.exportTargets);
  const exportTargets = exportTargetsRaw.length
    ? exportTargetsRaw.map((x) => correctBengali(x)).slice(0, 5)
    : ['MP4 720p with sound (where the browser supports it)', 'WebM 720p fallback', 'GIF preview 480px (silent)'];
  const title = correctTitle(asText(meta.title) || `${plan.title} — auto edit`).slice(0, 90);
  const summary = correctBengali(asText(meta.summary) || `A ${cuts.length}-scene edit of “${plan.title}”. Dead air is trimmed at both ends, transitions stay simple, and the story keeps its warm pace.`).slice(0, 400);
  const pacing = correctBengali(asText(meta.pacing) || 'Warm and unhurried: keep each beat short, let dialogue breathe, and end on the moral.').slice(0, 200);
  return {
    id: uid('edit'),
    title,
    summary,
    pacing,
    targetDuration: round2(cursor),
    cuts,
    musicCues,
    captions,
    exportTargets,
    agentsUsed: roles,
    source: modelUsed.startsWith('Local') ? 'local-draft' : 'agents',
    modelUsed,
    createdAt: Date.now(),
  };
}

export async function generateEditPlan(
  plan: ScenePlan,
  instruction: string,
  opts: { onProgress?: (p: EditPlanProgress) => void; signal?: AbortSignal } = {},
): Promise<EditPlan> {
  const text = String(instruction || '').trim() || 'Trim dead air, keep simple cuts, warm pacing and a gentle flute mood.';
  if (!plan.scenes?.length) throw new Error('Create a scene plan first.');
  const { roles, coordinatorNote } = selectRoles(`${text} ${plan.title} edit cut transition caption export`, 'edit-plan', 4);
  const roleRuns = makeRoles(roles, 'edit-plan');
  const logs: string[] = [];
  let model = '';
  let lastMsg = '';
  const emit = (phase: PlanRunProgress['phase'], message: string) => {
    if (message !== lastMsg) {
      lastMsg = message;
      if (phase === 'running' || phase === 'merging') {
        if (logs[logs.length - 1] !== message) logs.push(message);
        if (logs.length > 40) logs.shift();
      }
    }
    opts.onProgress?.({ phase, message, roles: roleRuns.map((r) => ({ ...r })), logs: [...logs], modelUsed: model || undefined });
  };
  emit('coordinating', 'Coordinator is choosing editing roles…');
  await new Promise((r) => setTimeout(r, 100));
  emit('running', coordinatorNote);
  const instructionText = `Edit this village cartoon scene plan. User edit instruction: "${text}". Prefer simple cuts, gentle transitions and the permanent village style. Do not add loud effects or copied music.
Scene plan: "${plan.title}" (${plan.totalDuration.toFixed(1)}s, ${plan.scenes.length} scenes).
${compactPlanForPrompt(plan)}`;
  const fragments: (Record<string, unknown> | null)[] = [];
  const errors: string[] = [];
  const labels = new Set<string>();
  await mapLimit(
    roles.map((_, idx) => idx),
    2,
    async (idx) => {
      const role = roles[idx];
      roleRuns[idx].status = 'running';
      emit('running', `${role.name} is planning: ${roleRuns[idx].task}`);
      try {
        const out = await askLLM({
          system: AGENT_SYSTEM,
          user: `You are the ${role.name} (${role.nameBn}) — ${role.categoryName} agent in Toonova's village cartoon studio.
Your brief: ${role.brief}
${instructionText}
Write any text in standard Bengali (শুদ্ধ বাংলা). Keep JSON keys in English. Return ONLY valid JSON.
${editRoleHint(role)}`,
          temperature: 0.6,
          maxTokens: 900,
          perAttemptMs: 8500,
          deadlineMs: 28000,
          maxRounds: 2,
          backoffMs: [1200, 2500],
          signal: opts.signal,
          onStatus: (ev) => {
            if (ev.kind === 'switch' || ev.kind === 'limited' || ev.kind === 'dead' || ev.kind === 'wait') {
              if (logs[logs.length - 1] !== ev.message) logs.push(ev.message);
            }
          },
        });
        const parsed = unwrapJson(extractJson(out.text));
        fragments[idx] = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { value: parsed };
        roleRuns[idx].status = 'done';
        roleRuns[idx].model = out.by;
        roleRuns[idx].ms = out.ms;
        labels.add(out.by);
        model = out.by;
        if (logs[logs.length - 1] !== `${role.name} finished with ${out.by}.`) logs.push(`${role.name} finished with ${out.by}.`);
        emit('running', `${role.name} finished.`);
      } catch (err) {
        if (err instanceof CancelledError) throw err;
        roleRuns[idx].status = 'fallback';
        roleRuns[idx].note = 'Local fallback will cover this role.';
        errors.push(`${role.name}: ${err instanceof Error ? err.message : String(err)}`);
        emit('running', `${role.name} moved to local fallback. Other roles keep working.`);
      }
    },
  );
  if (opts.signal?.aborted) throw new CancelledError();
  if (!fragments.some(Boolean)) {
    emit('error', 'All editing agents failed.');
    throw new AllModelsFailedError(0, errors);
  }
  emit('merging', 'Merging the editing notes into one edit decision list…');
  const edit = buildEditPlanFromFragments(plan, text, fragments, roleRuns.map((r) => ({ ...r })), labels.size ? [...labels].join(' · ') : 'Local merge');
  emit('done', `Edit plan ready: ${edit.cuts.length} cuts, ${edit.targetDuration.toFixed(1)}s.`);
  return edit;
}

/** Local edit plan (no AI). Used only when the user clicks the fallback button. */
export function makeLocalEditPlan(plan: ScenePlan, instruction: string): EditPlan {
  const text = String(instruction || '').trim() || 'Trim dead air, keep simple cuts and warm pacing.';
  const { roles, coordinatorNote } = selectRoles(text, 'edit-plan', 4);
  const roleRuns: AgentRunRole[] = roles.map((r) => ({
    roleId: r.id,
    name: r.name,
    nameBn: r.nameBn,
    category: r.category,
    task: taskLabel(r, 'edit-plan'),
    status: 'fallback',
    note: 'Local edit planner used instead of an AI model.',
  }));
  const trimStart = /no trim|trim\s*নয়|কাটবে না/i.test(text) ? 0 : 0.2;
  const trimEnd = /no trim|trim\s*নয়|কাটবে না/i.test(text) ? 0 : 0.3;
  const fakeFragments = [
    { title: `${plan.title} — auto edit`, summary: `Local edit plan for “${plan.title}”. ${coordinatorNote}`, pacing: 'Warm and unhurried. Simple trims and gentle transitions.', exportTargets: ['MP4 720p with sound (where supported)', 'WebM 720p fallback', 'GIF preview 480px'] },
    { cuts: plan.scenes.map((s) => ({ sceneIndex: s.index, trimStart, trimEnd, transition: s.index % 2 === 0 ? 'soft fade' : 'cut', note: 'Simple trim and cut.' })) },
  ];
  const edit = buildEditPlanFromFragments(plan, text, fakeFragments, roleRuns, 'Local edit planner (no AI model)');
  edit.source = 'local-draft';
  return edit;
}

/* ------------------------------ Video helpers ------------------------------- */

/** Turn browser video segments into timing hints for the agent engine. */
export function segmentsToTimings(segments: VideoSegment[]): { start: number; duration: number; colorNote: string }[] {
  return segments.map((s) => ({
    start: round2(s.start),
    duration: round2(Math.max(0.5, s.end - s.start)),
    colorNote: `${s.hueName}, brightness ${Math.round(s.brightness * 100)}%`,
  }));
}

export { HONEST_ALL_FAILED_BN };
