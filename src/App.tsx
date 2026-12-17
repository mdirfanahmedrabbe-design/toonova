import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { Profile } from './types';
import { loadProfile, saveProfile } from './lib/defaultData';
import { Landing } from './pages/Landing';
import { ModuleShell, type ModuleKey } from './components/modules/ModuleShell';

const Studio = lazy(() => import('./pages/Studio').then((m) => ({ default: m.Studio })));
const HomePage = lazy(() => import('./pages/modules/OtherPages').then((m) => ({ default: m.HomePage })));
const SettingsPage = lazy(() => import('./pages/modules/OtherPages').then((m) => ({ default: m.SettingsPage })));
const VideoToVideoPage = lazy(() => import('./pages/modules/OtherPages').then((m) => ({ default: m.VideoToVideoPage })));
const MyCharacterPage = lazy(() => import('./pages/modules/CharacterPages').then((m) => ({ default: m.MyCharacterPage })));
const PhotoToCharacterPage = lazy(() => import('./pages/modules/CharacterPages').then((m) => ({ default: m.PhotoToCharacterPage })));
const TextToCharacterPage = lazy(() => import('./pages/modules/CharacterPages').then((m) => ({ default: m.TextToCharacterPage })));
const AgenticsPage = lazy(() => import('./pages/modules/PlanPages').then((m) => ({ default: m.AgenticsPage })));
const StoryToVideoPage = lazy(() => import('./pages/modules/PlanPages').then((m) => ({ default: m.StoryToVideoPage })));
const TextToVideoPage = lazy(() => import('./pages/modules/PlanPages').then((m) => ({ default: m.TextToVideoPage })));
const VideoEditingPage = lazy(() => import('./pages/modules/VideoEditingPage').then((m) => ({ default: m.VideoEditingPage })));
const EditorPage = lazy(() => import('./pages/modules/EditorPage'));
const ClonePage = lazy(() => import('./pages/modules/ClonePage'));

type Route = { name: 'landing'; section?: string } | { name: 'studio' } | { name: 'module'; key: ModuleKey };

const MODULE_KEYS: ModuleKey[] = [
  'home',
  'characters',
  'story-to-video',
  'text-to-video',
  'photo-to-character',
  'video-to-video',
  'clone',
  'text-to-character',
  'agentics',
  'agentics/video-editing',
  'agentics/video-clone',
  'editor',
  'settings',
];

function parseHash(): Route {
  const raw = window.location.hash || '';
  if (raw.startsWith('#/studio')) return { name: 'studio' };
  if (raw === '#/app' || raw === '#/app/' || raw.startsWith('#/app/')) {
    const sub = raw.replace(/^#\/app\/?/, '').replace(/\/+$/, '');
    const key = (MODULE_KEYS as string[]).includes(sub) ? (sub as ModuleKey) : 'home';
    return { name: 'module', key };
  }
  const section = raw.replace(/^#\/?/, '');
  return { name: 'landing', section: section && section !== 'top' ? section : undefined };
}

function RouteLoading() {
  return (
    <div className="route-loading" role="status">
      <span className="route-spinner" />
      Loading…
    </div>
  );
}

function renderModule(key: ModuleKey) {
  switch (key) {
    case 'characters':
      return <MyCharacterPage />;
    case 'story-to-video':
      return <StoryToVideoPage />;
    case 'text-to-video':
      return <TextToVideoPage />;
    case 'photo-to-character':
      return <PhotoToCharacterPage />;
    case 'video-to-video':
      return <VideoToVideoPage />;
    case 'clone':
      return <ClonePage mode="single" />;
    case 'agentics/video-clone':
      return <ClonePage mode="automation" />;
    case 'text-to-character':
      return <TextToCharacterPage />;
    case 'agentics':
      return <AgenticsPage />;
    case 'agentics/video-editing':
      return <VideoEditingPage />;
    case 'editor':
      return <EditorPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <HomePage />;
  }
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => parseHash());
  const [profile, setProfile] = useState<Profile>(() => loadProfile());

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (route.name === 'landing' && route.section) {
      const id = route.section;
      const t = window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
      return () => window.clearTimeout(t);
    }
    window.scrollTo(0, 0);
  }, [route]);

  const openStudio = useCallback(() => {
    if (window.location.hash === '#/studio') return;
    window.location.hash = '#/studio';
  }, []);

  const openAgents = useCallback(() => {
    if (window.location.hash === '#/app') return;
    window.location.hash = '#/app';
  }, []);

  const goHome = useCallback(() => {
    if (window.location.hash === '#/' || window.location.hash === '') setRoute({ name: 'landing' });
    else window.location.hash = '#/';
    window.scrollTo(0, 0);
  }, []);

  const goPricing = useCallback(() => {
    if (window.location.hash === '#pricing') setRoute({ name: 'landing', section: 'pricing' });
    else window.location.hash = '#pricing';
  }, []);

  const previewPro = useCallback(() => {
    const next: Profile = { ...profile, plan: 'pro' };
    setProfile(next);
    saveProfile(next);
    if (window.location.hash === '#/studio') return;
    window.location.hash = '#/studio';
  }, [profile]);

  const switchToFree = useCallback(() => {
    const next: Profile = { ...profile, plan: 'free' };
    setProfile(next);
    saveProfile(next);
  }, [profile]);

  if (route.name === 'studio') {
    return (
      <Suspense fallback={<RouteLoading />}>
        <Studio profile={profile} onGoHome={goHome} onGoPricing={goPricing} />
      </Suspense>
    );
  }

  if (route.name === 'module') {
    return (
      <ModuleShell active={route.key}>
        <Suspense fallback={<RouteLoading />}>{renderModule(route.key)}</Suspense>
      </ModuleShell>
    );
  }

  return (
    <Landing
      profile={profile}
      onOpenStudio={openStudio}
      onOpenAgents={openAgents}
      onPreviewPro={previewPro}
      onSwitchToFree={switchToFree}
    />
  );
}
