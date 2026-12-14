import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
// The device build first checks the browser's own record, and offers to import the Mac app's while it's empty.
if (import.meta.env.VITE_DEVICE === '1') {
  import('./device/FirstRun.tsx').then(
    ({ DeviceRoot }) => root.render(
      <StrictMode>
        <DeviceRoot><App /></DeviceRoot>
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
