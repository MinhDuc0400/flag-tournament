import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
// Fonts ship with the app so text keeps its shape offline.
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow/vietnamese-400.css';
import '@fontsource/barlow/vietnamese-500.css';
import '@fontsource/barlow/vietnamese-600.css';
import '@fontsource/barlow/vietnamese-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/vietnamese-600.css';
import '@fontsource/barlow-condensed/vietnamese-700.css';
import '../index.css';
import { appUpdate } from './pwa';
import { createAppRouter } from './router';

appUpdate.start();

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing');
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={createAppRouter()} />
  </StrictMode>,
);
