/**
 * The device build's first run (docs/plans/14-slices.md, V2): while this browser's record is empty, offer to import the
 * Mac app's `progress.db`, so training carries on from your real history. `?import` in the address offers it again,
 * to replace the record with a newer copy.
 */
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { deviceCall } from './client.ts';
import type { RecordSummary } from './import.ts';

const DONE_KEY = 'othello-trainer.firstRunDone';

function remember() {
  try {
    localStorage.setItem(DONE_KEY, '1');
  } catch {
    // Without storage the record is asked for again next time: it's empty only until the first answer.
  }
}

function remembered(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
}

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

const isEmpty = (r: RecordSummary | null) => r !== null && r.exercises + r.games === 0;

/** "246 exercises and 1 coached game over 4 days, from 10 Dec 2026 to 13 Dec 2026": the Progress page's numbers. */
export function describe(r: RecordSummary): string {
  const games = plural(r.games, 'coached game');
  const what = !r.games ? plural(r.exercises, 'exercise') : !r.exercises ? games : `${plural(r.exercises, 'exercise')} and ${games}`;
  if (!r.first || !r.last) return what;
  return r.first === r.last ? `${what} on ${day(r.first)}` : `${what} over ${plural(r.days, 'day')}, from ${day(r.first)} to ${day(r.last)}`;
}

type Step =
  | { at: 'opening' }
  /** `record` is null when the browser's record couldn't be read: an import can still replace it. */
  | { at: 'choose'; record: RecordSummary | null }
  | { at: 'imported'; summary: RecordSummary }
  | { at: 'app' };

export function DeviceRoot({ children }: { children: ReactNode }) {
  const asked = new URLSearchParams(window.location.search).has('import');
  const [step, setStep] = useState<Step>(() => (remembered() && !asked ? { at: 'app' } : { at: 'opening' }));
  const [slow, setSlow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step.at !== 'opening') return;
    let cancelled = false;
    // The record is a single file only one tab can hold: say so if it doesn't open quickly.
    const timer = setTimeout(() => setSlow(true), 4000);
    deviceCall<RecordSummary>('GET', '/api/device/record').then(
      (record) => {
        if (cancelled) return;
        if (!isEmpty(record) && !asked) {
          remember();
          setStep({ at: 'app' });
        } else setStep({ at: 'choose', record });
      },
      (e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
        setStep({ at: 'choose', record: null });
      },
    ).finally(() => clearTimeout(timer));
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [step.at, asked]);

  const enter = () => {
    remember();
    if (asked) {
      const url = new URL(window.location.href);
      url.searchParams.delete('import');
      window.history.replaceState(null, '', url);
    }
    setStep({ at: 'app' });
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const bytes = await file.arrayBuffer();
      const summary = await deviceCall<RecordSummary>('POST', '/api/device/import', { bytes });
      remember();
      setStep({ at: 'imported', summary });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (step.at === 'app') return <>{children}</>;
  return (
    <main className="first-run">
      <h2>Your training record</h2>
      {step.at === 'opening' && (
        <>
          <p className="note">Opening your training record…</p>
          {slow && !error && (
            <p className="note-box">
              Still waiting. Only one tab can use the record at a time: if the trainer is open in another tab or window,
              close it.
            </p>
          )}
        </>
      )}
      {step.at === 'choose' && (
        <>
          <p className="note">
            This browser keeps its own record of your training. To carry on from the Mac app’s record, import its
            file, <code>data/private/progress.db</code>. The browser only reads the file; it can’t change it.
          </p>
          {step.record && !isEmpty(step.record) && (
            <p className="note-box">This browser already has {describe(step.record)}. Importing replaces it.</p>
          )}
          <div className="first-run-actions">
            <button className="primary big" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? 'Importing…' : 'Import my progress from a file'}
            </button>
            <button disabled={busy} onClick={enter}>{!step.record ? 'Continue without importing' : isEmpty(step.record) ? 'Start fresh' : 'Keep this browser’s record'}</button>
          </div>
          <input ref={input} type="file" hidden onChange={onFile} />
        </>
      )}
      {step.at === 'imported' && (
        <>
          <p className="note">Imported {describe(step.summary)}.</p>
          <div className="first-run-actions">
            <button className="primary big" onClick={enter}>Start training</button>
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
