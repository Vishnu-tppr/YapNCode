import { getSyncDirectoryHandleCore, saveSyncDirectoryHandleCore } from '../shared/folderFsCore';

const pickBtn = document.getElementById('pick-btn') as HTMLButtonElement | null;
const reconnectBtn = document.getElementById('reconnect-btn') as HTMLButtonElement | null;
const statusEl = document.getElementById('status') as HTMLDivElement | null;

type PickerWindow = Window & {
  showDirectoryPicker?: (opts?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
};

function setStatus(msg: string, isError = false): void {
  if (!statusEl) return;
  statusEl.textContent = msg;
  statusEl.style.color = isError ? '#ff6961' : '#86efac';
}

function notifyPanelFolderConnected(folderName: string): void {
  try {
    if (window.opener) {
      window.opener.postMessage({ source: 'yapncode-sync', type: 'FOLDER_CONNECTED', folderName }, window.location.origin);
    }
  } catch {
    // ignore cross-origin opener restrictions
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      void chrome.runtime.sendMessage({ source: 'yapncode-sync', type: 'YAPNCODE_FOLDER_CONNECTED', folderName }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

async function init(): Promise<void> {
  const existing = await getSyncDirectoryHandleCore();
  if (existing && reconnectBtn) {
    reconnectBtn.style.display = 'inline-block';
    reconnectBtn.textContent = `Reconnect "${existing.name}"`;
    reconnectBtn.addEventListener('click', async () => {
      try {
        const perm = existing.requestPermission
          ? await existing.requestPermission({ mode: 'readwrite' })
          : 'granted';
        if (perm === 'granted') {
          setStatus(`Connected to "${existing.name}". Syncing files…`);
          notifyPanelFolderConnected(existing.name);
          setTimeout(() => window.close(), 900);
        } else {
          setStatus('Permission was not granted. Click Select Folder to choose again.', true);
        }
      } catch (err) {
        setStatus(err instanceof Error ? err.message : 'Reconnect failed.', true);
      }
    });
  }

  pickBtn?.addEventListener('click', async () => {
    const picker = (window as PickerWindow).showDirectoryPicker;
    if (!picker) {
      setStatus('Your browser does not support File System Access API.', true);
      return;
    }
    try {
      const handle = await picker({ id: 'yapncode-java-coding', mode: 'readwrite' });
      await saveSyncDirectoryHandleCore(handle);
      setStatus(`Synced "${handle.name}"! Saving open files…`);
      notifyPanelFolderConnected(handle.name);
      setTimeout(() => window.close(), 900);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatus('Folder selection cancelled.', true);
      } else {
        setStatus(err instanceof Error ? err.message : 'Could not open folder.', true);
      }
    }
  });
}

void init();
