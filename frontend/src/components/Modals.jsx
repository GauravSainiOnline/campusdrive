import { useEffect, useRef, useState } from 'react';
import { formatBytes } from '../api';

export function VersionsDialog({ file, onClose, onRestore, onDownloadVersion }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (file && !dialog.open) {
      dialog.showModal();
    } else if (!file && dialog.open) {
      dialog.close();
    }
  }, [file]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="versions-dialog-title"
      className="modal"
      onClose={onClose}
    >
      {file && (
        <div className="modal-body">
          <div className="modal-head">
            <h1 id="versions-dialog-title">Versions: {file.name}</h1>
            <button type="button" className="btn small" onClick={onClose} autoFocus>
              Close
            </button>
          </div>
          <p className="muted small">
            Up to 3 latest versions are kept automatically. All stored versions count toward quota.
          </p>
          <ul className="version-list">
            {file.versions.map((v) => {
              const isCurrent = v.id === file.current_version_id;
              return (
                <li key={v.id} className="version-item">
                  <div>
                    <strong>Version v{v.version_number}</strong>{' '}
                    {isCurrent && <span className="pill ok">Active</span>}
                    <div className="muted small">
                      {formatBytes(v.size_bytes)} · {new Date(v.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="action-group">
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => onDownloadVersion(file, v.id)}
                    >
                      Download
                    </button>
                    {!isCurrent && (
                      <button
                        type="button"
                        className="btn small primary"
                        onClick={() => onRestore(file, v.id)}
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </dialog>
  );
}

export function ShareDialog({ shareInfo, onClose }) {
  const ref = useRef(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (shareInfo && !dialog.open) {
      setCopied(false);
      dialog.showModal();
    } else if (!shareInfo && dialog.open) {
      dialog.close();
    }
  }, [shareInfo]);

  async function copyUrl() {
    if (!shareInfo) return;
    await navigator.clipboard.writeText(shareInfo.shareUrl);
    setCopied(true);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="share-dialog-title"
      className="modal"
      onClose={onClose}
    >
      {shareInfo && (
        <div className="modal-body">
          <div className="modal-head">
            <h1 id="share-dialog-title">Expiring Share Link</h1>
            <button type="button" className="btn small" onClick={onClose}>
              Close
            </button>
          </div>
          <p className="muted">
            Anyone with this link can download <strong>{shareInfo.fileName}</strong> for{' '}
            <strong>{shareInfo.expiresInMinutes} minutes</strong> (until{' '}
            {new Date(shareInfo.expiresAt).toLocaleTimeString()}). After that, it returns HTTP 410.
          </p>
          <div className="share-box">
            <input
              type="text"
              readOnly
              aria-label="Shareable URL"
              value={shareInfo.shareUrl}
              onClick={(e) => e.target.select()}
            />
            <button type="button" className="btn primary" onClick={copyUrl} autoFocus>
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

export function PreviewDialog({ previewData, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (previewData && !dialog.open) {
      dialog.showModal();
    } else if (!previewData && dialog.open) {
      dialog.close();
    }
  }, [previewData]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="preview-dialog-title"
      className="modal wide"
      onClose={onClose}
    >
      {previewData && (
        <div className="modal-body">
          <div className="modal-head">
            <h1 id="preview-dialog-title">Preview: {previewData.name}</h1>
            <button type="button" className="btn small" onClick={onClose} autoFocus>
              Close
            </button>
          </div>
          {previewData.extension === 'pdf' ? (
            <iframe
              src={previewData.url}
              title={`PDF Preview of ${previewData.name}`}
              className="preview-frame"
            />
          ) : (
            <img
              src={previewData.url}
              alt={previewData.name}
              className="preview-image"
            />
          )}
        </div>
      )}
    </dialog>
  );
}
