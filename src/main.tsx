import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { HostConsole } from './games/quiz/HostConsole';
import { isHostWindow } from './games/quiz/hostLink';
import { isTv } from './utils/tv';
import { installTvNav } from './utils/tvNav';
import './index.css';

if (isTv) {
  document.documentElement.classList.add('tv');
  installTvNav();
}

// Dev-only character sheet (`/?cast`); the import is dropped from production builds
const CastGallery = import.meta.env.DEV
  ? lazy(() => import('./components/character/CastGallery').then((m) => ({ default: m.CastGallery })))
  : null;
const showCast = CastGallery && new URLSearchParams(location.search).has('cast');

createRoot(document.getElementById('root')!).render(
  showCast && CastGallery ? (
    <Suspense fallback={null}>
      <CastGallery />
    </Suspense>
  ) : isHostWindow() ? (
    <HostConsole />
  ) : (
    <App />
  ),
);
