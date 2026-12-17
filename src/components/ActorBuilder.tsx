import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Check, Dices, X } from 'lucide-react';
import type { Actor, Expression } from '../types';
import {
  BODY_OPTIONS,
  BROW_OPTIONS,
  EYE_COLORS,
  EYE_OPTIONS,
  HAIR_COLORS,
  HAIR_OPTIONS,
  NEW_ACTOR_BASE,
  OUTFIT_COLORS,
  OUTFIT_OPTIONS,
  REST_MOUTH_OPTIONS,
  SKIN_TONES,
} from '../lib/actorData';
import { uid } from '../lib/timeline';
import { CharacterPreview } from './ActorCanvas';

const TEST_EXPRESSIONS: { id: Expression; label: string }[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'sad', label: 'Sad' },
  { id: 'angry', label: 'Angry' },
  { id: 'blink', label: 'Blink' },
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export interface ActorBuilderProps {
  initial: Actor | null;
  canCreate: boolean;
  onClose: () => void;
  onSave: (actor: Actor, useInStudio: boolean) => void;
}

export function ActorBuilder({ initial, canCreate, onClose, onSave }: ActorBuilderProps) {
  const isNew = !initial;
  const [draft, setDraft] = useState<Actor>(() =>
    initial
      ? { ...initial }
      : { ...NEW_ACTOR_BASE, id: uid('actor'), name: '', createdAt: Date.now() },
  );
  const [testExpr, setTestExpr] = useState<Expression>('neutral');
  const [testJaw, setTestJaw] = useState(0);

  const blocked = isNew && !canCreate;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = <K extends keyof Actor>(key: K, value: Actor[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const randomize = () => {
    setDraft((d) => ({
      ...d,
      body: pick(BODY_OPTIONS).id,
      skin: pick(SKIN_TONES).value,
      hair: pick(HAIR_OPTIONS).id,
      hairColor: pick(HAIR_COLORS).value,
      eyes: pick(EYE_OPTIONS).id,
      eyeColor: pick(EYE_COLORS).value,
      brows: pick(BROW_OPTIONS).id,
      mouth: pick(REST_MOUTH_OPTIONS).id,
      outfit: pick(OUTFIT_OPTIONS).id,
      outfitColor: pick(OUTFIT_COLORS).value,
    }));
    setTestExpr(pick(TEST_EXPRESSIONS).id);
  };

  const save = (useInStudio: boolean) => {
    if (blocked) return;
    onSave({ ...draft, name: draft.name.trim() || 'Untitled actor' }, useInStudio);
  };

  const previewMouth = useMemo(() => (testJaw > 0.1 ? 'A' : 'closed'), [testJaw]) as 'A' | 'closed';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="builder-title">
      <div className="builder-card">
        <header className="builder-head">
          <div>
            <span className="eyebrow">Actor builder</span>
            <h2 id="builder-title">{isNew ? 'Build a new cast member' : `Edit ${initial.name}`}</h2>
          </div>
          <div className="builder-head-actions">
            <button type="button" className="btn btn-sm btn-ghost" onClick={randomize}><Dices size={15} /> Surprise me</button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close actor builder"><X size={18} /></button>
          </div>
        </header>

        <div className="builder-body">
          <div className="builder-preview">
            <div className="builder-canvas-wrap">
              <CharacterPreview actor={draft} expression={testExpr} jaw={testJaw} mouth={previewMouth} width={400} height={470} />
            </div>
            <div className="builder-test">
              <span className="builder-test-label">Test the rig</span>
              <div className="builder-test-btns">
                {TEST_EXPRESSIONS.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    className={`mini-pill ${testExpr === ex.id ? 'is-active' : ''}`}
                    onClick={() => setTestExpr(ex.id)}
                    aria-pressed={testExpr === ex.id}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
              <label className="slider-row">
                <span>Jaw</span>
                <input type="range" min={0} max={1} step={0.01} value={testJaw} onChange={(e) => setTestJaw(Number(e.target.value))} aria-label="Test jaw opening" />
                <b>{Math.round(testJaw * 100)}%</b>
              </label>
            </div>
          </div>

          <div className="builder-form">
            <label className="form-label">
              Actor name
              <input
                type="text"
                value={draft.name}
                maxLength={28}
                placeholder="Name your actor, e.g. Pippa"
                onChange={(e) => set('name', e.target.value)}
                autoFocus
              />
            </label>

            <section className="builder-section">
              <h3>Body proportions</h3>
              <div className="chip-row">
                {BODY_OPTIONS.map((o) => (
                  <button key={o.id} type="button" className={`chip ${draft.body === o.id ? 'is-active' : ''}`} onClick={() => set('body', o.id)} aria-pressed={draft.body === o.id}>{o.label}</button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Skin tone</h3>
              <div className="swatch-row">
                {SKIN_TONES.map((s) => (
                  <button key={s.value} type="button" className={`swatch ${draft.skin === s.value ? 'is-active' : ''}`} style={{ '--sw': s.value } as CSSProperties} onClick={() => set('skin', s.value)} aria-label={s.name} title={s.name} aria-pressed={draft.skin === s.value}>
                    {draft.skin === s.value && <Check size={13} />}
                  </button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Hair</h3>
              <div className="chip-grid cols-4">
                {HAIR_OPTIONS.map((o) => (
                  <button key={o.id} type="button" className={`chip ${draft.hair === o.id ? 'is-active' : ''}`} onClick={() => set('hair', o.id)} aria-pressed={draft.hair === o.id}>{o.label}</button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Hair color</h3>
              <div className="swatch-row">
                {HAIR_COLORS.map((s) => (
                  <button key={s.value} type="button" className={`swatch ${draft.hairColor === s.value ? 'is-active' : ''}`} style={{ '--sw': s.value } as CSSProperties} onClick={() => set('hairColor', s.value)} aria-label={s.name} title={s.name} aria-pressed={draft.hairColor === s.value}>
                    {draft.hairColor === s.value && <Check size={13} />}
                  </button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Eyes</h3>
              <div className="chip-row">
                {EYE_OPTIONS.map((o) => (
                  <button key={o.id} type="button" className={`chip ${draft.eyes === o.id ? 'is-active' : ''}`} onClick={() => set('eyes', o.id)} aria-pressed={draft.eyes === o.id}>{o.label}</button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Eye color</h3>
              <div className="swatch-row">
                {EYE_COLORS.map((s) => (
                  <button key={s.value} type="button" className={`swatch ${draft.eyeColor === s.value ? 'is-active' : ''}`} style={{ '--sw': s.value } as CSSProperties} onClick={() => set('eyeColor', s.value)} aria-label={s.name} title={s.name} aria-pressed={draft.eyeColor === s.value}>
                    {draft.eyeColor === s.value && <Check size={13} />}
                  </button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Eyebrows</h3>
              <div className="chip-row">
                {BROW_OPTIONS.map((o) => (
                  <button key={o.id} type="button" className={`chip ${draft.brows === o.id ? 'is-active' : ''}`} onClick={() => set('brows', o.id)} aria-pressed={draft.brows === o.id}>{o.label}</button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Resting mouth</h3>
              <div className="chip-row">
                {REST_MOUTH_OPTIONS.map((o) => (
                  <button key={o.id} type="button" className={`chip ${draft.mouth === o.id ? 'is-active' : ''}`} onClick={() => set('mouth', o.id)} aria-pressed={draft.mouth === o.id}>{o.label}</button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Outfit</h3>
              <div className="chip-row">
                {OUTFIT_OPTIONS.map((o) => (
                  <button key={o.id} type="button" className={`chip ${draft.outfit === o.id ? 'is-active' : ''}`} onClick={() => set('outfit', o.id)} aria-pressed={draft.outfit === o.id}>{o.label}</button>
                ))}
              </div>
            </section>

            <section className="builder-section">
              <h3>Outfit color</h3>
              <div className="swatch-row">
                {OUTFIT_COLORS.map((s) => (
                  <button key={s.value} type="button" className={`swatch ${draft.outfitColor === s.value ? 'is-active' : ''}`} style={{ '--sw': s.value } as CSSProperties} onClick={() => set('outfitColor', s.value)} aria-label={s.name} title={s.name} aria-pressed={draft.outfitColor === s.value}>
                    {draft.outfitColor === s.value && <Check size={13} />}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>

        <footer className="builder-foot">
          <p className="builder-note">
            {blocked
              ? 'Your Free plan includes 3 custom actors. Delete one in the library, or preview Pro from the pricing page.'
              : isNew
                ? 'Saved actors live in this browser and can be reused in any scene.'
                : 'Saving updates this actor in your browser library.'}
          </p>
          <div className="builder-foot-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-secondary" onClick={() => save(false)} disabled={blocked}>Save actor</button>
            <button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={blocked}>Save &amp; use in studio</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
