/**
 * The sync status in the header (docs/plans/14-slices.md, V6, U5): quiet text while all is well, a button when there's
 * something to do (sign in again, or try again).
 */
import { useEffect, useState } from 'react';
import { syncNow, watchSync, type SyncStatus as Status } from './syncClient.ts';

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function SyncStatus() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => watchSync(setS), []);
  if (!s) return null;
  if (s.kind === 'elsewhere') {
    return <a className="sync-status act" href={s.address}>This copy doesn’t sync: train at the app’s address</a>;
  }
  const waiting = 'waiting' in s && s.waiting ? ` · ${s.waiting} to sync` : '';
  if (s.kind === 'signin') {
    return <a className="sync-status act" href={`${import.meta.env.BASE_URL}signin`} target="_blank" rel="noopener">Sign in to sync{waiting}</a>;
  }
  if (s.kind === 'error') {
    return <button className="sync-status act" title={s.error} onClick={() => void syncNow()}>Sync failed · try again</button>;
  }
  const text = s.kind === 'syncing' ? (s.total ? `Syncing… ${s.received ?? 0} of ${s.total}` : 'Syncing…')
    : s.kind === 'offline' ? `Offline${waiting}`
    : s.last ? `Synced ${when(s.last)}${waiting}` : `Not synced yet${waiting}`;
  return <span className={`sync-status ${s.kind}`} role="status">{text}</span>;
}
