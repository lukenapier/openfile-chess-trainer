import '@fontsource/lilita-one/latin-400.css';
import '@fontsource-variable/figtree/wght.css';
import '@lichess-org/chessground/assets/chessground.base.css';
import './style.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { handleBack, workOffline } from './ui/platform';
import { unlock } from './ui/sound';

for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, unlock, { capture: true });
handleBack();
workOffline();
createRoot(document.getElementById('root')!).render(<App />);
