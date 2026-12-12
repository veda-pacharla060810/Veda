import { render } from 'preact';
import { useState } from 'preact/hooks';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource-variable/inter';
import './styles/base.css';
import './styles/atmosphere.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/modules.css';
import { initTheme } from './app/themes';
import { loadModuleState } from './app/registry';
import { Atmosphere } from './app/Atmosphere';
import { Shell } from './app/Shell';
import { Onboarding } from './app/Onboarding';
import { isOnboarded } from './data/prefs';
import { db } from './data/db';

function App() {
  const [onboarded, setOnboarded] = useState(isOnboarded());
  return (
    <>
      <Atmosphere />
      {onboarded ? <Shell /> : <Onboarding onDone={() => { setOnboarded(true); location.hash = '#/'; }} />}
    </>
  );
}

async function boot() {
  initTheme();
  const root = document.getElementById('app')!;
  try {
    await db.open();
    await loadModuleState();
    render(<App />, root);
  } catch (e: any) {
    console.error(e);
    root.innerHTML = `<div style="max-width:560px;margin:12vh auto;padding:28px;font-family:system-ui;background:#fff9f6;border-radius:18px;border:1px solid #e8d8d3">
      <h1 style="font-family:Georgia,serif;font-weight:500">VEDA couldn't open its local storage</h1>
      <p>This usually happens in private browsing windows or when site storage is blocked in your browser settings. Your data has not been changed.</p>
      <p style="color:#76606A;font-size:14px">${String(e?.message || e).replace(/</g, '&lt;')}</p></div>`;
  }
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
}
boot();
