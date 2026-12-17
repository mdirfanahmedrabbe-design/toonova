import { useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  Bot,
  Clapperboard,
  Copy,
  FileText,
  Film,
  Home,
  Image as ImageIcon,
  KeyRound,
  Menu,
  Scissors,
  Settings,
  Sparkles,
  Type,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Logo } from '../Logo';
import { useWorld } from '../../lib/world/store';
import { AGENT_ROLE_COUNT } from '../../lib/agents/roles';
import { VILLAGE_STYLE } from '../../lib/villageStyle';

export type ModuleKey =
  | 'home'
  | 'characters'
  | 'story-to-video'
  | 'text-to-video'
  | 'photo-to-character'
  | 'video-to-video'
  | 'clone'
  | 'text-to-character'
  | 'agentics'
  | 'agentics/video-editing'
  | 'agentics/video-clone'
  | 'editor'
  | 'settings';

export const MODULE_ROUTES: Record<ModuleKey, string> = {
  home: '#/app',
  characters: '#/app/characters',
  'story-to-video': '#/app/story-to-video',
  'text-to-video': '#/app/text-to-video',
  'photo-to-character': '#/app/photo-to-character',
  'video-to-video': '#/app/video-to-video',
  clone: '#/app/clone',
  'text-to-character': '#/app/text-to-character',
  agentics: '#/app/agentics',
  'agentics/video-editing': '#/app/agentics/video-editing',
  'agentics/video-clone': '#/app/agentics/video-clone',
  editor: '#/app/editor',
  settings: '#/app/settings',
};

export const MODULE_TITLES: Record<ModuleKey, string> = {
  home: 'Home',
  characters: 'My Character',
  'story-to-video': 'Story To Video',
  'text-to-video': 'Text To Video',
  'photo-to-character': 'Photo To Character Creation',
  'video-to-video': 'Video To Video',
  clone: 'Video Clone',
  'text-to-character': 'Text To Character Creation',
  agentics: 'Agentics',
  'agentics/video-editing': 'Video Editing Automation',
  'agentics/video-clone': 'Video Clone Automation',
  editor: 'Timeline Editor',
  settings: 'Model Keys & Pool',
};

const NAV: { key: ModuleKey; label: string; icon: typeof Home; sub?: boolean }[] = [
  { key: 'home', label: 'Home', icon: Home },
  { key: 'characters', label: 'My Character', icon: Users },
  { key: 'story-to-video', label: 'Story To Video', icon: Clapperboard },
  { key: 'text-to-video', label: 'Text To Video', icon: FileText },
  { key: 'photo-to-character', label: 'Photo To Character', icon: ImageIcon },
  { key: 'video-to-video', label: 'Video To Video', icon: Video },
  { key: 'clone', label: 'Video Clone', icon: Copy },
  { key: 'text-to-character', label: 'Text To Character', icon: Type },
  { key: 'agentics', label: 'Agentics', icon: Bot },
  { key: 'agentics/video-editing', label: 'Video Editing Automation', icon: Scissors, sub: true },
  { key: 'agentics/video-clone', label: 'Video Clone Automation', icon: Copy, sub: true },
  { key: 'editor', label: 'Timeline Editor', icon: Film },
];

export function ModuleShell({ active, children }: { active: ModuleKey; children: ReactNode }) {
  const world = useWorld();
  const [menuOpen, setMenuOpen] = useState(false);
  const added = world.residents.filter((r) => !r.permanent).length;
  const close = () => setMenuOpen(false);

  const sidebar = (
    <div className="mod-side-inner">
      <a href="#/" className="mod-brand" onClick={close} aria-label="Toonova home page">
        <Logo size={32} />
      </a>
      <div className="mod-world-chip">
        <span className="mod-dot" /> Local world · saved in this browser
      </div>
      <nav className="mod-nav" aria-label="Agent studio modules">
        <span className="mod-nav-label">Modules</span>
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <a
              key={item.key}
              href={MODULE_ROUTES[item.key]}
              className={`mod-nav-link ${item.sub ? 'is-sub' : ''} ${active === item.key ? 'is-active' : ''}`}
              aria-current={active === item.key ? 'page' : undefined}
              onClick={close}
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </a>
          );
        })}
        <span className="mod-nav-label">Tools</span>
        <a href="#/studio" className="mod-nav-link" onClick={close}>
          <Clapperboard size={16} />
          <span>Studio Editor</span>
        </a>
        <a href={MODULE_ROUTES.settings} className={`mod-nav-link ${active === 'settings' ? 'is-active' : ''}`} onClick={close}>
          <KeyRound size={16} />
          <span>Model Keys & Pool</span>
        </a>
        <a href="#/" className="mod-nav-link" onClick={close}>
          <ArrowLeft size={16} />
          <span>Back to site</span>
        </a>
      </nav>
      <div className="mod-side-foot">
        <div className="mod-style-badge">
          <Sparkles size={13} />
          <span>{VILLAGE_STYLE.nameBn}</span>
        </div>
        <div className="mod-side-stats">
          <span><b>{world.residents.length}</b> residents</span>
          <span><b>{world.locations.length}</b> locations</span>
          <span><b>{AGENT_ROLE_COUNT}</b> agent roles</span>
          {added > 0 && <span><b>{added}</b> added</span>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="mod-shell">
      <aside className="mod-side">{sidebar}</aside>
      {menuOpen && (
        <div className="mod-drawer" role="dialog" aria-label="Menu">
          <div className="mod-drawer-head">
            <Logo size={30} />
            <button type="button" className="icon-btn" onClick={close} aria-label="Close menu"><X size={18} /></button>
          </div>
          {sidebar}
        </div>
      )}
      <div className="mod-body">
        <header className="mod-top">
          <div className="mod-top-left">
            <button type="button" className="icon-btn mod-burger" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={19} /></button>
            <span className="mod-crumb"><Bot size={15} /> Agent studio <span>/</span> <b>{MODULE_TITLES[active]}</b></span>
          </div>
          <div className="mod-top-right">
            <a href={MODULE_ROUTES.settings} className="btn btn-sm btn-secondary mod-top-btn"><Settings size={14} /> Keys</a>
            <a href="#/studio" className="btn btn-sm btn-primary"><Clapperboard size={14} /> Open Studio</a>
          </div>
        </header>
        <main className="mod-main">{children}</main>
      </div>
    </div>
  );
}
