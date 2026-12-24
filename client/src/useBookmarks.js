import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

function payload(item, enabled) {
  return { key: item._id, enabled, ...(item.url && enabled ? { article: item } : {}) };
}

async function importLocal(userId) {
  const key = 'opn-saved-' + userId;
  let stored;
  try { stored = JSON.parse(localStorage.getItem(key) || '[]'); } catch { return; }
  if (!Array.isArray(stored) || !stored.length) return;
  for (const [index, item] of stored.entries()) {
    try { await api('/social/bookmarks', payload(item, true)); }
    catch (e) { if (e.status !== 404) throw e; }
    localStorage.setItem(key, JSON.stringify(stored.slice(index + 1)));
  }
  localStorage.removeItem(key);
}

export function useBookmarks(userId, revision, report) {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);
  const sequence = useRef(0);
  const migration = useRef(null);
  const reload = useCallback(async () => {
    const request = ++sequence.current;
    const result = await api('/social/bookmarks');
    if (request === sequence.current) { setItems(result.items); setReady(true); }
  }, []);
  useEffect(() => {
    let active = true;
    async function sync() {
      try {
        migration.current ||= importLocal(userId).catch(error => { migration.current = null; throw error; });
        await migration.current;
      } catch (e) { if (active) report('Could not import older bookmarks. ' + e.message); }
      if (active) reload().catch(e => { if (active) report(e.message); });
    }
    sync();
    window.addEventListener('focus', sync);
    return () => { active = false; window.removeEventListener('focus', sync); };
  }, [userId, revision, reload, report]);
  async function toggle(item) {
    if (!ready) throw new Error('Bookmarks are still loading. Try again in a moment.');
    const enabled = !items.some(entry => entry._id === item._id);
    await api('/social/bookmarks', payload(item, enabled));
    await reload();
  }
  return { items, ready, toggle };
}
