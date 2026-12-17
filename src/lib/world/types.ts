export type ResidentSource = 'template' | 'user' | 'agent' | 'photo' | 'text';

export interface VillageLook {
  skin: string;
  outfitPrimary: string;
  outfitAccent: string;
  headwear: 'hijab' | 'topi';
  hijabStyle?: 'rounded' | 'long';
  topiColor?: string;
  hasBeard: boolean;
  beardColor?: string;
  hasGlasses: boolean;
  faceShape: 'round' | 'oval' | 'soft-square';
  eyeStyle: 'round' | 'almond' | 'smiling';
  build: 'slim' | 'average' | 'sturdy';
  ageLines: boolean;
  outfitType: 'panjabi-topi' | 'saree-hijab' | 'salwar-hijab' | 'child-kurta' | 'child-frock';
  /** Optional village clothing style override used by the rig. */
  style?: 'lungi' | 'panjabi' | 'saree' | 'frock' | 'kurta';
  accessories: string[];
  palette: string[];
}

export interface VoiceTraits {
  presetId: 'gram-golpo' | 'meye' | 'chele' | 'baccha' | 'buro';
  pitch: number;
  rate: number;
  timbre: string;
  tone: string;
  descriptionBn: string;
}

export interface Resident {
  id: string;
  sheetNo: string;
  name: string;
  age: number;
  gender: 'female' | 'male';
  role: string;
  roleKey: string;
  familyId: string;
  familyName: string;
  homeId: string;
  homeName: string;
  personality: string[];
  bio: string;
  look: VillageLook;
  voiceId: string;
  voiceTraits: VoiceTraits;
  defaultActions: string[];
  source: ResidentSource;
  permanent: boolean;
  referencePhoto?: string;
  photoPalette?: string[];
  /** Stage 4: auto-built animation part sheet for photo / user characters. */
  photoRig?: PhotoRig;
  createdAt: number;
  updatedAt: number;
}

/* ------------------------------ Photo auto-rig ------------------------------ */

export type PhotoRigPartKind = 'head' | 'eye' | 'mouth' | 'body' | 'arm' | 'hand' | 'leg';

/** One drawable animation part built from the uploaded photo's palette and shape. */
export interface PhotoRigPart {
  id: string;
  labelBn: string;
  labelEn: string;
  kind: PhotoRigPartKind;
  /** Colours used by this part (from the photo palette). */
  colors: string[];
  /** Part box in rig units (full figure is 200 wide x 330 tall). */
  x: number;
  y: number;
  w: number;
  h: number;
  detail: string;
}

/** Auto-built part sheet so an uploaded photo can act in videos with the village rig. */
export interface PhotoRig {
  version: 1;
  builtAt: number;
  palette: string[];
  skin: string;
  hair: string;
  outfitPrimary: string;
  outfitAccent: string;
  outline: string;
  faceShape: 'round' | 'oval' | 'soft-square';
  build: 'slim' | 'average' | 'sturdy';
  gender: 'female' | 'male';
  /** Short Bangla + English note on how the rig was derived from the photo. */
  noteBn: string;
  noteEn: string;
  parts: PhotoRigPart[];
}

export interface VillageLocation {
  id: string;
  name: string;
  nameBn: string;
  kind: string;
  descriptionBn: string;
  promptEn: string;
  palette: [string, string, string];
}

export interface WorldState {
  version: number;
  styleId: string;
  styleName: string;
  styleNameBn: string;
  seededAt: number;
  updatedAt: number;
  residents: Resident[];
  locations: VillageLocation[];
}

export interface DialogueLine {
  speaker: string;
  characterId?: string;
  text: string;
  emotion: string;
  /** Full-body action the speaker performs while saying this line (Bangla or English action name). */
  action?: string;
  /** Video Clone: optional dialogue start/end time inside the shot (seconds). */
  start?: number;
  end?: number;
}

export interface NewResidentDraft {
  name: string;
  age?: number;
  gender?: 'female' | 'male';
  role?: string;
  personality?: string[];
  reason?: string;
}

export interface PlanScene {
  id: string;
  index: number;
  title: string;
  start: number;
  duration: number;
  locationId: string;
  locationName: string;
  locationNameBn: string;
  summary: string;
  narration: string;
  dialogue: DialogueLine[];
  characterIds: string[];
  characterNames: string[];
  emotion: string;
  actions: string[];
  shot: string;
  camera: string;
  backgroundPrompt: string;
  style: string;
  newResidents?: NewResidentDraft[];
}

export interface AgentRunRole {
  roleId: string;
  name: string;
  nameBn: string;
  category: string;
  task: string;
  status: 'pending' | 'running' | 'done' | 'fallback' | 'failed';
  note?: string;
  model?: string;
  ms?: number;
}

export interface EditPlanCut {
  id: string;
  sceneIndex: number;
  title: string;
  inPoint: number;
  outPoint: number;
  duration: number;
  transition: string;
  caption?: string;
  audioCue?: string;
  note: string;
}

export interface EditPlan {
  id: string;
  title: string;
  summary: string;
  pacing: string;
  targetDuration: number;
  cuts: EditPlanCut[];
  musicCues: { at: number; cue: string }[];
  captions: { at: number; text: string }[];
  exportTargets: string[];
  agentsUsed: AgentRunRole[];
  source: 'agents' | 'local-draft';
  modelUsed: string;
  createdAt: number;
}

export interface ScenePlan {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  logline: string;
  moral: string;
  style: string;
  styleName: string;
  styleNameBn: string;
  sourceModule: 'agentics' | 'story-to-video' | 'text-to-video' | 'video-to-video' | 'video-editing';
  sourceInstruction: string;
  source: 'agents' | 'local-draft' | 'video-analysis' | 'video-url';
  language: string;
  createdAt: number;
  updatedAt: number;
  totalDuration: number;
  scenes: PlanScene[];
  characterIds: string[];
  characterNames: string[];
  locationIds: string[];
  locationNames: string[];
  agentsUsed: AgentRunRole[];
  coordinatorNote: string;
  modelUsed: string;
  notes: string[];
  newResidentIds?: string[];
  reference?: {
    kind: 'upload' | 'url';
    label: string;
    duration?: number;
    analyzed?: boolean;
    note?: string;
  };
  editPlan?: EditPlan;
}

export interface PlanRunProgress {
  phase: 'coordinating' | 'running' | 'merging' | 'saving' | 'done' | 'error';
  message: string;
  roles: AgentRunRole[];
  modelUsed?: string;
  note?: string;
  fallback?: boolean;
  error?: string;
  honestBn?: string;
  logs?: string[];
}

export interface CharacterDraft {
  name: string;
  age: number;
  gender: 'female' | 'male';
  role: string;
  familyName?: string;
  homeId?: string;
  personality: string[];
  bio: string;
  lookNotes?: string;
  look?: Partial<VillageLook>;
  referencePhoto?: string;
  photoPalette?: string[];
  voicePresetId?: VoiceTraits['presetId'];
  defaultActions?: string[];
}

export type ShotSize = 'close-up' | 'medium' | 'wide';

export interface VideoSegment {
  index: number;
  start: number;
  end: number;
  duration: number;
  brightness: number;
  hueName: string;
  color: string;
  cutScore: number;
  /** Stage 4: estimated shot size from frame detail density (heuristic). */
  shotSize?: ShotSize;
  shotSizeBn?: string;
  /** Stage 4: average frame-to-frame pixel motion inside the segment (0 = still). */
  motion?: number;
  motionLabel?: string;
  /** Stage 4: voice-band audio energy suggests someone speaks in this segment. */
  speechLikely?: boolean;
  speechRatio?: number;
}

export interface VideoAudioAnalysis {
  present: boolean;
  speechLikely: boolean;
  speechRatio: number;
  peak: number;
  note: string;
  segmentSpeech: { start: number; end: number; ratio: number }[];
}

export interface VideoAnalysis {
  duration: number;
  width: number;
  height: number;
  segments: VideoSegment[];
  sampled: number;
  method: string;
  /** Stage 4: dominant colours across the reference. */
  palette?: string[];
  motionLevel?: number;
  motionLabel?: string;
  audio?: VideoAudioAnalysis;
}
