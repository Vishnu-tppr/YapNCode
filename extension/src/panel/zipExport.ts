import JSZip from 'jszip';
import type { VideoWorkspace } from '../shared/types';

export async function exportWorkspaceAsZip(workspace: VideoWorkspace): Promise<void> {
  const zip = new JSZip();
  for (const f of workspace.files) {
    zip.file(f.name, f.content);
  }
  if (workspace.bookmarks.length > 0) {
    zip.file('bookmarks.json', JSON.stringify(workspace.bookmarks, null, 2));
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `yapncode-${workspace.videoId}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
