// MV3 Background Service Worker:
// 1. Toggles YapNCode on toolbar click or Alt+Shift+C shortcut
// 2. Proxies File System Access API folder sync from unpartitioned extension IndexedDB
//    so panel.html (inside a cross-origin youtube.com iframe) reliably writes to the user's folder.

import {
  checkSyncFolderStatusCore,
  clearSyncDirectoryHandleCore,
  listSyncFolderFilesCore,
  readSyncFolderFileCore,
  writeSyncFolderFileDetailedCore
} from '../shared/folderFsCore';

async function sendToggleToTab(tabId: number): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'YAPNCODE_TOGGLE' });
  } catch {
    // Tab is not on a YouTube page or content script not yet ready
  }
}

chrome.action.onClicked.addListener((tab) => {
  if (tab.id !== undefined) {
    void sendToggleToTab(tab.id);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-yapncode') return;
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id !== undefined) {
    await sendToggleToTab(activeTab.id);
  }
});

type FsRequest =
  | { type: 'YAPNCODE_FS_STATUS' }
  | { type: 'YAPNCODE_FS_LIST' }
  | { type: 'YAPNCODE_FS_READ'; fileName: string }
  | { type: 'YAPNCODE_FS_WRITE'; fileName: string; content: string }
  | { type: 'YAPNCODE_FS_CLEAR' };

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  const msg = message as FsRequest | undefined;
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return false;
  if (!msg.type.startsWith('YAPNCODE_FS_')) return false;
  const extOrigin = chrome.runtime.getURL('');
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(extOrigin)) {
    sendResponse({ ok: false, reason: 'error', errorMessage: 'Unauthorized sender' });
    return false;
  }

  void (async () => {
    try {
      switch (msg.type) {
        case 'YAPNCODE_FS_STATUS':
          sendResponse(await checkSyncFolderStatusCore());
          break;
        case 'YAPNCODE_FS_LIST':
          sendResponse(await listSyncFolderFilesCore());
          break;
        case 'YAPNCODE_FS_READ':
          sendResponse({ content: await readSyncFolderFileCore(msg.fileName) });
          break;
        case 'YAPNCODE_FS_WRITE':
          sendResponse(await writeSyncFolderFileDetailedCore(msg.fileName, msg.content));
          break;
        case 'YAPNCODE_FS_CLEAR':
          await clearSyncDirectoryHandleCore();
          sendResponse({ ok: true });
          break;
      }
    } catch (err) {
      sendResponse({
        ok: false,
        reason: 'error',
        errorMessage: err instanceof Error ? err.message : String(err)
      });
    }
  })();

  return true; // keep message channel open for async sendResponse
});
