import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import { initPwaUpdater } from './platform/pwaUpdate';
import App from './App';
import './styles/tokens.css';

initPwaUpdater();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
