// Persistent world store shared by all modules. Lives in this browser's localStorage.
import { useEffect, useState } from 'react';
import type { Project } from '../../types';
import { BUILTIN_ACTORS } from '../actorData';
import { createBlankProject, loadCurrentProjectId, loadProjects, saveCurrentProjectId, saveProjects } from '../defaultData';
import { VILLAGE_STYLE, VILLAGE_LOCATIONS } from '../villageStyle';
import { buildResidentFromDraft, seedPermanentResidents, seedWorld, makeLook, makeVoice, hashSeed, prng, PERSONALITIES } from './seed';
import type { CharacterDraft, Resident, ResidentSource, ScenePlan, WorldState } from './types';

export { loadCurrentProjectId } from '../defaultData';

export const WORLD_KEY = 'toonova.world.v1';
const WORLD_EVENT = 'toonova:world';
const PROJECT_EVENT = 'toonova:projects';

let cached: WorldState | null = null;
let lastError: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* listener error */
    }
  });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(WORLD_EVENT));
}

function emitProjects() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROJECT_EVENT));
}

function writeWorld(next: WorldState) {
  cached = next;
  try {
    localStorage.setItem(WORLD_KEY, JSON.stringify(next));
    lastError = null;
  } catch (err) {
    console.error('World save failed', err);
    lastError = 'Browser storage is full. Remove a large reference photo or clear old items.';
  }
}

export function getWorldStorageError(): string | null {
  return lastError;
}

export function loadWorld(force = false): WorldState {
  if (cached && !force) return cached;
  let stored: WorldState | null = null;
  try {
    const raw = localStorage.getItem(WORLD_KEY);
    if (raw) stored = JSON.parse(raw) as WorldState;
  } catch {
    stored = null;
  }
  if (!stored || !Array.isArray(stored.residents) || !stored.residents.length) {
    const fresh = seedWorld();
    writeWorld(fresh);
    return fresh;
  }
  // Always keep the 11 village locations and the permanent style current.
  const seeds = seedPermanentResidents();
  const existingIds = new Set(stored.residents.map((r) => r && r.id));
  const missing = seeds.filter((s) => !existingIds.has(s.id));
  const residents = missing.length ? [...stored.residents, ...missing] : stored.residents;
  const next: WorldState = {
    ...stored,
    version: 1,
    styleId: VILLAGE_STYLE.id,
    styleName: VILLAGE_STYLE.name,
    styleNameBn: VILLAGE_STYLE.nameBn,
    locations: VILLAGE_LOCATIONS.map((l) => ({ ...l })),
    residents,
  };
  cached = next;
  if (missing.length) writeWorld(next);
  return next;
}

export function saveWorld(next: WorldState) {
  writeWorld({ ...next, updatedAt: Date.now() });
  emit();
}

export function resetWorldToTemplates(): WorldState {
  const fresh = seedWorld();
  writeWorld(fresh);
  emit();
  return fresh;
}

export function subscribeWorld(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useWorld(): WorldState {
  const [world, setWorld] = useState<WorldState>(() => loadWorld());
  useEffect(() => {
    const onChange = () => setWorld(loadWorld());
    listeners.add(onChange);
    window.addEventListener(WORLD_EVENT, onChange);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener(WORLD_EVENT, onChange);
    };
  }, []);
  return world;
}

function normalizeName(s: string) {
  return String(s || '').toLowerCase().replace(/[\s\u200c\u200d]+/g, ' ').trim();
}

export function getLocation(id: string) {
  return VILLAGE_LOCATIONS.find((l) => l.id === id) ?? VILLAGE_LOCATIONS[0];
}

export function findResidentByName(name: string): Resident | undefined {
  const q = normalizeName(name);
  if (!q) return undefined;
  const world = loadWorld();
  const exact = world.residents.find((r) => normalizeName(r.name) === q);
  if (exact) return exact;
  if (q.length < 3) return undefined;
  return world.residents.find((r) => {
    const n = normalizeName(r.name);
    const first = n.split(' ')[0];
    return n.includes(q) || q.includes(n) || (first.length >= 3 && (q === first || q.startsWith(first + ' ')));
  });
}

export function addResidentToWorld(input: CharacterDraft, source: ResidentSource = 'user'): Resident {
  const world = loadWorld();
  const permanentCount = world.residents.filter((r) => r.permanent).length;
  const addedCount = world.residents.filter((r) => !r.permanent).length;
  const resident = buildResidentFromDraft(input, {
    source,
    index: addedCount,
    baseCount: permanentCount + addedCount,
  });
  // Keep IDs unique even after restarts/time collisions.
  existing: while (world.residents.some((r) => r.id === resident.id)) {
    resident.id += 'x';
  }
  saveWorld({ ...world, residents: [...world.residents, resident] });
  return resident;
}

export function updateResident(id: string, patch: Partial<CharacterDraft> & Partial<Resident>): Resident | null {
  const world = loadWorld();
  const current = world.residents.find((r) => r.id === id);
  if (!current) return null;
  const nextLook = patch.look
    ? { ...current.look, ...(patch.look as Partial<Resident['look']>), palette: (patch.look as Partial<Resident['look']>).palette ?? current.look.palette }
    : current.look;
  const updated: Resident = {
    ...current,
    ...patch,
    id: current.id,
    sheetNo: current.sheetNo,
    permanent: current.permanent,
    source: current.source,
    createdAt: current.createdAt,
    look: nextLook,
    updatedAt: Date.now(),
  } as Resident;
  if (patch.gender && patch.gender !== current.gender) {
    const auto = makeVoice({ gender: updated.gender, age: updated.age, seedKey: `${updated.id}|voice-update` });
    updated.voiceId = auto.voiceId;
    updated.voiceTraits = { ...updated.voiceTraits, ...auto.voiceTraits };
    // Rebuild gender-specific headwear style without losing chosen colours.
    updated.look = makeLook({ gender: updated.gender, age: updated.age, index: hashSeed(updated.id) % 97, seedKey: updated.id, preferColor: current.look.outfitPrimary });
  } else if (patch.age !== undefined && Math.abs(updated.age - current.age) >= 8) {
    // Age group changed: refresh age-related look details but keep chosen palette colour.
    updated.look = makeLook({ gender: updated.gender, age: updated.age, index: hashSeed(updated.id) % 97, seedKey: updated.id, preferColor: current.look.outfitPrimary });
  }
  saveWorld({ ...world, residents: world.residents.map((r) => (r.id === id ? updated : r)) });
  return updated;
}

export function ensureResidentForName(
  name: string,
  hint: Partial<CharacterDraft> = {},
  source: ResidentSource = 'agent',
): Resident {
  const found = findResidentByName(name);
  if (found) return found;
  const clean = String(name || '').trim() || 'নতুন গ্রামবাসী';
  const isFemale = hint.gender
    ? hint.gender === 'female'
    : /(বেগম|খাতুন|আপা|মা|দিদি|নানী|নানি|বউ|মেয়ে|সুমি|রুবি|রেখা|রাহেলা|আয়েশা|ফাতেমা|মরিয়ম|নাসরিন|শিরিন|সাজেদা|সালমা|রোকেয়া|খাদিজা|আমিনা|সাবিনা|তাহমিনা|সাদিয়া)$/u.test(clean);
  const draft: CharacterDraft = {
    name: clean,
    age: hint.age ?? (isFemale ? 30 : 34),
    gender: isFemale ? 'female' : 'male',
    role: hint.role || 'নতুন গ্রামবাসী',
    familyName: hint.familyName,
    homeId: hint.homeId,
    personality: hint.personality && hint.personality.length ? hint.personality : undefined as unknown as string[],
    bio: hint.bio || `${clean} এই গল্পের প্রয়োজনে গ্রামে নতুন করে যুক্ত হয়েছেন।`,
    referencePhoto: hint.referencePhoto,
    photoPalette: hint.photoPalette,
  };
  if (!draft.personality || !draft.personality.length) {
    const r = prng(hashSeed(clean + '|agent-new'));
    draft.personality = [PERSONALITIES[Math.floor(r() * PERSONALITIES.length)], PERSONALITIES[Math.floor(r() * PERSONALITIES.length)], PERSONALITIES[Math.floor(r() * PERSONALITIES.length)]].filter((v, i, a) => a.indexOf(v) === i);
  }
  draft.bio = hint.bio || `${clean} এই গল্পের প্রয়োজনে গ্রামে নতুন করে যুক্ত হয়েছেন। পেশা ${draft.role}।`;
  return addResidentToWorld(draft, source);
}

/* ----------------------------- Projects and plans ----------------------------- */

function stampProject(project: Project): Project {
  return { ...project, updatedAt: Date.now() };
}

export function loadAgentProjects(): Project[] {
  const projects = loadProjects();
  return projects;
}

export function useProjects(): Project[] {
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  useEffect(() => {
    const onChange = () => setProjects(loadProjects());
    window.addEventListener(PROJECT_EVENT, onChange);
    return () => window.removeEventListener(PROJECT_EVENT, onChange);
  }, []);
  return projects;
}

export function setActiveProjectId(id: string) {
  try {
    saveCurrentProjectId(id);
  } catch {
    /* storage */
  }
  emitProjects();
}

export function getCurrentProject(): Project {
  const projects = loadProjects();
  const cid = loadCurrentProjectId();
  return projects.find((p) => p.id === cid) ?? projects[0];
}

export function savePlanToProject(plan: ScenePlan, projectId?: string): { project: Project; createdProject: boolean } {
  const projects = loadProjects();
  let target = projects.find((p) => p.id === projectId) ?? projects.find((p) => p.id === loadCurrentProjectId()) ?? projects[0];
  let createdProject = false;
  if (!target) {
    target = createBlankProject(BUILTIN_ACTORS[0], 1);
    target.name = 'Village story project';
    createdProject = true;
  }
  const stamped: ScenePlan = { ...plan, projectId: target.id, projectName: target.name, updatedAt: Date.now() };
  const history = [stamped, ...(target.planHistory || []).filter((p) => p.id !== stamped.id)].slice(0, 8);
  const updated: Project = { ...target, plan: stamped, planHistory: history, updatedAt: Date.now() };
  const exists = projects.some((p) => p.id === updated.id);
  const next = exists ? projects.map((p) => (p.id === updated.id ? updated : p)) : [...projects, updated];
  saveProjects(next);
  saveCurrentProjectId(updated.id);
  emitProjects();
  return { project: updated, createdProject };
}

export function updateSavedPlan(plan: ScenePlan): Project | null {
  const projects = loadProjects();
  const target = projects.find((p) => p.id === plan.projectId) ?? projects.find((p) => p.plan?.id === plan.id) ?? projects.find((p) => p.id === loadCurrentProjectId());
  if (!target) return null;
  const stamped: ScenePlan = { ...plan, projectId: target.id, projectName: target.name, updatedAt: Date.now() };
  const history = [stamped, ...(target.planHistory || []).filter((p) => p.id !== stamped.id)].slice(0, 8);
  const updated: Project = stampProject({ ...target, plan: stamped, planHistory: history });
  const next = projects.map((p) => (p.id === updated.id ? updated : p));
  saveProjects(next);
  emitProjects();
  return updated;
}

export function getLatestSavedPlan(projectId?: string): { plan: ScenePlan; project: Project } | null {
  const projects = loadProjects();
  if (projectId) {
    const p = projects.find((x) => x.id === projectId);
    if (p?.plan) return { plan: p.plan, project: p };
  }
  const cid = loadCurrentProjectId();
  const cur = projects.find((x) => x.id === cid);
  if (cur?.plan) return { plan: cur.plan, project: cur };
  const any = projects.find((x) => x.plan);
  if (any?.plan) return { plan: any.plan, project: any };
  for (const p of projects) {
    if (p.planHistory?.length) return { plan: p.planHistory[0], project: p };
  }
  return null;
}

export function listSavedPlanEntries(): { plan: ScenePlan; project: Project }[] {
  const out: { plan: ScenePlan; project: Project }[] = [];
  for (const p of loadProjects()) {
    if (p.plan) out.push({ plan: p.plan, project: p });
    for (const h of p.planHistory || []) {
      if (!p.plan || h.id !== p.plan.id) out.push({ plan: h, project: p });
    }
  }
  return out.sort((a, b) => (b.plan.updatedAt || 0) - (a.plan.updatedAt || 0));
}
