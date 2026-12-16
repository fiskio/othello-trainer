import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
// The device build is an installable app (V5): it keeps its files for use without a signal, downloading them on the
// first visit, and offers new versions. Then it checks the browser's own record, and offers an import while it's empty.
if (import.meta.env.VITE_DEVICE === '1') {
  // The web app manifest goes with the login's cookie: behind Cloudflare Access, one fetched without it can't install.
  const manifest = Object.assign(document.createElement('link'), { rel: 'manifest', href: `${import.meta.env.BASE_URL}manifest.webmanifest`, crossOrigin: 'use-credentials' });
  const theme = Object.assign(document.createElement('meta'), { name: 'theme-color', content: '#138a5c' });
  const icon = Object.assign(document.createElement('link'), { rel: 'icon', href: `${import.meta.env.BASE_URL}icon-192.png` });
  document.head.append(manifest, theme, icon);
  Promise.all([import('./device/FirstRun.tsx'), import('./device/Offline.tsx'), import('./device/SyncStatus.tsx')]).then(
    ([{ DeviceRoot }, { OfflineGate, UpdateBar }, { SyncStatus }]) => root.render(
      <StrictMode>
        <OfflineGate>
          <UpdateBar />
          <DeviceRoot><App status={<SyncStatus />} /></DeviceRoot>
        </OfflineGate>
      </StrictMode>,
    ),
    (e: unknown) => root.render(
      <p className="error">The trainer couldn't load: {e instanceof Error ? e.message : String(e)}. Reload to try again.</p>,
    ),
  );
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
