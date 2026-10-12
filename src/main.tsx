import { initTheme } from './kit';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import PoSyncAdminButton from './components/PoSyncAdminButton.tsx';
import { startPoSyncOnLogin } from './lib/poSync.ts';
import './index.css';

// Tarefa 11d: sincroniza com o feed do PO ao entrar (o servidor limita a 1 por minuto) e mostra o botão ao super_admin.
startPoSyncOnLogin();

initTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <PoSyncAdminButton />
  </StrictMode>,
);
