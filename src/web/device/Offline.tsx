/**
 * The installed app's screens around the trainer (docs/plans/14-slices.md, V5): the first download, with its progress
 * (U1), and the bar that offers a new version (U6) or asks you to sign in again to get one (U17).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { applyUpdate, firstInstall, keepStorage, needsFirstInstall, watchUpdates, type UpdateState } from './offline.ts';

const mb = (n: number) => `${Math.round(n / 1048576)} MB`;

/**
 * Shows the trainer once its files are kept on the device. On the first visit that means downloading them first, so
 * the trainer's workers then read everything from the offline files.
 */
export function OfflineGate({ children }: { children: ReactNode }) {
  const [waiting, setWaiting] = useState(needsFirstInstall);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);

  useEffect(() => {
    keepStorage();
    if (!waiting) return;
    let live = true;
    firstInstall((done, total) => live && setProgress({ done, total })).then(
      () => live && setWaiting(false),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!waiting || skipped) return <>{children}</>;
  const pct = progress && progress.total ? Math.round((100 * progress.done) / progress.total) : 0;
  return (
    <main className="first-run">
      <h2>Getting the trainer ready</h2>
      <p className="note">
        It’s downloaded once and kept on this device, so you can train without a signal. After this, only what changes
        is downloaded.
      </p>
      {!error && (
        <>
          <div className="download-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="hint">{progress ? `${mb(progress.done)} of ${mb(progress.total)}` : 'Starting…'}</p>
        </>
      )}
      {error && (
        <>
          <p className="error">The download stopped: {error}</p>
          <div className="first-run-actions">
            <button className="primary" onClick={() => location.reload()}>Try again</button>
            <button onClick={() => setSkipped(true)}>Train online for now</button>
          </div>
        </>
      )}
    </main>
  );
}

/** A new version waiting to be switched to, or a lapsed login holding updates back. */
export function UpdateBar() {
  const [state, setState] = useState<UpdateState>('none');
  const [switching, setSwitching] = useState(false);
  useEffect(() => watchUpdates(setState), []);
  if (state === 'none') return null;
  return (
    <div className="update-bar" role="status">
      {state === 'ready' ? (
        <>
          <span>A new version is ready.</span>
          <button className="primary" disabled={switching} onClick={() => { setSwitching(true); void applyUpdate(); }}>
            {switching ? 'Reloading…' : 'Reload'}
          </button>
        </>
      ) : (
        <>
          <span>Sign in again to get updates. Training carries on meanwhile.</span>
          <a className="button" href={`${import.meta.env.BASE_URL}signin`} target="_blank" rel="noopener">Sign in</a>
        </>
      )}
    </div>
  );
}
