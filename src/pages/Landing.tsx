import { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clapperboard,
  Crown,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Lock,
  Menu,
  Mic,
  Play,
  Sparkles,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type { Profile } from '../types';
import { BUILTIN_ACTORS } from '../lib/actorData';
import { VILLAGE_LOCATIONS } from '../lib/villageStyle';
import { HeroDemo, ActorAvatar } from '../components/ActorCanvas';
import { LocationThumb } from '../components/VillageLocationCanvas';
import { Logo } from '../components/Logo';

const SHOWCASE_LOCATIONS = ['tin-house', 'mud-house', 'yard', 'tube-well', 'pond', 'paddy-field', 'tea-stall', 'mosque'];

export interface LandingProps {
  profile: Profile;
  onOpenStudio: () => void;
  onOpenAgents: () => void;
  onPreviewPro: () => void;
  onSwitchToFree: () => void;
}

const FEATURES = [
  {
    icon: Clapperboard,
    title: 'Five tracks, one clear timeline',
    text: 'Animate the body and head, jaw, mouth shapes, expressions and background. Add keys at the playhead, drag them on the timeline, and scrub frame by frame.',
  },
  {
    icon: Mic,
    title: 'Lip sync from any voice clip',
    text: 'Drop in an MP3, WAV or M4A. Toonova measures loudness and tone in your browser and writes jaw and mouth keys for you.',
  },
  {
    icon: Users,
    title: 'An actor builder with range',
    text: 'Choose body proportions, skin tone, hair, eyes, eyebrows, resting mouth and outfit. Save your actors and reuse them in any scene.',
  },
  {
    icon: Layers,
    title: 'Your props, on stage',
    text: 'Import PNG or SVG art as layers. Drag it on the stage, send it behind the actor as a backdrop, or keep it in front.',
  },
  {
    icon: Download,
    title: 'Clean exports, no watermark',
    text: 'Render 720p or 1080p FHD videos with sound. Choose MP4 when your browser supports it, WebM as a fallback, or a light looping GIF.',
  },
];

const STEPS = [
  {
    n: '01',
    title: 'Build your actor',
    text: 'Open the Actor builder and mix the modular parts. Give your character a name and a look, then send them straight to the scene.',
  },
  {
    n: '02',
    title: 'Animate and add voice',
    text: 'Tap an expression, choose mouth shapes, or set keys on the timeline. Add a voice clip and let auto lip sync handle the jaw.',
  },
  {
    n: '03',
    title: 'Export it clean',
    text: 'Preview with sound, pick a resolution, and render a video right in the browser. No watermark, no upload, no waiting room.',
  },
];

const FAQS = [
  {
    q: 'Do I need to install anything or make an account?',
    a: 'No. Toonova runs in a current desktop browser, and a local profile is created for you the first time you open it. There is no sign-up, no email and no download.',
  },
  {
    q: 'Where are my scenes, actors and images stored?',
    a: 'Everything stays in your browser’s local storage on this device. Nothing is uploaded to a server. Clearing this site’s browser data will remove your scenes, actors, imported images and audio clips.',
  },
  {
    q: 'Which export formats can I use?',
    a: 'Toonova tries MP4 first when your browser can record it. If MP4 recording is not available, the export dialog offers WebM instead. Both include your audio clip and have no watermark. GIF is always available; it exports at 12 fps and has no sound.',
  },
  {
    q: 'How accurate is auto lip sync?',
    a: 'Toonova analyses loudness and tone, then places jaw and mouth-shape keys on the timeline. It is designed for lively cartoon speech rather than phoneme-perfect dubbing. You can drag, delete or add any key afterwards to fix a syllable.',
  },
  {
    q: 'Can I use my own backgrounds and props?',
    a: 'Yes. Import PNG, SVG, JPG or WebP images up to 2 MB each. They become layers: move them on the stage, resize, rotate or fade them, keep them in front of the actor, or use “Fill stage behind actor” to turn one into a backdrop.',
  },
  {
    q: 'What is the difference between Free and Pro?',
    a: 'Free includes 720p and 1080p FHD exports, 3 saved scenes and 3 custom actors. Pro adds 4K Ultra export and unlimited scenes and custom actors. In this version, pricing is presentational: “Preview Pro” switches a local demo flag and takes no payment.',
  },
  {
    q: 'Which browser works best?',
    a: 'Use a current desktop Chrome or Edge for the smoothest MP4 recording. Firefox and Safari can still build actors, animate, lip sync and export WebM or GIF, though audio format support varies by browser. A larger window gives the editor more room.',
  },
];

function MiniTimelineVisual() {
  const rows = [
    { label: 'Body', color: '#FF7A66', left: '8%', width: '70%', keys: [0, 35, 68, 100] },
    { label: 'Face', color: '#5EE6B8', left: '18%', width: '50%', keys: [0, 22, 40, 60, 80, 100] },
    { label: 'Mouth', color: '#FFD166', left: '26%', width: '42%', keys: [0, 18, 36, 54, 74, 100] },
    { label: 'Mood', color: '#A78BFA', left: '12%', width: '76%', keys: [0, 50, 100] },
  ];
  return (
    <div className="mini-timeline" aria-hidden="true">
      {rows.map((r) => (
        <div className="mini-tl-row" key={r.label}>
          <span className="mini-tl-label">{r.label}</span>
          <div className="mini-tl-lane">
            <span className="mini-tl-bar" style={{ left: r.left, width: r.width, background: r.color }} />
            {r.keys.map((k) => (
              <i key={k} className="mini-tl-key" style={{ left: `calc(${r.left} + ${r.width} * ${k / 100})`, background: r.color }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Waveform() {
  const bars = [8, 16, 28, 14, 36, 22, 42, 18, 30, 10, 24, 40, 20, 32, 12, 26, 38, 16, 28, 8, 20, 34, 14, 22];
  return (
    <div className="waveform" aria-hidden="true">
      {bars.map((b, i) => (
        <span key={i} style={{ height: b, animationDelay: `${i * 0.07}s` }} />
      ))}
    </div>
  );
}

export function Landing({ profile, onOpenStudio, onOpenAgents, onPreviewPro, onSwitchToFree }: LandingProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const milo = BUILTIN_ACTORS[0];
  const nova = BUILTIN_ACTORS[1];
  const juno = BUILTIN_ACTORS[2];
  const isPro = profile.plan === 'pro';

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="landing" id="top">
      <header className="nav">
        <div className="container nav-inner">
          <a href="#top" className="nav-logo" aria-label="Toonova home" onClick={closeMenu}>
            <Logo size={36} />
          </a>
          <nav className="nav-links" aria-label="Main">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <a href="#/app/clone">Video Clone</a>
            <a href="#/app">Agent studio</a>
          </nav>
          <div className="nav-actions">
            <button type="button" className="btn btn-primary btn-sm nav-cta" onClick={onOpenStudio}>
              Open studio <ArrowRight size={15} />
            </button>
            <button type="button" className="icon-btn nav-burger" onClick={() => setMenuOpen((v) => !v)} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen}>
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="mobile-menu">
            <a href="#features" onClick={closeMenu}>Features</a>
            <a href="#how-it-works" onClick={closeMenu}>How it works</a>
            <a href="#pricing" onClick={closeMenu}>Pricing</a>
            <a href="#faq" onClick={closeMenu}>FAQ</a>
            <a href="#/app/clone" onClick={closeMenu}>Video Clone — যেকোনো ভিডিওর নতুন ক্লোন</a>
            <a href="#/app" onClick={closeMenu}>Agent studio</a>
            <button type="button" className="btn btn-primary" onClick={() => { closeMenu(); onOpenStudio(); }}>Open studio <ArrowRight size={15} /></button>
          </div>
        )}
      </header>

      <main>
        {/* ---------------------------------- Hero --------------------------------- */}
        <section className="hero">
          <div className="hero-glow hero-glow-a" aria-hidden="true" />
          <div className="hero-glow hero-glow-b" aria-hidden="true" />
          <div className="container hero-inner">
            <div className="hero-copy">
              <span className="eyebrow hero-eyebrow"><Sparkles size={13} /> Bengali village 2D animation studio</span>
              <h1>Make your village characters <span className="grad-text">talk.</span></h1>
              <p className="hero-lede">
                Toonova is a friendly 2D animation and lip sync studio in your browser. Draw original Bengali village people in lungi, saree and vest, place them in 15 village locations, animate poses and expressions on a timeline, add voice-driven mouth shapes, and export a clean video. No install. No watermark.
              </p>
              <div className="hero-cta">
                <button type="button" className="btn btn-primary btn-lg" onClick={onOpenStudio}>
                  Open the studio — free <ArrowRight size={17} />
                </button>
                <a className="btn btn-ghost btn-lg" href="#how-it-works">
                  <Play size={16} /> See how it works
                </a>
              </div>
              <ul className="hero-points">
                <li><Check size={15} /> Runs in your browser</li>
                <li><Check size={15} /> MP4, WebM &amp; GIF</li>
                <li><Check size={15} /> Your projects stay on your device</li>
              </ul>
            </div>

            <div className="hero-visual">
              <div className="hero-card">
                <div className="hero-card-top">
                  <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
                  <span className="hero-card-title">Milo says hello · 8.0s</span>
                  <span className="hero-live"><span className="live-dot" /> Live preview</span>
                </div>
                <div className="hero-stage">
                  <HeroDemo />
                  <span className="hero-stage-tag tag-a">Facial rig</span>
                  <span className="hero-stage-tag tag-b">Auto lip sync</span>
                </div>
                <div className="hero-timeline" aria-hidden="true">
                  <div className="ht-row"><span className="ht-label"><i style={{ background: '#FF7A66' }} />Body</span><div className="ht-lane"><b style={{ left: '8%' }} /><b style={{ left: '32%' }} /><b style={{ left: '58%' }} /><b style={{ left: '82%' }} /></div></div>
                  <div className="ht-row"><span className="ht-label"><i style={{ background: '#A78BFA' }} />Mood</span><div className="ht-lane"><b style={{ left: '14%', background: '#A78BFA' }} /><b style={{ left: '47%', background: '#A78BFA' }} /><b style={{ left: '88%', background: '#A78BFA' }} /></div></div>
                  <div className="ht-row"><span className="ht-label"><i style={{ background: '#5EE6B8' }} />Jaw</span><div className="ht-lane ht-jaw"><svg viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,18 14,17 22,4 30,15 38,3 46,17 54,6 62,16 70,4 78,18 108,18 120,17 128,5 138,4 146,16 156,3 166,18 198,18 210,15 220,5 230,16 240,3 250,17 264,6 274,18 300,18" fill="none" stroke="#5EE6B8" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg></div></div>
                  <div className="hero-playhead" />
                </div>
              </div>
              <div className="hero-float hero-float-a">
                <span className="hero-float-icon is-coral"><Mic size={17} /></span>
                <div><strong>Lip sync ready</strong><small>Jaw &amp; mouth keys from audio</small></div>
              </div>
              <div className="hero-float hero-float-b">
                <span className="hero-float-icon is-mint"><Sparkles size={17} /></span>
                <div><strong>Jaw 82% · Shape A</strong><small>Live on the facial rig</small></div>
              </div>
            </div>
          </div>
        </section>

        <section className="stat-band" aria-label="Toonova at a glance">
          <div className="container stat-inner">
            <div><strong>7</strong><span>mouth shapes on the rig</span></div>
            <div><strong>15</strong><span>original village locations</span></div>
            <div><strong>100</strong><span>village residents in the cast</span></div>
            <div><strong>0</strong><span>watermarks, ever</span></div>
          </div>
        </section>

        {/* ------------------------------ Village world ---------------------------- */}
        <section id="village" className="section village-section">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow"><Users size={13} /> The village world</span>
              <h2>Flat colours, thick outlines, <span className="grad-text">a Bengali village.</span></h2>
              <p>Every actor is an original village person: brown skin, black hair, big kohl-lined eyes, and lungi, saree, vest or panjabi. Every scene can open in one of 15 hand-drawn village locations. Pick any of the 100 permanent residents from the studio cast library.</p>
            </div>
            <div className="village-grid">
              {SHOWCASE_LOCATIONS.map((id) => {
                const loc = VILLAGE_LOCATIONS.find((l) => l.id === id) ?? VILLAGE_LOCATIONS[0];
                return (
                  <button key={id} type="button" className="village-card" onClick={onOpenStudio} title={`Open the studio with ${loc.name}`}>
                    <LocationThumb id={id} width={320} height={180} time={0.8} />
                    <span className="village-card-text">
                      <strong>{loc.nameBn}</strong>
                      <small>{loc.name}</small>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="village-more">All 15 locations — tin house, mud house, yard, tubewell, pond, paddy field, vegetable garden, market, tea stall, school, brick road, big tree, bamboo grove and river — are in the studio background picker.</p>
          </div>
        </section>

        {/* --------------------------------- Features ------------------------------ */}
        <section id="features" className="section features">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow"><Sparkles size={13} /> Everything on one stage</span>
              <h2>A real animation workspace, <span className="grad-text-cool">without the steep setup.</span></h2>
              <p>Toonova keeps the parts you need to make a talking cartoon and removes the rest. Every control writes to the same timeline, so the character on stage always matches your latest idea.</p>
            </div>

            <div className="bento-grid">
              <article className="bento-card span-2 rig-card">
                <div className="bento-copy">
                  <span className="bento-icon"><Sparkles size={19} /></span>
                  <h3>A facial rig that does the talking</h3>
                  <p>Every actor shares one expressive rig: smooth jaw opening, seven mouth shapes, six moods, blinks and raised brows. Pose the body, tilt the head, and let the face carry the line.</p>
                  <ul className="bento-list">
                    <li><Check size={14} /> Jaw keys from 0 to 100%</li>
                    <li><Check size={14} /> Mouth shapes: Closed, A, E, I, O, U, M</li>
                    <li><Check size={14} /> Expressions: happy, sad, angry, surprised, blink and more</li>
                  </ul>
                </div>
                <div className="rig-visual" aria-hidden="true">
                  <div className="rig-avatar rig-avatar-a"><ActorAvatar actor={milo} size={132} look={{ expression: 'happy', jaw: 0.65, mouth: 'A' }} /></div>
                  <div className="rig-avatar rig-avatar-b"><ActorAvatar actor={nova} size={112} look={{ expression: 'surprised', jaw: 0.2, mouth: 'O' }} /></div>
                  <div className="rig-avatar rig-avatar-c"><ActorAvatar actor={juno} size={106} look={{ expression: 'blink', jaw: 0.1, mouth: 'M' }} /></div>
                  <span className="rig-pill rig-pill-a">Jaw 65% · Shape A</span>
                  <span className="rig-pill rig-pill-b">Happy</span>
                  <span className="rig-pill rig-pill-c">Blink</span>
                </div>
              </article>

              <article className="bento-card lipsync-card">
                <span className="bento-icon is-mint"><Mic size={19} /></span>
                <h3>Lip sync from any voice clip</h3>
                <p>Upload a voice recording or try the built-in demo voice. Toonova finds loud syllables and bright or round vowels, then builds the mouth animation for you.</p>
                <div className="lipsync-visual" aria-hidden="true">
                  <Waveform />
                  <div className="lipsync-caption"><span className="live-dot" /> Analysed on your device</div>
                </div>
              </article>

              <article className="bento-card builder-feature">
                <span className="bento-icon is-violet"><Users size={19} /></span>
                <h3>An actor builder with range</h3>
                <p>Pick the proportions, skin tone, hair, eyes, brows, resting mouth and outfit. Save your favourites and switch cast members without losing your animation.</p>
                <div className="builder-visual" aria-hidden="true">
                  <div className="builder-chips">
                    {['Slim', 'Stocky', 'Tall', 'Petite'].map((c, i) => <span key={c} className={i === 2 ? 'is-on' : ''}>{c}</span>)}
                  </div>
                  <div className="builder-swatches">
                    {['#FFE0CC', '#F3C29D', '#D0905F', '#A96845', '#7A4B32', '#F26B4E', '#7C5CFF', '#2EC4B6', '#F4B740'].map((c) => <i key={c} style={{ background: c }} />)}
                  </div>
                </div>
              </article>

              <article className="bento-card timeline-card">
                <span className="bento-icon is-blue"><Clapperboard size={19} /></span>
                <h3>Five tracks, one clear timeline</h3>
                <p>Add keys at the playhead, double-click to drop a new one, drag keys to retime, and zoom in for detail. Onion skin shows the frames just before and after.</p>
                <MiniTimelineVisual />
              </article>

              <article className="bento-card assets-card">
                <span className="bento-icon is-yellow"><ImageIcon size={19} /></span>
                <h3>Your props, on stage</h3>
                <p>Import PNG or SVG art as layers. Drag it on the stage, keep it in front of your actor, or send it behind as a full backdrop.</p>
                <div className="assets-visual" aria-hidden="true">
                  <div className="asset-file"><Upload size={15} /><span>logo.png</span><em>Front</em></div>
                  <div className="asset-file"><ImageIcon size={15} /><span>forest.svg</span><em>Behind actor</em></div>
                </div>
              </article>

              <article className="bento-card export-feature">
                <div className="bento-copy">
                  <span className="bento-icon is-coral"><Download size={19} /></span>
                  <h3>Clean exports, no watermark</h3>
                  <p>Render in real time straight from the browser. 720p and 1080p FHD are on Free, 4K Ultra is part of Pro, and every file leaves without a watermark.</p>
                </div>
                <div className="export-visual" aria-hidden="true">
                  <div className="export-formats"><span><Film size={14} /> MP4</span><span><Film size={14} /> WebM</span><span><ImageIcon size={14} /> GIF</span></div>
                  <div className="export-res"><span>720p</span><span>1080p FHD</span><span className="is-pro"><Lock size={11} /> 4K Pro</span></div>
                  <div className="export-mini-note"><Check size={13} /> Audio included in MP4 and WebM · GIF is a silent loop</div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ------------------------------ How it works ----------------------------- */}
        <section id="how-it-works" className="section how">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow"><Wand2 size={13} /> From idea to export</span>
              <h2>Three steps to a <span className="grad-text">talking cartoon.</span></h2>
              <p>No timeline experience needed. Start with a ready-made scene, then make it yours.</p>
            </div>
            <div className="steps-grid">
              {STEPS.map((step, i) => (
                <article className="step-card" key={step.n}>
                  <span className="step-number">{step.n}</span>
                  <div className="step-art" aria-hidden="true">
                    {i === 0 && (
                      <div className="step-art-actors">
                        <span className="step-actor-bubble"><ActorAvatar actor={milo} size={92} /></span>
                        <span className="step-actor-bubble small"><ActorAvatar actor={nova} size={72} /></span>
                        <span className="step-actor-plus">+</span>
                      </div>
                    )}
                    {i === 1 && (
                      <div className="step-art-animate">
                        <div className="step-mouths">
                          <span>A</span><span className="on">E</span><span>I</span><span>O</span><span>U</span><span>M</span>
                        </div>
                        <div className="step-progress"><i style={{ width: '62%' }} /></div>
                        <small>Jaw 62% · Happy · Lip sync on</small>
                      </div>
                    )}
                    {i === 2 && (
                      <div className="step-art-export">
                        <div className="step-export-file"><Film size={20} /><div><strong>milo-says-hello.mp4</strong><small>1920 × 1080 · 24 fps · No watermark</small></div><Check size={18} /></div>
                        <div className="step-export-file ghost"><Download size={18} /><div><strong>WebM or GIF</strong><small>Fallbacks when you need them</small></div></div>
                      </div>
                    )}
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
            <div className="how-cta">
              <button type="button" className="btn btn-primary btn-lg" onClick={onOpenStudio}>Try it with the demo scene <ArrowRight size={17} /></button>
              <span>The studio opens with “Milo says hello”, already animated and ready to play.</span>
            </div>
          </div>
        </section>

        {/* --------------------------------- Pricing ------------------------------- */}
        <section id="pricing" className="section pricing">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow"><Crown size={13} /> Simple pricing</span>
              <h2>Start free. <span className="grad-text">Go Pro when you need 4K.</span></h2>
              <p>No hidden export fees and no watermark on any plan. Prices below are illustrative in this version — no payment is taken.</p>
            </div>
            <div className="pricing-grid">
              <article className={`price-card ${!isPro ? 'is-current' : ''}`}>
                <div className="price-head">
                  <span className="price-name">Free</span>
                  {!isPro && <span className="current-tag">Your plan</span>}
                </div>
                <div className="price-amount"><strong>$0</strong><span>forever</span></div>
                <p className="price-desc">For trying ideas, classroom projects and short talking clips.</p>
                <ul className="price-list">
                  <li><Check size={15} /> 720p HD and 1080p FHD exports</li>
                  <li><Check size={15} /> MP4, WebM and GIF formats</li>
                  <li><Check size={15} /> No watermark on any export</li>
                  <li><Check size={15} /> Auto lip sync from uploaded audio</li>
                  <li><Check size={15} /> Actor builder with 3 custom actor slots</li>
                  <li><Check size={15} /> Up to 3 saved scenes</li>
                  <li><Check size={15} /> 5 background presets and image layers</li>
                </ul>
                <button type="button" className="btn btn-secondary btn-lg btn-full" onClick={onOpenStudio}>
                  {isPro ? 'Open the studio' : 'Start free in the studio'} <ArrowRight size={16} />
                </button>
              </article>

              <article className={`price-card price-pro ${isPro ? 'is-current' : ''}`}>
                <div className="price-head">
                  <span className="price-name"><Crown size={16} /> Pro</span>
                  {isPro ? <span className="current-tag is-pro">Preview active</span> : <span className="save-tag">For bigger projects</span>}
                </div>
                <div className="price-amount"><strong>$12</strong><span>/ month</span></div>
                <p className="price-desc">For creators making longer scenes, larger casts and sharper exports.</p>
                <ul className="price-list">
                  <li><Check size={15} /> Everything in Free, still no watermark</li>
                  <li><Check size={15} /> 4K Ultra export at 3840 × 2160</li>
                  <li><Check size={15} /> Unlimited saved scenes</li>
                  <li><Check size={15} /> Unlimited custom actors in your library</li>
                  <li><Check size={15} /> Pro preview badge in the studio</li>
                  <li><Check size={15} /> Higher-resolution GIF exports</li>
                </ul>
                {isPro ? (
                  <button type="button" className="btn btn-secondary btn-lg btn-full" onClick={onSwitchToFree}>
                    Switch back to Free
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary btn-lg btn-full" onClick={onPreviewPro}>
                    Preview Pro locally <ArrowRight size={16} />
                  </button>
                )}
              </article>
            </div>
            <p className="pricing-note">
              <Sparkles size={14} /> <strong>Preview Pro</strong> is a free local demo. It unlocks 4K export and removes scene and actor limits in this browser only. No card, no account and no payment.
            </p>
          </div>
        </section>

        {/* ----------------------------------- FAQ --------------------------------- */}
        <section id="faq" className="section faq">
          <div className="container faq-inner">
            <div className="faq-intro">
              <span className="eyebrow"><Sparkles size={13} /> Good to know</span>
              <h2>Questions, <span className="grad-text-cool">answered.</span></h2>
              <p>Everything you might want to check before you start animating. Still curious? The studio is the best place to see how it feels.</p>
              <button type="button" className="btn btn-secondary" onClick={onOpenStudio}>Open the studio <ArrowRight size={15} /></button>
            </div>
            <div className="faq-list">
              {FAQS.map((item, i) => {
                const open = openFaq === i;
                return (
                  <div className={`faq-item ${open ? 'is-open' : ''}`} key={item.q}>
                    <button type="button" className="faq-q" onClick={() => setOpenFaq(open ? null : i)} aria-expanded={open} aria-controls={`faq-a-${i}`}>
                      <span>{item.q}</span>
                      <ChevronDown size={18} className="faq-chevron" />
                    </button>
                    {open && <div className="faq-a" id={`faq-a-${i}`}><p>{item.a}</p></div>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------------------------------- CTA ---------------------------------- */}
        <section className="cta-section">
          <div className="container">
            <div className="cta-band">
              <div className="cta-avatars" aria-hidden="true">
                <span><ActorAvatar actor={juno} size={72} /></span>
                <span><ActorAvatar actor={milo} size={88} look={{ expression: 'happy', jaw: 0.5, mouth: 'A' }} /></span>
                <span><ActorAvatar actor={nova} size={72} look={{ expression: 'surprised', jaw: 0.1, mouth: 'O' }} /></span>
              </div>
              <div className="cta-copy">
                <h2>Your first talking scene is one click away.</h2>
                <p>Open the studio, press play on the demo, and make Milo say something new.</p>
              </div>
              <div className="hero-cta" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <a href="#/app/clone" className="btn btn-secondary btn-lg">Open Video Clone <ArrowRight size={17} /></a>
                <button type="button" className="btn btn-primary btn-lg cta-btn" onClick={onOpenStudio}>Open the studio — free <ArrowRight size={17} /></button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <Logo size={34} />
            <p>2D character animation and facial lip sync in your browser. Original characters, scenes and code — made for storytellers.</p>
          </div>
          <div className="footer-col">
            <h4>Product</h4>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </div>
          <div className="footer-col">
            <h4>Studio</h4>
            <button type="button" className="footer-link" onClick={onOpenStudio}>Open the studio</button>
            <button type="button" className="footer-link" onClick={onOpenAgents}>Agent studio</button>
            <a href="#how-it-works">Actor builder</a>
            <a href="#features">Lip sync</a>
            <a href="#features">Exports</a>
          </div>
          <div className="footer-col">
            <h4>Your privacy</h4>
            <span className="footer-text">No account needed.</span>
            <span className="footer-text">Projects stay in this browser.</span>
            <span className="footer-text">Nothing is uploaded.</span>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© 2026 Toonova. All rights reserved.</span>
          <span>Made for talking cartoons. No watermark, no funny business.</span>
        </div>
      </footer>
    </div>
  );
}
