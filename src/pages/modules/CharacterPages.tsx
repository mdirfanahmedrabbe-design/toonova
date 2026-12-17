import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Download,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Type,
  Upload,
  UserPlus,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type { CharacterDraft, PhotoRig, PlanRunProgress, Resident, VillageLook } from '../../lib/world/types';
import { ACTIONS, HIJAB_COLORS, OUTFIT_COLORS, PERSONALITIES, SKIN_TONES, TOPI_COLORS, makeLook, makeVoice } from '../../lib/world/seed';
import { addResidentToWorld, updateResident, useWorld } from '../../lib/world/store';
import { VILLAGE_LOCATIONS } from '../../lib/villageStyle';
import { AllModelsFailedError, CancelledError } from '../../lib/agents/pool';
import { generateCharacterFromText, makeLocalCharacterDraft } from '../../lib/agents/engine';
import { compressPhoto } from '../../lib/media';
import { buildPhotoRigFromDataUrl, drawPhotoRigSheet, photoRigLookPatch } from '../../lib/video/photoRig';
import { VillageAvatar } from '../../components/modules/VillageArt';
import { LookSheet } from '../../components/modules/LookSheet';
import { AgentRunPanel } from '../../components/modules/PlanView';

const SOURCE_LABEL: Record<Resident['source'], string> = {
  template: 'Village template',
  user: 'Added by you',
  agent: 'Added by agents',
  photo: 'From photo',
  text: 'From text',
};

const VOICE_LABELS: Record<string, string> = {
  'gram-golpo': 'Warm storyteller (female)',
  meye: 'Warm female voice',
  chele: 'Clear male voice',
  baccha: 'Child voice',
  buro: 'Elder voice',
};

function downloadResidentSheet(r: Resident) {
  const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${r.sheetNo}-${r.name}.json`.replace(/\s+/g, '-');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Canvas view of a photo character's auto-built animation part sheet. */
function PhotoRigSheet({ rig, name }: { rig: PhotoRig; name?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const src = drawPhotoRigSheet(rig, 940, { name });
    canvas.width = src.width;
    canvas.height = src.height;
    const ctx = canvas.getContext('2d');
    if (ctx) { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(src, 0, 0); }
  }, [rig, name]);
  return <canvas ref={ref} className="rig-sheet-canvas" aria-label={`Animation part sheet for ${name || 'photo character'}: head, eyes, mouth, body, arms, hands, legs`} />;
}

export function ResidentSheetCard({ resident, actions }: { resident: Resident; actions?: React.ReactNode }) {
  const l = resident.look;
  return (
    <section className="mod-card sheet-card">
      <div className="sheet-top">
        <div className="sheet-portrait">
          <VillageAvatar resident={resident} size={150} />
          <span className="sheet-no">{resident.sheetNo}</span>
        </div>
        <div className="sheet-main">
          <div className="sheet-title">
            <div>
              <span className="eyebrow"><Users size={12} /> Character sheet</span>
              <h2>{resident.name}</h2>
              <p>{resident.age} years · {resident.gender === 'female' ? 'Woman/Girl' : 'Man/Boy'} · {resident.role}</p>
            </div>
            {actions && <div className="sheet-actions">{actions}</div>}
          </div>
          <div className="sheet-facts">
            <div><b>Family</b><span>{resident.familyName}</span></div>
            <div><b>Home</b><span>{resident.homeName}</span></div>
            <div><b>Source</b><span>{SOURCE_LABEL[resident.source]}{resident.permanent ? ' · permanent' : ' · added'}</span></div>
            <div><b>Permanent look</b><span>{l.outfitType.replace(/-/g, ' ')} · {l.headwear === 'hijab' ? 'hijab' : 'topi'} · {l.build} build</span></div>
          </div>
          <p className="sheet-bio">{resident.bio}</p>
          <div className="sheet-tags">
            {resident.personality.map((p) => <span key={p} className="mod-chip is-violet">{p}</span>)}
            {l.hasBeard && <span className="mod-chip">Beard</span>}
            {l.hasGlasses && <span className="mod-chip">Glasses</span>}
            {l.accessories.map((a) => <span key={a} className="mod-chip">{a}</span>)}
          </div>
        </div>
      </div>
      <div className="sheet-block look-sheet-block">
        <h4>Village look sheet</h4>
        <LookSheet resident={resident} width={660} height={392} />
        <p className="sheet-small">Flat colour, thick outline, expressive face, village clothes · three poses, five face moods and the permanent palette on the resident’s home-village backdrop.</p>
      </div>
      <div className="sheet-grid">
        <div className="sheet-block">
          <h4>Permanent palette</h4>
          <div className="sheet-swatches">
            {l.palette.map((c) => <span key={c} title={c} style={{ background: c }} />)}
          </div>
          <p className="sheet-small">Flat colour 2D · thick dark outlines · original Bangladeshi village style.</p>
        </div>
        <div className="sheet-block">
          <h4>Permanent voice</h4>
          <p><b>{resident.voiceId}</b></p>
          <p className="sheet-small">{VOICE_LABELS[resident.voiceTraits.presetId] || resident.voiceTraits.presetId} · pitch {resident.voiceTraits.pitch} · rate {resident.voiceTraits.rate}</p>
          <p className="sheet-small">{resident.voiceTraits.descriptionBn}</p>
        </div>
        <div className="sheet-block">
          <h4>Default actions</h4>
          <div className="sheet-tags">
            {resident.defaultActions.map((a) => <span key={a} className="mod-chip is-yellow">{a}</span>)}
          </div>
        </div>
        {resident.referencePhoto && (
          <div className="sheet-block">
            <h4>Photo reference</h4>
            <img className="sheet-photo" src={resident.referencePhoto} alt={`Reference photo for ${resident.name}`} />
            {resident.photoPalette && (
              <div className="sheet-swatches">
                {resident.photoPalette.map((c) => <span key={c} title={c} style={{ background: c }} />)}
              </div>
            )}
            <p className="sheet-small">Saved on this device with this character sheet. The palette and shape of this photo were auto-rigged into the animation part sheet below, so the character can act in videos.</p>
          </div>
        )}
      </div>
      <div className="sheet-block rig-sheet-block">
        <h4>Animation part sheet · auto-rig</h4>
        {resident.photoRig ? (
          <>
            <PhotoRigSheet rig={resident.photoRig} name={resident.name} />
            <p className="sheet-small">{resident.photoRig.noteBn}</p>
            <p className="sheet-small">{resident.photoRig.noteEn}</p>
          </>
        ) : (
          <p className="sheet-small">This resident uses the shared village character rig: head, eyes, mouth shapes (smile, laugh, lip sync), body, two-joint arms, hands and legs. Every one of the 20 body actions and 6 face moods works on this character. Upload a photo on the Photo To Character page to auto-build a custom part sheet from photo colours and shape.</p>
        )}
      </div>
    </section>
  );
}

/* ------------------------------ Resident editor ----------------------------- */

function Swatches({ colors, value, onChange }: { colors: string[]; value: string; onChange: (c: string) => void }) {
  return (
    <div className="swatch-row">
      {colors.map((c) => (
        <button key={c} type="button" className={`swatch ${value.toLowerCase() === c.toLowerCase() ? 'is-active' : ''}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={`Colour ${c}`} title={c} />
      ))}
    </div>
  );
}

function ResidentEditor({
  resident,
  isNew,
  onClose,
  onSaved,
}: {
  resident: Resident | null;
  isNew: boolean;
  onClose: () => void;
  onSaved: (r: Resident, message: string) => void;
}) {
  const world = useWorld();
  const baseLook = useMemo(
    () => resident?.look ?? makeLook({ gender: 'male', age: 28, index: world.residents.length, seedKey: `new-resident-${Date.now()}` }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resident?.id],
  );
  const [name, setName] = useState(resident?.name ?? '');
  const [age, setAge] = useState(resident?.age ?? 28);
  const [gender, setGender] = useState<'female' | 'male'>(resident?.gender ?? 'male');
  const [role, setRole] = useState(resident?.role ?? 'গ্রামবাসী');
  const [familyName, setFamilyName] = useState(resident?.familyName ?? '');
  const [homeId, setHomeId] = useState(resident?.homeId ?? 'tin-house');
  const [personality, setPersonality] = useState((resident?.personality ?? ['উষ্ণ ও যত্নশীল', 'পরিশ্রমী', 'সৎ']).join(', '));
  const [bio, setBio] = useState(resident?.bio ?? '');
  const [voicePresetId, setVoicePresetId] = useState<'gram-golpo' | 'meye' | 'chele' | 'baccha' | 'buro'>((resident?.voiceTraits.presetId || (gender === 'female' ? 'meye' : 'chele')) as 'gram-golpo' | 'meye' | 'chele' | 'baccha' | 'buro');
  const [actions, setActions] = useState<string[]>(resident?.defaultActions ?? ['হাঁটে', 'কথা বলে', 'হাত নাড়ে']);
  const [look, setLook] = useState<VillageLook>({ ...baseLook });
  const [error, setError] = useState<string | null>(null);

  const setLookPart = (patch: Partial<VillageLook>) => setLook((prev) => ({ ...prev, ...patch }));
  const toggleAction = (a: string) => setActions((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const save = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Please write a name.');
      return;
    }
    const traits = personality.split(/[,\n،]+/).map((s) => s.trim()).filter(Boolean).slice(0, 5);
    const draft: CharacterDraft = {
      name: cleanName,
      age: Math.max(5, Math.min(90, Number(age) || 28)),
      gender,
      role: role.trim() || 'গ্রামবাসী',
      familyName: familyName.trim() || undefined,
      homeId,
      personality: traits.length ? traits : ['উষ্ণ ও যত্নশীল'],
      bio: bio.trim(),
      voicePresetId,
      defaultActions: actions.length ? actions : ['হাঁটে', 'কথা বলে'],
      look: {
        ...look,
        headwear: gender === 'female' ? 'hijab' : 'topi',
        topiColor: gender === 'male' ? look.topiColor || look.outfitAccent : undefined,
        hijabStyle: gender === 'female' ? look.hijabStyle || 'rounded' : undefined,
        hasBeard: gender === 'male' ? look.hasBeard : false,
        palette: Array.from(new Set([look.skin, look.outfitPrimary, look.topiColor || look.outfitAccent, look.outfitAccent, '#2A1F2D'])),
      },
    };
    if (isNew || !resident) {
      const created = addResidentToWorld(draft, 'user');
      onSaved(created, `${created.name} added to the village.`);
      return;
    }
    const patch: Parameters<typeof updateResident>[1] = { ...draft, look: draft.look as VillageLook };
    if (voicePresetId !== resident.voiceTraits.presetId || gender !== resident.gender || draft.age !== resident.age) {
      const v = makeVoice({ gender, age: draft.age, seedKey: `${resident.id}|${voicePresetId}` });
      patch.voiceId = v.voiceId;
      patch.voiceTraits = { ...v.voiceTraits, presetId: voicePresetId };
    }
    const updated = updateResident(resident.id, patch);
    if (!updated) {
      setError('Could not save this resident.');
      return;
    }
    onSaved(updated, `${updated.name} updated.`);
  };

  return (
    <div className="mod-modal" role="dialog" aria-modal="true" aria-label={isNew ? 'Add resident' : `Edit ${resident?.name}`}>
      <div className="mod-modal-card is-wide">
        <div className="mod-modal-head">
          <div>
            <span className="eyebrow"><Pencil size={12} /> {isNew ? 'New resident' : 'Edit resident'}</span>
            <h2>{isNew ? 'Add a village resident' : resident?.name}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close editor"><X size={18} /></button>
        </div>
        <div className="editor-grid">
          <div className="editor-col">
            <h4>Person</h4>
            <label className="mod-field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. রাহেলা বেগম" /></label>
            <div className="mod-row">
              <label className="mod-field"><span>Age</span><input type="number" min={5} max={90} value={age} onChange={(e) => setAge(Number(e.target.value))} /></label>
              <label className="mod-field"><span>Gender</span><select value={gender} onChange={(e) => setGender(e.target.value as 'female' | 'male')}><option value="female">Female</option><option value="male">Male</option></select></label>
            </div>
            <label className="mod-field"><span>Role / work</span><input value={role} onChange={(e) => setRole(e.target.value)} maxLength={50} /></label>
            <div className="mod-row">
              <label className="mod-field"><span>Family name</span><input value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="e.g. মিয়া পরিবার" /></label>
              <label className="mod-field"><span>Home</span><select value={homeId} onChange={(e) => setHomeId(e.target.value)}>{VILLAGE_LOCATIONS.map((l) => <option key={l.id} value={l.id}>{l.nameBn}</option>)}</select></label>
            </div>
            <label className="mod-field"><span>Personality (comma separated)</span><input value={personality} onChange={(e) => setPersonality(e.target.value)} /></label>
            <label className="mod-field"><span>Short bio</span><textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Leave empty to write a template bio." /></label>
            <label className="mod-field"><span>Voice type</span><select value={voicePresetId} onChange={(e) => setVoicePresetId(e.target.value as 'gram-golpo' | 'meye' | 'chele' | 'baccha' | 'buro')}>{Object.entries(VOICE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <div className="mod-field"><span>Default actions</span><div className="chip-picker">{ACTIONS.map((a) => <button key={a} type="button" className={`sample-chip ${actions.includes(a) ? 'is-on' : ''}`} onClick={() => toggleAction(a)}>{a}</button>)}</div></div>
          </div>
          <div className="editor-col">
            <h4>Permanent look</h4>
            <div className="look-preview"><VillageAvatar resident={{ ...(resident as Resident), name: name || 'Preview', age, gender, look, id: resident?.id || 'preview', sheetNo: resident?.sheetNo || 'TOON-C-NEW', role, roleKey: role, familyId: '', familyName: '', homeId, homeName: '', personality: [], bio: '', voiceId: '', voiceTraits: resident?.voiceTraits || ({ presetId: 'meye', pitch: 1, rate: 1, timbre: '', tone: '', descriptionBn: '' } as Resident['voiceTraits']), defaultActions: [], source: 'user', permanent: false, createdAt: 0, updatedAt: 0 }} size={120} /></div>
            <div className="mod-field"><span>Skin tone</span><Swatches colors={SKIN_TONES} value={look.skin} onChange={(skin) => setLookPart({ skin })} /></div>
            <div className="mod-field"><span>Outfit colour</span><Swatches colors={OUTFIT_COLORS} value={look.outfitPrimary} onChange={(outfitPrimary) => setLookPart({ outfitPrimary })} /></div>
            <div className="mod-field"><span>{gender === 'female' ? 'Hijab colour' : 'Topi colour'}</span><Swatches colors={gender === 'female' ? HIJAB_COLORS : TOPI_COLORS} value={gender === 'female' ? look.outfitAccent : look.topiColor || look.outfitAccent} onChange={(c) => setLookPart(gender === 'female' ? { outfitAccent: c } : { topiColor: c })} /></div>
            <div className="mod-row">
              <label className="mod-field"><span>Build</span><select value={look.build} onChange={(e) => setLookPart({ build: e.target.value as VillageLook['build'] })}><option value="slim">Slim</option><option value="average">Average</option><option value="sturdy">Sturdy</option></select></label>
              <label className="mod-field"><span>Outfit</span><select value={look.outfitType} onChange={(e) => setLookPart({ outfitType: e.target.value as VillageLook['outfitType'] })}><option value="panjabi-topi">Panjabi + topi</option><option value="salwar-hijab">Salwar + hijab</option><option value="saree-hijab">Saree + hijab</option><option value="child-kurta">Child kurta</option><option value="child-frock">Child frock</option></select></label>
            </div>
            <div className="mod-checks">
              <label><input type="checkbox" checked={look.hasBeard} disabled={gender === 'female'} onChange={(e) => setLookPart({ hasBeard: e.target.checked })} /> Beard</label>
              <label><input type="checkbox" checked={look.hasGlasses} onChange={(e) => setLookPart({ hasGlasses: e.target.checked })} /> Glasses</label>
              <label><input type="checkbox" checked={look.ageLines} onChange={(e) => setLookPart({ ageLines: e.target.checked })} /> Age lines</label>
            </div>
            <p className="mod-fine">Village style rule: women and girls wear a hijab with face and hands visible, no flowers on the head. Men and boys wear panjabi and topi. Flat colours, thick outlines.</p>
          </div>
        </div>
        {error && <p className="mod-inline-error"><AlertTriangle size={14} /> {error}</p>}
        <div className="mod-modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={save}><Check size={15} /> {isNew ? 'Add resident' : 'Save changes'}</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- My Character ------------------------------- */

type FilterKey = 'all' | 'women' | 'men' | 'children' | 'elders' | 'added';

export function MyCharacterPage() {
  const world = useWorld();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [visible, setVisible] = useState(24);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ resident: Resident | null; isNew: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return world.residents.filter((r) => {
      if (filter === 'women' && r.gender !== 'female') return false;
      if (filter === 'men' && r.gender !== 'male') return false;
      if (filter === 'children' && r.age >= 16) return false;
      if (filter === 'elders' && r.age < 55) return false;
      if (filter === 'added' && r.permanent) return false;
      if (!q) return true;
      return [r.name, r.role, r.homeName, r.familyName, r.bio, ...r.personality].some((v) => v.toLowerCase().includes(q));
    });
  }, [world.residents, query, filter]);

  useEffect(() => setVisible(24), [query, filter]);
  const shown = filtered.slice(0, visible);
  const sheet = sheetId ? world.residents.find((r) => r.id === sheetId) ?? null : null;
  const added = world.residents.filter((r) => !r.permanent).length;

  return (
    <div className="mod-page">
      <header className="mod-page-head">
        <span className="eyebrow"><Users size={12} /> Persistent village world</span>
        <h1>My Character</h1>
        <p>All 100 permanent village residents live here with their saved character sheets: a village-style full-body look sheet (flat colour, thick outline, expressive face, village clothes), family, home, personality, voice and default actions. View or edit anyone, add your own, or let agents add a resident when a story needs one.</p>
        <div className="mod-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => setEditor({ resident: null, isNew: true })}><UserPlus size={15} /> Add resident</button>
          <a href="#/app/text-to-character" className="btn btn-secondary"><Type size={15} /> Create from text with agents</a>
          <a href="#/app/photo-to-character" className="btn btn-secondary"><Camera size={15} /> Create from photo</a>
        </div>
      </header>

      {notice && <div className="mod-notice" role="status"><Check size={14} /> {notice}</div>}

      <section className="mod-card char-toolbar">
        <div className="char-stats">
          <span><b>{world.residents.length}</b> residents</span>
          <span><b>100</b> permanent templates</span>
          <span><b>{added}</b> added</span>
          <span><b>{world.locations.length}</b> village locations</span>
        </div>
        <div className="char-search">
          <Search size={15} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, role, home, family or personality…" aria-label="Search residents" />
          {query && <button type="button" className="icon-btn icon-btn-sm" onClick={() => setQuery('')} aria-label="Clear search"><X size={13} /></button>}
        </div>
        <div className="filter-chips">
          {([['all', 'All'], ['women', 'Women & girls'], ['men', 'Men & boys'], ['children', 'Children'], ['elders', 'Elders'], ['added', 'Added residents']] as [FilterKey, string][]).map(([k, label]) => (
            <button key={k} type="button" className={`sample-chip ${filter === k ? 'is-on' : ''}`} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
      </section>

      {shown.length === 0 ? (
        <div className="mod-empty">
          <span className="mod-empty-icon"><Users size={22} /></span>
          <h3>No residents match</h3>
          <p>Try a different search or filter. You can also add a new resident.</p>
          <button type="button" className="btn btn-primary" onClick={() => { setQuery(''); setFilter('all'); }}>Clear filters</button>
        </div>
      ) : (
        <div className="resident-grid">
          {shown.map((r) => (
            <article key={r.id} className="mod-card resident-card">
              <button type="button" className="resident-main" onClick={() => setSheetId(r.id)} title={`View ${r.name}'s character sheet`}>
                <span className="resident-look"><LookSheet resident={r} compact width={124} height={132} /></span>
                <span className="resident-info">
                  <strong>{r.name}</strong>
                  <small>{r.age} · {r.role}</small>
                  <small>{r.homeName}</small>
                  <span className={`source-tag is-${r.source}`}>{SOURCE_LABEL[r.source]}</span>
                </span>
              </button>
              <div className="resident-actions">
                <button type="button" className="btn btn-xs btn-secondary" onClick={() => setSheetId(r.id)}>View sheet</button>
                <button type="button" className="icon-btn icon-btn-sm" onClick={() => setEditor({ resident: r, isNew: false })} aria-label={`Edit ${r.name}`} title="Edit resident"><Pencil size={13} /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {filtered.length > visible && (
        <div className="mod-more">
          <button type="button" className="btn btn-secondary" onClick={() => setVisible((v) => v + 24)}>Show more residents ({visible} of {filtered.length})</button>
        </div>
      )}

      {sheet && (
        <div className="mod-modal" role="dialog" aria-modal="true" aria-label={`${sheet.name} character sheet`}>
          <div className="mod-modal-card is-wide">
            <div className="mod-modal-head">
              <div><span className="eyebrow"><Users size={12} /> Resident sheet</span><h2>{sheet.name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setSheetId(null)} aria-label="Close character sheet"><X size={18} /></button>
            </div>
            <ResidentSheetCard
              resident={sheet}
              actions={
                <>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadResidentSheet(sheet)}><Download size={14} /> Sheet JSON</button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => { setEditor({ resident: sheet, isNew: false }); setSheetId(null); }}><Pencil size={14} /> Edit resident</button>
                </>
              }
            />
          </div>
        </div>
      )}

      {editor && (
        <ResidentEditor
          resident={editor.resident}
          isNew={editor.isNew}
          onClose={() => setEditor(null)}
          onSaved={(r, message) => {
            setEditor(null);
            setNotice(message);
            setSheetId(r.id);
          }}
        />
      )}
    </div>
  );
}

/* --------------------------- Photo To Character ----------------------------- */

export function PhotoToCharacterPage() {
  const [preview, setPreview] = useState<string | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState(28);
  const [gender, setGender] = useState<'female' | 'male'>('male');
  const [role, setRole] = useState('গ্রামবাসী');
  const [homeId, setHomeId] = useState('tin-house');
  const [personality, setPersonality] = useState('উষ্ণ ও যত্নশীল, পরিশ্রমী, সৎ');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Resident | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rig, setRig] = useState<PhotoRig | null>(null);
  const [rigBusy, setRigBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Rebuild the auto-rig whenever the photo, age or gender changes so the part sheet always matches.
  useEffect(() => {
    if (!preview) { setRig(null); return; }
    let alive = true;
    setRigBusy(true);
    buildPhotoRigFromDataUrl(preview, palette, gender, Math.max(5, Math.min(90, Number(age) || 28)))
      .then((r) => { if (alive) setRig(r); })
      .catch(() => undefined)
      .finally(() => { if (alive) setRigBusy(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, palette, gender, age]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    setCreated(null);
    try {
      const result = await compressPhoto(file);
      setPreview(result.dataUrl);
      setPalette(result.palette);
      setFileName(file.name);
      if (!name.trim()) setName(file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 40) || 'নতুন গ্রামবাসী');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this photo.');
    } finally {
      setBusy(false);
    }
  };

  const create = () => {
    if (!preview) {
      setError('Choose a photo first.');
      return;
    }
    if (!name.trim()) {
      setError('Please write a name for this character.');
      return;
    }
    const traits = personality.split(/[,\n،]+/).map((s) => s.trim()).filter(Boolean).slice(0, 5);
    const resident = addResidentToWorld(
      {
        name: name.trim(),
        age: Math.max(5, Math.min(90, Number(age) || 28)),
        gender,
        role: role.trim() || 'গ্রামবাসী',
        homeId,
        personality: traits.length ? traits : ['উষ্ণ ও যত্নশীল'],
        bio: `${name.trim()} গ্রামের নতুন সদস্য। তার ছবির রঙ ও আকার থেকে অটো-রিগ তৈরি করা হয়েছে, তাই সে ভিডিওতে অভিনয় করতে পারে।`,
        referencePhoto: preview,
        photoPalette: palette,
      },
      'photo',
    );
    // Attach the auto-rig and tint the permanent village look with the photo colours.
    const withRig = rig
      ? updateResident(resident.id, { photoRig: rig, look: { ...resident.look, ...photoRigLookPatch(rig, resident.look) } as VillageLook }) || resident
      : resident;
    setCreated(withRig);
    setNotice(`${withRig.name} created from a photo with an auto-rig (${rig ? rig.parts.length : 0} animation parts) and saved to the village.`);
    setError(null);
  };

  const reset = () => {
    setPreview(null);
    setPalette([]);
    setFileName('');
    setName('');
    setAge(28);
    setGender('male');
    setRole('গ্রামবাসী');
    setHomeId('tin-house');
    setPersonality('উষ্ণ ও যত্নশীল, পরিশ্রমী, সৎ');
    setCreated(null);
    setRig(null);
    setNotice(null);
    setError(null);
  };

  return (
    <div className="mod-page">
      <header className="mod-page-head">
        <span className="eyebrow"><Camera size={12} /> Photo To Character Creation</span>
        <h1>Photo To Character</h1>
        <p>Upload a photo to create a village resident. The photo is resized and saved on this device as the character reference. Right after upload, the photo’s palette and silhouette shape are analysed and an animation part sheet is built automatically — head, eyes, three mouth shapes, body, arms, hands and legs — and the village look is tinted with the photo colours so the new character can act in videos.</p>
        <p className="mod-stage-note"><Check size={14} /> Auto-rig: the part sheet below is built from the photo’s own colours and shape (skin, hair, outfit, face shape, build). It is saved with the character and shown on My Character.</p>
      </header>

      {notice && <div className="mod-notice" role="status"><Check size={14} /> {notice}</div>}

      <section className="mod-card gen-card">
        <div className="photo-grid">
          <div>
            <div
              className={`photo-drop ${preview ? 'has-photo' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); void handleFile(e.dataTransfer.files?.[0]); }}
            >
              {preview ? (
                <>
                  <img src={preview} alt="Uploaded character reference" />
                  <span className="photo-file"><ImageIcon size={13} /> {fileName}</span>
                </>
              ) : (
                <>
                  <span className="mod-empty-icon"><Upload size={22} /></span>
                  <b>Drop a photo here or choose a file</b>
                  <small>JPG, PNG or WebP · up to 10 MB · stays on this device</small>
                </>
              )}
            </div>
            <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => void handleFile(e.target.files?.[0])} />
            <div className="gen-actions">
              <button type="button" className="btn btn-secondary btn-full" onClick={() => inputRef.current?.click()} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {preview ? 'Replace photo' : 'Choose photo'}</button>
            </div>
            {palette.length > 0 && (
              <div className="photo-palette">
                <span>Photo palette</span>
                <div className="sheet-swatches">{palette.map((c) => <span key={c} title={c} style={{ background: c }} />)}</div>
              </div>
            )}
            {rig && (
              <div className="photo-rig-preview">
                <span className="photo-rig-title">{rigBusy ? <><Loader2 size={13} className="spin" /> Building animation part sheet…</> : <><Check size={13} /> Auto-rig ready · {rig.parts.length} parts</>}</span>
                <PhotoRigSheet rig={rig} name={name || undefined} />
                <p className="mod-fine">{rig.faceShape} face · {rig.build} build · skin {rig.skin} · hair {rig.hair} · outfit {rig.outfitPrimary} + {rig.outfitAccent}</p>
              </div>
            )}
          </div>
          <div className="editor-col">
            <label className="mod-field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. রাহেলা বেগম" /></label>
            <div className="mod-row">
              <label className="mod-field"><span>Age</span><input type="number" min={5} max={90} value={age} onChange={(e) => setAge(Number(e.target.value))} /></label>
              <label className="mod-field"><span>Gender</span><select value={gender} onChange={(e) => setGender(e.target.value as 'female' | 'male')}><option value="female">Female</option><option value="male">Male</option></select></label>
            </div>
            <div className="mod-row">
              <label className="mod-field"><span>Role / work</span><input value={role} onChange={(e) => setRole(e.target.value)} maxLength={50} /></label>
              <label className="mod-field"><span>Home</span><select value={homeId} onChange={(e) => setHomeId(e.target.value)}>{VILLAGE_LOCATIONS.map((l) => <option key={l.id} value={l.id}>{l.nameBn}</option>)}</select></label>
            </div>
            <label className="mod-field"><span>Personality (comma separated)</span><input value={personality} onChange={(e) => setPersonality(e.target.value)} /></label>
            {error && <p className="mod-inline-error"><AlertTriangle size={14} /> {error}</p>}
            <div className="gen-actions">
              <button type="button" className="btn btn-primary btn-full" onClick={create} disabled={busy || !preview}><Sparkles size={15} /> Create resident from photo</button>
              {created && <button type="button" className="btn btn-secondary btn-full" onClick={reset}><Plus size={14} /> Create another</button>}
            </div>
            <p className="mod-fine">No account and no upload. The photo is compressed to a small reference image and saved in this browser with the character sheet.</p>
          </div>
        </div>
      </section>

      {created && (
        <>
          <ResidentSheetCard resident={created} actions={<a href="#/app/characters" className="btn btn-sm btn-secondary"><Users size={14} /> Open My Character</a>} />
        </>
      )}
    </div>
  );
}

/* --------------------------- Text To Character ------------------------------ */

export function TextToCharacterPage() {
  const [description, setDescription] = useState('');
  const [homeOverride, setHomeOverride] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<PlanRunProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<Resident | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const createFromDraft = (draft: CharacterDraft, source: 'text', message: string) => {
    const resident = addResidentToWorld({ ...draft, homeId: homeOverride || draft.homeId }, source);
    setCreated(resident);
    setNotice(message);
    setError(null);
  };

  const run = async (useLocal = false) => {
    const text = description.trim();
    if (!text) {
      setError('Describe the character first. For example: “A kind elderly fisherman named ইউসুফ who lives near the pond and tells funny stories.”');
      return;
    }
    setRunning(true);
    setError(null);
    setNotice(null);
    setProgress(null);
    try {
      if (useLocal) {
        const draft = makeLocalCharacterDraft(text);
        createFromDraft(draft, 'text', `${draft.name} created from a local draft (no AI). You can edit the sheet in My Character.`);
        setProgress({ phase: 'done', message: 'Local character draft ready.', roles: [], logs: [] });
      } else {
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        const result = await generateCharacterFromText(text, { onProgress: setProgress, signal: ctrl.signal });
        createFromDraft(result.draft, 'text', `${result.draft.name} created by the character agents and saved to the village.`);
      }
    } catch (err) {
      if (err instanceof AllModelsFailedError) setError(err.honestBn);
      else if (err instanceof CancelledError) setNotice('Run stopped. Your description is still here.');
      else setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="mod-page">
      <header className="mod-page-head">
        <span className="eyebrow"><Type size={12} /> Text To Character Creation</span>
        <h1>Text To Character</h1>
        <p>Describe a village person in one or two sentences. The character agents pick a name, age, role, home, personality, bio, voice type and default actions, then save a permanent character sheet to the village world.</p>
      </header>

      {notice && <div className="mod-notice" role="status"><Check size={14} /> {notice}</div>}

      <section className="mod-card gen-card">
        <div className="gen-grid">
          <div className="gen-main">
            <label className="mod-field">
              <span>Describe the character</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} disabled={running} placeholder="Example: A kind elderly fisherman named ইউসুফ, 62 years old, lives near the pond, loves telling funny stories to children." aria-label="Character description" />
            </label>
            <div className="gen-samples">
              <span>Try:</span>
              {[
                'A kind elderly fisherman named ইউসুফ who lives near the pond and tells funny stories',
                'মেয়েটির নাম রাহেলা, বয়স ১২ বছর, স্কুলে পড়ে আর ছবি আঁকতে ভালোবাসে',
                'A cheerful tea-stall owner named করিম, 45, famous for his warm smile and sweet tea',
              ].map((s) => <button key={s} type="button" className="sample-chip" onClick={() => setDescription(s)} disabled={running}>{s}</button>)}
            </div>
          </div>
          <div className="gen-side">
            <label className="mod-field">
              <span>Home (optional)</span>
              <select value={homeOverride} onChange={(e) => setHomeOverride(e.target.value)} disabled={running}>
                <option value="">Let the agents choose</option>
                {VILLAGE_LOCATIONS.map((l) => <option key={l.id} value={l.id}>{l.nameBn}</option>)}
              </select>
            </label>
            <div className="gen-actions">
              {running ? (
                <button type="button" className="btn btn-secondary btn-full" onClick={() => abortRef.current?.abort()}><X size={14} /> Stop run</button>
              ) : (
                <button type="button" className="btn btn-primary btn-full" onClick={() => void run(false)}><Sparkles size={15} /> Create resident with agents</button>
              )}
              <button type="button" className="btn btn-secondary btn-full" onClick={() => void run(true)} disabled={running}><Wand2 size={14} /> Local draft (no AI)</button>
            </div>
            <p className="mod-fine">No API key needed. The free pool rotates automatically. If every model is busy, you get an honest Bengali message and can still make a local draft.</p>
          </div>
        </div>
      </section>

      {progress && <AgentRunPanel progress={progress} running={running} />}
      {error && (
        <div className="mod-error" role="alert">
          <div className="mod-error-head"><AlertTriangle size={17} /><b>The free models did not answer</b></div>
          <p lang="bn">{error}</p>
          <div className="mod-error-actions">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => void run(false)}><Sparkles size={14} /> Try again</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void run(true)}><Wand2 size={14} /> Create a local character (no AI)</button>
          </div>
        </div>
      )}

      {created ? (
        <ResidentSheetCard
          resident={created}
          actions={
            <>
              <a href="#/app/characters" className="btn btn-sm btn-secondary"><Users size={14} /> Open My Character</a>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => { setCreated(null); setDescription(''); setNotice(null); setProgress(null); }}><Plus size={14} /> Create another</button>
            </>
          }
        />
      ) : (
        !running && (
          <div className="mod-empty">
            <span className="mod-empty-icon"><Type size={22} /></span>
            <h3>No character created yet</h3>
            <p>Describe a person above. The coordinator picks character roles, runs them in parallel, and saves the new resident with a permanent look, voice and default actions.</p>
          </div>
        )
      )}
    </div>
  );
}
