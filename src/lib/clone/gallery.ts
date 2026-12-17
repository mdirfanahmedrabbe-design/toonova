// Clone result gallery: finished clone videos are kept in this browser's IndexedDB
// (big enough for video blobs, unlike localStorage). Nothing is uploaded.
import type { ScenePlan } from '../world/types';

export interface CloneGalleryItem {
  id: string;
  title: string;
  createdAt: number;
  duration: number;
  width: number;
  height: number;
  mime: string;
  size: number;
  blob: Blob;
  plan?: ScenePlan | null;
  castNames?: string[];
  locationNames?: string[];
  sourceLabel?: string;
}

const DB_NAME = 'toonova-clones';
const STORE = 'clones';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser does not support on-device storage for the gallery. Use the Download button to save the video.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open the clone gallery storage.'));
  });
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error || new Error('Gallery storage error.'));
        t.oncomplete = () => db.close();
      }),
  );
}

export async function saveCloneItem(item: CloneGalleryItem): Promise<void> {
  await tx('readwrite', (s) => s.put(item));
}

export async function listCloneItems(): Promise<CloneGalleryItem[]> {
  try {
    const all = await tx<CloneGalleryItem[]>('readonly', (s) => s.getAll() as IDBRequest<CloneGalleryItem[]>);
    return (all || []).sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteCloneItem(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export function newCloneId(): string {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `clone-${Date.now().toString(36)}-${r}`;
}
