import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Fonts are bundled locally (Cairo for all text, Material Symbols for icons)
// so the app never requests an external font origin.
import '@fontsource-variable/cairo/wght.css';
import 'material-symbols/outlined.css';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
