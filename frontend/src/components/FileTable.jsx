import { formatBytes } from '../api';

export default function FileTable({
  files,
  onDownload,
  onPreview,
  onOpenVersions,
  onShare,
  onDelete,
  busyId,
}) {
  if (!files || files.length === 0) {
    return (
      <div className="empty-state">
        <p>No files uploaded in this tenant yet. Upload a PDF, PNG, JPG, or DOCX above.</p>
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby="files-table-caption"
      className="table-wrapper"
    >
      <table className="data-table files-table">
        <caption id="files-table-caption" className="visually-hidden">
          Tenant files stored in cloud object storage
        </caption>
        <thead>
          <tr>
            <th>File Name</th>
            <th>Type</th>
            <th>Version</th>
            <th>Size</th>
            <th>Last Updated</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {files.map((file) => {
            const cur = file.currentVersion;
            const canPreview = ['pdf', 'png', 'jpg'].includes(file.extension);
            const isBusy = busyId === file.id;

            return (
              <tr key={file.id}>
                <th scope="row" className="file-name-cell">
                  {file.name}
                </th>
                <td>
                  <span className="ext-badge">{file.extension.toUpperCase()}</span>
                </td>
                <td>
                  v{cur ? cur.version_number : 1}{' '}
                  <span className="muted small">({file.versions.length}/3 kept)</span>
                </td>
                <td>{cur ? formatBytes(cur.size_bytes) : '—'}</td>
                <td className="muted small">
                  {new Date(file.updated_at).toLocaleString()}
                </td>
                <td>
                  <div className="action-group">
                    {canPreview && (
                      <button
                        type="button"
                        className="btn small"
                        disabled={isBusy}
                        onClick={() => onPreview(file)}
                      >
                        Preview
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn small"
                      disabled={isBusy}
                      onClick={() => onDownload(file)}
                    >
                      Download
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      disabled={isBusy}
                      onClick={() => onOpenVersions(file)}
                    >
                      Versions ({file.versions.length})
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      disabled={isBusy}
                      onClick={() => onShare(file)}
                    >
                      Share
                    </button>
                    <button
                      type="button"
                      className="btn small danger"
                      disabled={isBusy}
                      onClick={() => onDelete(file)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
