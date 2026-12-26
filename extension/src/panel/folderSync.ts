/**
 * Zero-Server Local Folder Sync via File System Access API + IndexedDB.
 * Top-level extension page (sync.html) picks the user's folder (e.g. C:\Coding or ~/Coding)
 * and persists the FileSystemDirectoryHandle in unpartitioned extension IndexedDB.
 * Because panel.html runs inside a cross-origin youtube.com iframe (subject to Chrome
 * 115+ third-party storage partitioning), all read/write/list/status calls proxy through
 * the MV3 Background Service Worker (which shares sync.html's unpartitioned IndexedDB!).
 */

import {
  checkSyncFolderStatusCore,
  clearSyncDirectoryHandleCore,
  getSyncDirectoryHandleCore,
  listSyncFolderFilesCore,
  readSyncFolderFileCore,
  saveSyncDirectoryHandleCore,
  writeSyncFolderFileDetailedCore,
  type DiskFileEntry,
  type FolderSyncStatus,
  type WriteFolderResult
} from '../shared/folderFsCore';

export type { DiskFileEntry, FolderSyncStatus, WriteFolderResult };
export { saveSyncDirectoryHandleCore as saveSyncDirectoryHandle, getSyncDirectoryHandleCore as getSyncDirectoryHandle };

function hasExtensionRuntime(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id) && typeof chrome.runtime?.sendMessage === 'function';
}

async function sendToBg<T>(payload: Record<string, unknown>): Promise<T | null> {
  if (!hasExtensionRuntime()) return null;
  try {
    return (await chrome.runtime.sendMessage(payload)) as T;
  } catch {
    return null;
  }
}

export async function clearSyncDirectoryHandle(): Promise<void> {
  if (hasExtensionRuntime()) {
    await sendToBg({ type: 'YAPNCODE_FS_CLEAR' });
    return;
  }
  await clearSyncDirectoryHandleCore();
}

export async function checkSyncFolderStatus(): Promise<FolderSyncStatus> {
  const bgRes = await sendToBg<FolderSyncStatus>({ type: 'YAPNCODE_FS_STATUS' });
  if (bgRes && typeof bgRes.connected === 'boolean') return bgRes;
  return checkSyncFolderStatusCore();
}

/**
 * Attempts to re-grant readwrite permission on an existing persisted folder handle
 * directly from a user click gesture. Falls back to opening sync.html if blocked in iframe.
 */
export async function requestSyncFolderPermission(): Promise<boolean> {
  const handle = await getSyncDirectoryHandleCore();
  if (!handle) {
    openFolderSyncPicker();
    return false;
  }
  try {
    if (handle.requestPermission) {
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') return true;
    }
  } catch {
    // Cross-origin iframe blocked requestPermission -> fall back to top-level sync.html popup
  }
  openFolderSyncPicker();
  return false;
}

export async function listSyncFolderFiles(): Promise<DiskFileEntry[]> {
  const bgRes = await sendToBg<DiskFileEntry[]>({ type: 'YAPNCODE_FS_LIST' });
  if (Array.isArray(bgRes)) return bgRes;
  return listSyncFolderFilesCore();
}

export async function readSyncFolderFile(fileName: string): Promise<string | null> {
  const bgRes = await sendToBg<{ content: string | null }>({ type: 'YAPNCODE_FS_READ', fileName });
  if (bgRes && 'content' in bgRes) return bgRes.content;
  return readSyncFolderFileCore(fileName);
}

export async function writeSyncFolderFileDetailed(fileName: string, content: string): Promise<WriteFolderResult> {
  const bgRes = await sendToBg<WriteFolderResult>({ type: 'YAPNCODE_FS_WRITE', fileName, content });
  if (bgRes && typeof bgRes.ok === 'boolean') return bgRes;
  return writeSyncFolderFileDetailedCore(fileName, content);
}

export async function writeSyncFolderFile(fileName: string, content: string): Promise<boolean> {
  const res = await writeSyncFolderFileDetailed(fileName, content);
  return res.ok;
}

export function openFolderSyncPicker(): void {
  const url =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('sync.html')
      : './sync.html';
  window.open(url, 'yapncode-folder-sync', 'width=520,height=430,noopener=no');
}
