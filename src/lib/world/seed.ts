// Deterministic village world templates: 100 permanent residents, permanent looks,
// voices and default actions. Flat-colour 2D, thick outlines, original characters.
import { correctBengali } from '../spell';
import { VILLAGE_STYLE, VILLAGE_LOCATIONS } from '../villageStyle';
import type { CharacterDraft, Resident, ResidentSource, VillageLocation, VillageLook, VoiceTraits, WorldState } from './types';

export const SKIN_TONES = ['#F1C7A1', '#E7B88E', '#DBAB7D', '#CF9A6B', '#BE8559', '#A96B45', '#925A39'];
export const OUTFIT_COLORS = ['#E85D4A', '#2E8B8B', '#3B6FD4', '#E0A32E', '#8B5E3C', '#4C9F70', '#C24D7A', '#6B4FD1', '#E07A3F', '#2F7F9F', '#B84A62', '#5A8F3C'];
export const HIJAB_COLORS = ['#E85D4A', '#D94F8A', '#3A9B8A', '#5B6FD6', '#F0A23B', '#8B5E3C', '#7A4FB5', '#2F8F6B', '#C24D7A', '#4C7FBF'];
export const TOPI_COLORS = ['#F5F0E6', '#2F6B5E', '#3A5EA8', '#7A4FB5', '#B84A62', '#E0A32E', '#2A1F2D'];
export const ACTIONS = ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'বসে', 'দৌড়ায়', 'খায়', 'মুখ ঘোরায়', 'মাটি খোঁড়ে', 'লাফ দেয়', 'মাছ লাফ দেয়', 'দাঁড়িয়ে থাকে'];
export const PERSONALITIES = [
  'উষ্ণ ও যত্নশীল',
  'হাসিখুশি',
  'ধৈর্যশীল',
  'সাহসী',
  'চটপটে',
  'শান্ত',
  'দয়ালু',
  'কৌতূহলী',
  'পরিশ্রমী',
  'সৎ',
  'রসিক',
  'লাজুক',
  'ভরসাযোগ্য',
  'মিশুক',
];
const PARAS = ['উত্তর পাড়া', 'দক্ষিণ পাড়া', 'মধ্য পাড়া', 'পূর্ব পাড়া', 'পশ্চিম পাড়া'];
const OUTLINE = '#2A1F2D';

// 25 given names each + 25 family names => 100 unique permanent residents (25 families × 4).
const MALE_GIVEN = ['রহিম', 'করিম', 'জসিম', 'হাসান', 'রাসেল', 'সেলিম', 'ফরিদ', 'নাজিম', 'কামাল', 'সোহেল', 'আরিফ', 'তারেক', 'মিজান', 'শাকিল', 'রনি', 'বাবুল', 'আনোয়ার', 'ইকবাল', 'মোস্তফা', 'ইউসুফ', 'ইব্রাহিম', 'সামাদ', 'কাদের', 'মাজেদ', 'নুরুল'];
const FEMALE_GIVEN = ['আয়েশা', 'ফাতেমা', 'মরিয়ম', 'নাসরিন', 'শিরিন', 'রুবিনা', 'সাজেদা', 'জরিনা', 'হাসিনা', 'রেহানা', 'সালমা', 'পারভিন', 'তাসলিমা', 'রোকেয়া', 'খাদিজা', 'আমিনা', 'সুমাইয়া', 'মৌসুমী', 'শাহানা', 'ফিরোজা', 'সাবিনা', 'নূরজাহান', 'আনজুমান', 'তাহমিনা', 'সাদিয়া'];
const SURNAMES = ['মিয়া', 'উদ্দিন', 'হোসেন', 'আলী', 'রহমান', 'আহমেদ', 'খান', 'চৌধুরী', 'তালুকদার', 'মাতবর', 'মোল্লা', 'হাওলাদার', 'শেখ', 'সিকদার', 'মজুমদার', 'ভূঁইয়া', 'দেওয়ান', 'পাটোয়ারী', 'কাজী', 'মুন্সি', 'গাজী', 'মন্ডল', 'বর্মন', 'রায়', 'সাহা'];

interface RoleDef {
  bn: string;
  key: string;
  actions: string[];
}

const MALE_ADULT_ROLES: RoleDef[] = [
  { bn: 'কৃষক', key: 'farmer', actions: ['হাঁটে', 'মাটি খোঁড়ে', 'কথা বলে', 'হাত নাড়ে'] },
  { bn: 'শিক্ষক', key: 'teacher', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'বসে'] },
  { bn: 'দোকানদার', key: 'shopkeeper', actions: ['বসে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'জেলে', key: 'fisherman', actions: ['হাঁটে', 'মাছ লাফ দেয়', 'কথা বলে', 'দাঁড়িয়ে থাকে'] },
  { bn: 'কামার', key: 'blacksmith', actions: ['কথা বলে', 'হাত নাড়ে', 'বসে', 'মুখ ঘোরায়'] },
  { bn: 'কুমার', key: 'potter', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'মুখ ঘোরায়'] },
  { bn: 'মিস্ত্রি', key: 'carpenter', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মাথা নাড়ে'] },
  { bn: 'রিকশাচালক', key: 'rickshaw-puller', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'ইমাম', key: 'imam', actions: ['হাঁটে', 'কথা বলে', 'দাঁড়িয়ে থাকে', 'হাত নাড়ে'] },
  { bn: 'সেলাইকর্মী', key: 'tailor', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'মাথা নাড়ে'] },
  { bn: 'মৌয়াল', key: 'honey-collector', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'দিনমজুর', key: 'day-laborer', actions: ['হাঁটে', 'মাটি খোঁড়ে', 'কথা বলে', 'হাত নাড়ে'] },
  { bn: 'ব্যবসায়ী', key: 'trader', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'বসে'] },
  { bn: 'বাবুর্চি', key: 'cook', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'মুখ ঘোরায়'] },
  { bn: 'চা-দোকানদার', key: 'tea-stall-owner', actions: ['দাঁড়িয়ে থাকে', 'হাত নাড়ে', 'কথা বলে', 'মুখ ঘোরায়'] },
];

const FEMALE_ADULT_ROLES: RoleDef[] = [
  { bn: 'গৃহিণী', key: 'homemaker', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'বসে'] },
  { bn: 'শিক্ষিকা', key: 'teacher', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'সেলাইকর্মী', key: 'tailor', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'মাথা নাড়ে'] },
  { bn: 'সবজি বিক্রেতা', key: 'vegetable-seller', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'বসে'] },
  { bn: 'দাইমা', key: 'midwife', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'বুননশিল্পী', key: 'weaver', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'দাঁড়িয়ে থাকে'] },
  { bn: 'রাঁধুনি', key: 'cook', actions: ['হাত নাড়ে', 'বসে', 'কথা বলে', 'মুখ ঘোরায়'] },
  { bn: 'দুধ বিক্রেতা', key: 'milk-seller', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'দাঁড়িয়ে থাকে'] },
  { bn: 'ফল বিক্রেতা', key: 'fruit-seller', actions: ['বসে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'মৎস্য বিক্রেতা', key: 'fish-seller', actions: ['বসে', 'কথা বলে', 'হাত নাড়ে', 'মাথা নাড়ে'] },
];

const CHILD_BOY_ROLES: RoleDef[] = [
  { bn: 'শিক্ষার্থী', key: 'student', actions: ['হাঁটে', 'দৌড়ায়', 'কথা বলে', 'হাত নাড়ে'] },
  { bn: 'মাদ্রাসার শিক্ষার্থী', key: 'madrasa-student', actions: ['হাঁটে', 'কথা বলে', 'বসে', 'হাত নাড়ে'] },
  { bn: 'ফুটবল খেলোয়াড়', key: 'football-player', actions: ['দৌড়ায়', 'লাফ দেয়', 'কথা বলে', 'হাত নাড়ে'] },
  { bn: 'গল্পের বইপ্রেমী', key: 'book-lover', actions: ['বসে', 'কথা বলে', 'মাথা নাড়ে', 'হাঁটে'] },
];
const CHILD_GIRL_ROLES: RoleDef[] = [
  { bn: 'শিক্ষার্থী', key: 'student', actions: ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'বসে'] },
  { bn: 'মাদ্রাসার শিক্ষার্থী', key: 'madrasa-student', actions: ['হাঁটে', 'কথা বলে', 'বসে', 'মাথা নাড়ে'] },
  { bn: 'ছড়া আবৃত্তিকার', key: 'rhyme-reciter', actions: ['দাঁড়িয়ে থাকে', 'কথা বলে', 'হাত নাড়ে', 'হাসে'] },
  { bn: 'ছবি আঁকার শখের মেয়ে', key: 'young-painter', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'মুখ ঘোরায়'] },
];
const ELDER_MALE_ROLES: RoleDef[] = [
  { bn: 'অবসরপ্রাপ্ত কৃষক', key: 'retired-farmer', actions: ['হাঁটে', 'বসে', 'কথা বলে', 'মাথা নাড়ে'] },
  { bn: 'গ্রামের গল্পকথক', key: 'storyteller', actions: ['বসে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'মসজিদের মুয়াজ্জিন', key: 'muezzin', actions: ['হাঁটে', 'কথা বলে', 'দাঁড়িয়ে থাকে', 'হাত নাড়ে'] },
  { bn: 'বাঁশ-বেতের কারিগর', key: 'bamboo-craftsman', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'মাথা নাড়ে'] },
];
const ELDER_FEMALE_ROLES: RoleDef[] = [
  { bn: 'গৃহিণী', key: 'homemaker', actions: ['বসে', 'কথা বলে', 'হাত নাড়ে', 'হাঁটে'] },
  { bn: 'গ্রামের গল্পকথক', key: 'storyteller', actions: ['বসে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'] },
  { bn: 'রাঁধুনি', key: 'cook', actions: ['বসে', 'হাত নাড়ে', 'কথা বলে', 'দাঁড়িয়ে থাকে'] },
  { bn: 'নাতি-নাতনির দাদি', key: 'grandmother', actions: ['বসে', 'কথা বলে', 'হাত নাড়ে', 'হাসে'] },
];

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(arr: T[], r: () => number): T {
  return arr[Math.floor(r() * arr.length) % arr.length];
}

function pickUnique<T>(arr: T[], count: number, r: () => number): T[] {
  const pool = [...arr];
  const out: T[] = [];
  while (pool.length && out.length < count) {
    const i = Math.floor(r() * pool.length) % pool.length;
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

function isHexColor(v: string | undefined): v is string {
  return !!v && /^#[0-9a-fA-F]{6}$/.test(v);
}

function vividPhotoColor(palette?: string[]): string | undefined {
  if (!palette || !palette.length) return undefined;
  for (const c of palette) {
    if (!isHexColor(c)) continue;
    const r = parseInt(c.slice(1, 3), 16) / 255;
    const g = parseInt(c.slice(3, 5), 16) / 255;
    const b = parseInt(c.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (sat > 0.22 && lum > 0.12 && lum < 0.82) return c;
  }
  return palette.find(isHexColor);
}

export function makeLook(opts: {
  gender: 'female' | 'male';
  age: number;
  index: number;
  seedKey: string;
  preferColor?: string;
  hijabStyle?: 'rounded' | 'long';
}): VillageLook {
  const { gender, age, index, seedKey } = opts;
  const r = prng(hashSeed(seedKey + '|look'));
  const isChild = age < 16;
  const isSenior = age >= 55;
  const skin = pick(SKIN_TONES, r);
  const validPrefer = isHexColor(opts.preferColor) ? opts.preferColor : undefined;
  let outfitPrimary = validPrefer ?? pick(OUTFIT_COLORS, r);
  let headColor = gender === 'female' ? pick(HIJAB_COLORS, r) : pick(TOPI_COLORS, r);
  if (validPrefer && gender === 'female' && headColor === outfitPrimary) {
    headColor = HIJAB_COLORS[(HIJAB_COLORS.indexOf(outfitPrimary) + 3 + HIJAB_COLORS.length) % HIJAB_COLORS.length];
  }
  const accentPool = OUTFIT_COLORS.filter((c) => c !== outfitPrimary);
  const outfitAccent = pick(accentPool, r);
  const faceShape = pick(['round', 'oval', 'soft-square'] as const, r);
  const eyeStyle = pick(['round', 'almond', 'smiling'] as const, r);
  const build = isChild ? pick(['slim', 'average'] as const, r) : pick(['slim', 'average', 'sturdy'] as const, r);
  const hasBeard = gender === 'male' && (isSenior || (!isChild && r() < 0.18));
  const hasGlasses = isSenior || ((!isChild || age >= 9) && r() < 0.14);
  const accessories: string[] = [];
  if (gender === 'female') accessories.push('ওড়না');
  if (gender === 'male' && (isChild || r() < 0.65)) accessories.push('গামছা');
  if (hasGlasses) accessories.push('চশমা');
  const outfitType: VillageLook['outfitType'] = isChild
    ? gender === 'female'
      ? 'child-frock'
      : 'child-kurta'
    : gender === 'female'
      ? isSenior
        ? 'saree-hijab'
        : 'salwar-hijab'
      : 'panjabi-topi';
  const palette = Array.from(new Set([skin, outfitPrimary, headColor, outfitAccent, OUTLINE]));
  return {
    skin,
    outfitPrimary,
    outfitAccent,
    headwear: gender === 'female' ? 'hijab' : 'topi',
    hijabStyle: gender === 'female' ? (opts.hijabStyle ?? (isSenior ? 'long' : 'rounded')) : undefined,
    topiColor: gender === 'male' ? headColor : undefined,
    hasBeard,
    beardColor: hasBeard ? (age >= 60 ? '#ECE7DD' : '#2A1F2D') : undefined,
    hasGlasses,
    faceShape,
    eyeStyle,
    build,
    ageLines: isSenior,
    outfitType,
    accessories,
    palette,
  };
}

export function makeVoice(opts: { gender: 'female' | 'male'; age: number; seedKey: string }): { voiceId: string; voiceTraits: VoiceTraits } {
  const { gender, age, seedKey } = opts;
  const r = prng(hashSeed(seedKey + '|voice'));
  const jitter = Math.round((r() - 0.5) * 10) / 100;
  let presetId: VoiceTraits['presetId'];
  if (age < 16) presetId = 'baccha';
  else if (age >= 58) presetId = gender === 'male' ? 'buro' : 'gram-golpo';
  else presetId = gender === 'male' ? 'chele' : 'meye';

  let pitch = 1;
  let rate = 0.95;
  let timbre = 'উষ্ণ';
  let tone = 'মিষ্টি';
  let descriptionBn = '';
  switch (presetId) {
    case 'baccha':
      pitch = 1.32 + jitter;
      rate = 1.02 + jitter / 2;
      timbre = 'চঞ্চল';
      tone = 'মিষ্টি ও উচ্ছ্বসিত';
      descriptionBn = gender === 'male' ? 'ছোট ছেলের চঞ্চল, মিষ্টি কণ্ঠ' : 'ছোট মেয়ের চঞ্চল, মিষ্টি কণ্ঠ';
      break;
    case 'buro':
      pitch = 0.7 + jitter;
      rate = 0.84 + jitter / 2;
      timbre = 'গম্ভীর ও আন্তরিক';
      tone = 'ধীর, অভিজ্ঞ';
      descriptionBn = 'দাদুর মতো গম্ভীর, আন্তরিক ও ধীর কণ্ঠ';
      break;
    case 'gram-golpo':
      pitch = 1.02 + jitter;
      rate = 0.88 + jitter / 2;
      timbre = 'উষ্ণ ও মায়াভরা';
      tone = 'গল্প বলার মতো';
      descriptionBn = 'মায়ের মতো উষ্ণ, মিষ্টি গল্প-বলার কণ্ঠ';
      break;
    case 'chele':
      pitch = 0.94 + jitter;
      rate = 0.96 + jitter / 2;
      timbre = 'স্পষ্ট ও ভরসাযোগ্য';
      tone = 'শান্ত, বন্ধুসুলভ';
      descriptionBn = 'পরিচিত ছেলের স্পষ্ট, ভরসাযোগ্য বাংলা কণ্ঠ';
      break;
    default:
      pitch = 1.06 + jitter;
      rate = 0.93 + jitter / 2;
      timbre = 'মিষ্টি ও কোমল';
      tone = 'উষ্ণ, যত্নশীল';
      descriptionBn = 'মিষ্টি মেয়ের কোমল, উষ্ণ বাংলা কণ্ঠ';
  }
  const suffix = String(1 + (hashSeed(seedKey + '|voice-id') % 9)).padStart(2, '0');
  return {
    voiceId: `toonova-voice-${presetId}-${suffix}`,
    voiceTraits: {
      presetId,
      pitch: Math.round(pitch * 100) / 100,
      rate: Math.round(rate * 100) / 100,
      timbre,
      tone,
      descriptionBn,
    },
  };
}

function actionsForRole(role: RoleDef, age: number): string[] {
  if (age < 16) return [...role.actions];
  return [...role.actions];
}

function homeDetails(homeId: string, para: string): { homeName: string; location?: VillageLocation } {
  const loc = VILLAGE_LOCATIONS.find((l) => l.id === homeId) ?? VILLAGE_LOCATIONS[0];
  return { homeName: `${loc.nameBn} · ${para}`, location: loc };
}

function makeBio(input: { name: string; age: number; role: string; familyName: string; homeName: string; personality: string[]; isChild: boolean }): string {
  const { name, age, role, familyName, homeName, personality, isChild } = input;
  const base = isChild
    ? `${name} গ্রামের ${familyName}-এর সদস্য। বয়স ${age} বছর। সে ${role}। থাকে ${homeName}-এ। স্বভাব: ${personality.join(', ')}।`
    : `${name} গ্রামের ${familyName}-এর সদস্য। বয়স ${age} বছর। পেশা ${role}। থাকে ${homeName}-এ। স্বভাব: ${personality.join(', ')}।`;
  return correctBengali(base);
}

function buildPermanentResident(input: {
  index: number;
  id: string;
  name: string;
  age: number;
  gender: 'female' | 'male';
  role: RoleDef;
  familyId: string;
  familyName: string;
  homeId: string;
  homeName: string;
  seedKey: string;
}): Resident {
  const { index, id, name, age, gender, role, familyId, familyName, homeId, homeName, seedKey } = input;
  const r = prng(hashSeed(seedKey + '|person'));
  const personality = pickUnique(PERSONALITIES, 3, r);
  const look = makeLook({ gender, age, index, seedKey });
  const { voiceId, voiceTraits } = makeVoice({ gender, age, seedKey });
  return {
    id,
    sheetNo: `TOON-V-${String(index + 1).padStart(3, '0')}`,
    name,
    age,
    gender,
    role: role.bn,
    roleKey: role.key,
    familyId,
    familyName,
    homeId,
    homeName,
    personality,
    bio: makeBio({ name, age, role: role.bn, familyName, homeName, personality, isChild: age < 16 }),
    look,
    voiceId,
    voiceTraits,
    defaultActions: actionsForRole(role, age),
    source: 'template',
    permanent: true,
    createdAt: 0,
    updatedAt: 0,
  };
}

export function seedPermanentResidents(): Resident[] {
  const out: Resident[] = [];
  for (let f = 0; f < 25; f++) {
    const surname = SURNAMES[f];
    const familyId = `fam-${String(f + 1).padStart(2, '0')}`;
    const familyName = `${surname} পরিবার`;
    const homeId = f % 4 === 0 ? 'mud-house' : 'tin-house';
    const para = PARAS[f % PARAS.length];
    const { homeName } = homeDetails(homeId, para);
    const r = prng(hashSeed(`toonova-village-family-${f}`));
    const childIsBoy = f % 2 === 0;
    const gpIsMale = f % 2 === 0;
    const specs: { name: string; age: number; gender: 'female' | 'male'; role: RoleDef }[] = [
      {
        name: `${MALE_GIVEN[f]} ${surname}`,
        age: 34 + ((f * 7) % 12),
        gender: 'male',
        role: pick(MALE_ADULT_ROLES, r),
      },
      {
        name: `${FEMALE_GIVEN[f]} ${surname}`,
        age: 28 + ((f * 5) % 11),
        gender: 'female',
        role: pick(FEMALE_ADULT_ROLES, r),
      },
      {
        name: childIsBoy ? `${MALE_GIVEN[(f + 9) % 25]} ${surname}` : `${FEMALE_GIVEN[(f + 9) % 25]} ${surname}`,
        age: 6 + ((f * 3) % 7),
        gender: childIsBoy ? 'male' : 'female',
        role: pick(childIsBoy ? CHILD_BOY_ROLES : CHILD_GIRL_ROLES, r),
      },
      {
        name: gpIsMale ? `${MALE_GIVEN[(f + 17) % 25]} ${surname}` : `${FEMALE_GIVEN[(f + 17) % 25]} ${surname}`,
        age: 60 + ((f * 3) % 16),
        gender: gpIsMale ? 'male' : 'female',
        role: pick(gpIsMale ? ELDER_MALE_ROLES : ELDER_FEMALE_ROLES, r),
      },
    ];
    specs.forEach((spec, pos) => {
      const index = f * 4 + pos;
      out.push(
        buildPermanentResident({
          index,
          id: `res-v-${String(index + 1).padStart(3, '0')}`,
          name: spec.name,
          age: spec.age,
          gender: spec.gender,
          role: spec.role,
          familyId,
          familyName,
          homeId,
          homeName,
          seedKey: `toonova-resident-${index + 1}-${spec.name}`,
        }),
      );
    });
  }
  return out;
}

export function seedWorld(now = Date.now()): WorldState {
  return {
    version: 1,
    styleId: VILLAGE_STYLE.id,
    styleName: VILLAGE_STYLE.name,
    styleNameBn: VILLAGE_STYLE.nameBn,
    seededAt: now,
    updatedAt: now,
    residents: seedPermanentResidents(),
    locations: VILLAGE_LOCATIONS.map((l) => ({ ...l })),
  };
}

/** Build a new resident (custom, photo, text, or agent-added) from a draft. */
export function buildResidentFromDraft(
  input: CharacterDraft,
  opts: { source: ResidentSource; index: number; baseCount: number; now?: number },
): Resident {
  const now = opts.now ?? Date.now();
  const cleanName = correctBengali(String(input.name || 'নতুন গ্রামবাসী').trim()).slice(0, 60) || 'নতুন গ্রামবাসী';
  const gender: 'female' | 'male' = input.gender === 'female' ? 'female' : 'male';
  const age = Math.max(5, Math.min(90, Math.round(Number(input.age) || 28)));
  const role = correctBengali(String(input.role || 'নতুন গ্রামবাসী').trim()).slice(0, 50) || 'নতুন গ্রামবাসী';
  const seedKey = `${cleanName}|${role}|${opts.index}|${now}`;
  const r = prng(hashSeed(seedKey + '|draft'));
  const surname = cleanName.split(/\s+/).filter(Boolean).pop() || 'নতুন';
  const familyName = correctBengali(String(input.familyName || `${surname} পরিবার`).trim());
  const familyId = `fam-c-${hashSeed(familyName) % 100000}`;
  const locIds = VILLAGE_LOCATIONS.map((l) => l.id);
  const homeId = input.homeId && locIds.includes(input.homeId) ? input.homeId : locIds[opts.index % locIds.length];
  const para = PARAS[opts.index % PARAS.length];
  const { homeName } = homeDetails(homeId, para);
  const personality =
    input.personality && input.personality.length
      ? input.personality.map((p) => correctBengali(String(p)).trim()).filter(Boolean).slice(0, 4)
      : pickUnique(PERSONALITIES, 3, r);
  const preferColor = vividPhotoColor(input.photoPalette);
  const baseLook = makeLook({ gender, age, index: opts.index, seedKey, preferColor });
  const look: VillageLook = input.look
    ? {
        ...baseLook,
        ...input.look,
        palette: Array.from(
          new Set([
            input.look.skin || baseLook.skin,
            input.look.outfitPrimary || baseLook.outfitPrimary,
            input.look.topiColor || input.look.outfitAccent || baseLook.outfitAccent,
            baseLook.outfitAccent,
            OUTLINE,
          ]),
        ),
      }
    : baseLook;
  const autoVoice = makeVoice({ gender, age, seedKey });
  const voicePresetId = input.voicePresetId ?? autoVoice.voiceTraits.presetId;
  const voiceTraits: VoiceTraits = { ...autoVoice.voiceTraits, presetId: voicePresetId };
  const basePresetVoice = input.voicePresetId ? makeVoice({ gender, age, seedKey: seedKey + '|' + input.voicePresetId }) : null;
  if (input.voicePresetId && basePresetVoice) {
    voiceTraits.presetId = input.voicePresetId;
    // Reuse the matching preset description/traits while keeping a stable voice id prefix.
    voiceTraits.pitch = basePresetVoice.voiceTraits.pitch;
    voiceTraits.rate = basePresetVoice.voiceTraits.rate;
    voiceTraits.timbre = basePresetVoice.voiceTraits.timbre;
    voiceTraits.tone = basePresetVoice.voiceTraits.tone;
    voiceTraits.descriptionBn = basePresetVoice.voiceTraits.descriptionBn;
  }
  const voiceId = autoVoice.voiceId.replace(/^toonova-voice-[a-z-]+?-\d+$/, `toonova-voice-${voiceTraits.presetId}-${String(1 + (hashSeed(seedKey) % 9)).padStart(2, '0')}`);
  const isChild = age < 16;
  const actions =
    input.defaultActions && input.defaultActions.length
      ? input.defaultActions.slice(0, 6)
      : isChild
        ? ['হাঁটে', 'দৌড়ায়', 'কথা বলে', 'হাত নাড়ে']
        : pick(ACTIONS, r) === 'হাঁটে'
          ? ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'বসে']
          : ['হাঁটে', 'কথা বলে', 'হাত নাড়ে', 'মুখ ঘোরায়'];
  const bio = correctBengali(
    String(input.bio || '').trim() ||
      makeBio({ name: cleanName, age, role, familyName, homeName, personality, isChild }),
  ).slice(0, 500);
  return {
    id: `res-c-${String(opts.baseCount + opts.index + 1).padStart(3, '0')}-${(hashSeed(seedKey) % 900 + 100).toString(36)}`,
    sheetNo: `TOON-C-${String(opts.index + 1).padStart(3, '0')}`,
    name: cleanName,
    age,
    gender,
    role,
    roleKey: role,
    familyId,
    familyName,
    homeId,
    homeName,
    personality,
    bio,
    look,
    voiceId,
    voiceTraits,
    defaultActions: actions,
    source: opts.source,
    permanent: false,
    referencePhoto: input.referencePhoto,
    photoPalette: input.photoPalette,
    createdAt: now,
    updatedAt: now,
  };
}
