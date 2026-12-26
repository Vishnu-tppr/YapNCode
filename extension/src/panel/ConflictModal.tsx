import React from 'react';
import type { SyncConflict } from '../shared/types';

interface ConflictModalProps {
  conflict: SyncConflict;
  onKeepDisk: () => void;
  onOverwriteDisk: () => void;
  onCancel: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  conflict,
  onKeepDisk,
  onOverwriteDisk,
  onCancel
}) => {
  return (
    <div className="ca-modal-backdrop" role="dialog" aria-modal="true" aria-label="File Sync Conflict">
      <div className="ca-modal">
        <h2>Sync Conflict: {conflict.fileName}</h2>
        <p style={{ color: 'var(--ca-text-2)', fontSize: 12.5, lineHeight: 1.5, marginTop: 0 }}>
          This file was modified outside YapNCode (for example in Antigravity IDE) since the last sync.
          Choose which version to keep:
        </p>

        <div className="ca-row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
          <button type="button" className="ca-pill ca-pill-run" onClick={onKeepDisk}>
            Load Disk Version
          </button>
          <button type="button" className="ca-pill" onClick={onOverwriteDisk}>
            Overwrite Disk
          </button>
          <button type="button" className="ca-pill" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
