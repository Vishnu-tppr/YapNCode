/**
 * First-party IndexedDB + File System Access API core.
 * Shared between sync.html (top-level picker) and background serviceWorker.ts
 * so panel.html (which runs inside a cross-origin youtube.com iframe and hits
 * Chrome 115+ third-party storage partitioning) can read/write the user's local
 * folder reliably via chrome.runtime.sendMessage -> serviceWorker.
 */

const DB_NAME = 'yapncode-fs-db';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'sync-dir';

const ALLOWED_EXTENSIONS = new Set([
  '.java',
  '.py',
  '.c',
  '.h',
  '.cpp',
  '.cc',
  '.hpp',
  '.js',
  '.mjs',
  '.ts',
  '.html',
  '.css',
  '.json',
  '.md',
  '.txt'
]);

export interface DiskFileEntry {
  name: string;
  size: number;
  lastModified: number;
}

export interface FolderSyncStatus {
  connected: boolean;
  needsReconnect: boolean;
  folderName: string | null;
}

export interface WriteFolderResult {
  ok: boolean;
  reason?: 'no_handle' | 'permission_needed' | 'error';
  errorMessage?: string;
  folderName?: string | null;
}

type PermissionState = 'granted' | 'denied' | 'prompt';

export interface DirHandleWithPerms extends FileSystemDirectoryHandle {
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  values?: () => AsyncIterableIterator<FileSystemHandle>;
}

let dbPromise: Promise<IDBDatabase> | null = null;
const fileWriteLocks = new Map<string, Promise<WriteFolderResult>>();

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export async function saveSyncDirectoryHandleCore(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSyncDirectoryHandleCore(): Promise<DirHandleWithPerms | null> {
  try {
    const db = await openDb();
    return await new Promise<DirHandleWithPerms | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as DirHandleWithPerms) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearSyncDirectoryHandleCore(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function checkSyncFolderStatusCore(): Promise<FolderSyncStatus> {
  const handle = await getSyncDirectoryHandleCore();
  if (!handle) {
    return { connected: false, needsReconnect: false, folderName: null };
  }
  try {
    const perm = handle.queryPermission ? await handle.queryPermission({ mode: 'readwrite' }) : 'granted';
    return {
      connected: perm === 'granted',
      needsReconnect: perm !== 'granted',
      folderName: handle.name
    };
  } catch {
    return { connected: false, needsReconnect: true, folderName: handle.name };
  }
}

export async function listSyncFolderFilesCore(): Promise<DiskFileEntry[]> {
  try {
    const handle = await getSyncDirectoryHandleCore();
    if (!handle || !handle.values) return [];
    const perm = handle.queryPermission ? await handle.queryPermission({ mode: 'read' }) : 'granted';
    if (perm !== 'granted') return [];

    const entries: DiskFileEntry[] = [];
    for await (const entry of handle.values()) {
      if (entry.kind !== 'file') continue;
      const dot = entry.name.lastIndexOf('.');
      const ext = dot >= 0 ? entry.name.slice(dot).toLowerCase() : '';
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        entries.push({
          name: entry.name,
          size: file.size,
          lastModified: file.lastModified
        });
      } catch {
        // skip unreadable entries
      }
    }
    return entries.sort((a, b) => b.lastModified - a.lastModified);
  } catch {
    return [];
  }
}

function isSafeSyncFileName(fileName: string): boolean {
  if (!fileName || fileName.length > 120) return false;
  if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('..') || fileName.includes('\0')) {
    return false;
  }
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return false;
  return ALLOWED_EXTENSIONS.has(fileName.slice(dot).toLowerCase());
}

export async function readSyncFolderFileCore(fileName: string): Promise<string | null> {
  if (!isSafeSyncFileName(fileName)) return null;
  try {
    const handle = await getSyncDirectoryHandleCore();
    if (!handle) return null;
    const perm = handle.queryPermission ? await handle.queryPermission({ mode: 'read' }) : 'granted';
    if (perm !== 'granted') return null;

    const fh = await handle.getFileHandle(fileName);
    const file = await fh.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

export async function writeSyncFolderFileDetailedCore(fileName: string, content: string): Promise<WriteFolderResult> {
  if (!isSafeSyncFileName(fileName)) {
    return { ok: false, reason: 'error', errorMessage: 'Disallowed file name or extension' };
  }
  const prev = fileWriteLocks.get(fileName) ?? Promise.resolve<WriteFolderResult>({ ok: true });
  const next = prev
    .catch((): WriteFolderResult => ({ ok: false, reason: 'error' }))
    .then(async (): Promise<WriteFolderResult> => {
      let writable: FileSystemWritableFileStream | null = null;
      try {
        const handle = await getSyncDirectoryHandleCore();
        if (!handle) return { ok: false, reason: 'no_handle', folderName: null };
        const perm = handle.queryPermission ? await handle.queryPermission({ mode: 'readwrite' }) : 'granted';
        if (perm !== 'granted') {
          return { ok: false, reason: 'permission_needed', folderName: handle.name };
        }

        const fh = await handle.getFileHandle(fileName, { create: true });
        writable = await fh.createWritable();
        await writable.write(content);
        await writable.close();
        writable = null;
        return { ok: true, folderName: handle.name };
      } catch (err) {
        if (writable) {
          try {
            await writable.abort();
          } catch {
            // ignore abort failure
          }
        }
        return {
          ok: false,
          reason: 'error',
          errorMessage: err instanceof Error ? err.message : String(err)
        };
      }
    });
  fileWriteLocks.set(fileName, next);
  try {
    return await next;
  } finally {
    if (fileWriteLocks.get(fileName) === next) {
      fileWriteLocks.delete(fileName);
    }
  }
}
