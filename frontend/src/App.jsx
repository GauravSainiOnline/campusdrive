import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, fetchFileBlob, formatBytes } from './api';
import AuthScreen from './components/AuthScreen';
import QuotaCard from './components/QuotaCard';
import FileTable from './components/FileTable';
import ActivityLog from './components/ActivityLog';
import { PreviewDialog, ShareDialog, VersionsDialog } from './components/Modals';

const TOKEN_KEY = 'campusdrive_jwt';

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [session, setSession] = useState(null); // { user, tenant }
  const [files, setFiles] = useState([]);
  const [usage, setUsage] = useState(null);
  const [activeTab, setActiveTab] = useState('files'); // 'files' | 'activity'
  const [loadingData, setLoadingData] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [banner, setBanner] = useState(null); // { type: 'ok' | 'error', text }
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [versionsModalFileId, setVersionsModalFileId] = useState('');
  const [shareInfo, setShareInfo] = useState(null);
  const [previewData, setPreviewData] = useState(null);

  const fileInputRef = useRef(null);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setSession(null);
    setFiles([]);
    setUsage(null);
    setBanner(null);
  }, []);

  const loadWorkspace = useCallback(
    async (authToken, tenantId) => {
      setLoadingData(true);
      try {
        const [filesRes, usageRes] = await Promise.all([
          apiRequest('/api/files', { token: authToken }),
          apiRequest(`/api/tenants/${tenantId}/usage`, { token: authToken }),
        ]);
        setFiles(filesRes.files || []);
        setUsage(usageRes);
      } catch (err) {
        if (err.status === 401) {
          logout();
        } else {
          setBanner({ type: 'error', text: err.message });
        }
      } finally {
        setLoadingData(false);
      }
    },
    [logout]
  );

  // Restore session on page refresh using JWT
  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest('/api/auth/me', { token })
      .then((data) => {
        if (!active) return;
        setSession(data);
        loadWorkspace(token, data.tenant.id);
      })
      .catch(() => {
        if (active) logout();
      });
    return () => {
      active = false;
    };
  }, [token, loadWorkspace, logout]);

  function handleAuthenticated(authData) {
    localStorage.setItem(TOKEN_KEY, authData.token);
    setToken(authData.token);
    setSession({ user: authData.user, tenant: authData.tenant });
    setBanner(null);
  }

  async function handleUpload(e) {
    e.preventDefault();
    const file = fileInputRef.current && fileInputRef.current.files[0];
    if (!file) {
      setBanner({ type: 'error', text: 'Please select a PDF, PNG, JPG, or DOCX file first.' });
      return;
    }

    setUploading(true);
    setBanner(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest('/api/files', {
        method: 'POST',
        token,
        body: formData,
        isFormData: true,
      });

      fileInputRef.current.value = '';
      const notes = [
        `Uploaded "${res.file.name}" (v${res.version.version_number}, ${formatBytes(res.version.size_bytes)})`,
      ];
      if (res.deduplicated) notes.push('Deduplicated: identical content reused in storage');
      if (res.prunedOldVersions > 0) notes.push('Oldest version pruned (max 3 kept)');
      setBanner({ type: 'ok', text: notes.join(' · ') });

      await loadWorkspace(token, session.tenant.id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(file, versionId) {
    setBusyId(file.id);
    setBanner(null);
    try {
      const query = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
      const blob = await fetchFileBlob(`/api/files/${file.id}/download${query}`, token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await loadWorkspace(token, session.tenant.id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusyId('');
    }
  }

  async function handlePreview(file) {
    setBusyId(file.id);
    setBanner(null);
    try {
      const blob = await fetchFileBlob(`/api/files/${file.id}/download?inline=1`, token);
      const url = URL.createObjectURL(blob);
      setPreviewData({
        name: file.name,
        extension: file.extension,
        url,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusyId('');
    }
  }

  function closePreview() {
    if (previewData && previewData.url) {
      URL.revokeObjectURL(previewData.url);
    }
    setPreviewData(null);
  }

  async function handleRestore(file, versionId) {
    setBusyId(file.id);
    setBanner(null);
    try {
      const res = await apiRequest(`/api/files/${file.id}/restore`, {
        method: 'POST',
        token,
        body: { versionId },
      });
      setBanner({ type: 'ok', text: res.message });
      await loadWorkspace(token, session.tenant.id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusyId('');
    }
  }

  async function handleShare(file) {
    setBusyId(file.id);
    setBanner(null);
    try {
      const res = await apiRequest(`/api/files/${file.id}/share`, {
        method: 'POST',
        token,
      });
      setShareInfo({ ...res, fileName: file.name });
      await loadWorkspace(token, session.tenant.id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete(file) {
    setBusyId(file.id);
    setBanner(null);
    try {
      const res = await apiRequest(`/api/files/${file.id}`, {
        method: 'DELETE',
        token,
      });
      setBanner({ type: 'ok', text: res.message });
      if (versionsModalFileId === file.id) setVersionsModalFileId('');
      await loadWorkspace(token, session.tenant.id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusyId('');
    }
  }

  async function copyInviteCode() {
    if (!session || !session.tenant.inviteCode) return;
    await navigator.clipboard.writeText(session.tenant.inviteCode);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  }

  if (!token || !session) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const versionsModalFile = files.find((f) => f.id === versionsModalFileId) || null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <span className="pill">CampusDrive</span>
          <div>
            <h1 className="tenant-title">{session.tenant.name}</h1>
            <p className="muted small">
              Signed in as <strong>{session.user.name}</strong> ({session.user.role})
            </p>
          </div>
        </div>

        <div className="topbar-actions">
          {session.tenant.inviteCode && (
            <button type="button" className="btn small" onClick={copyInviteCode}>
              Invite Code: <strong>{session.tenant.inviteCode}</strong>{' '}
              {copiedInvite ? '✓ Copied' : '📋'}
            </button>
          )}
          <button type="button" className="btn small" onClick={logout}>
            Sign Out
          </button>
        </div>
      </header>

      <main className="main-content">
        {banner && (
          <div
            className={`alert ${banner.type}`}
            role={banner.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
          >
            {banner.text}
          </div>
        )}

        <QuotaCard usage={usage} />

        <section className="card upload-card" aria-labelledby="upload-heading">
          <div className="card-head">
            <h2 id="upload-heading">Upload to Cloud Object Storage</h2>
            <span className="muted small">
              Allowed: PDF, PNG, JPG, DOCX · Max 3 versions per file · 15 MB tenant quota
            </span>
          </div>
          <form onSubmit={handleUpload} className="upload-form">
            <div className="upload-input-wrap">
              <label htmlFor="file-upload" className="visually-hidden">
                Choose file to upload
              </label>
              <input
                id="file-upload"
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.docx"
              />
            </div>
            <button type="submit" className="btn primary" disabled={uploading}>
              {uploading ? 'Uploading...' : 'Upload File'}
            </button>
          </form>
        </section>

        <section className="card">
          <div className="tablist" role="tablist" aria-label="Workspace sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'files'}
              className="tab-btn"
              onClick={() => setActiveTab('files')}
            >
              Files ({files.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'activity'}
              className="tab-btn"
              onClick={() => setActiveTab('activity')}
            >
              Activity Log ({usage && usage.activity ? usage.activity.length : 0})
            </button>
          </div>

          {loadingData && files.length === 0 ? (
            <p className="muted">Loading tenant vault...</p>
          ) : activeTab === 'files' ? (
            <FileTable
              files={files}
              onDownload={(f) => handleDownload(f)}
              onPreview={handlePreview}
              onOpenVersions={(f) => setVersionsModalFileId(f.id)}
              onShare={handleShare}
              onDelete={handleDelete}
              busyId={busyId}
            />
          ) : (
            <ActivityLog activity={usage ? usage.activity : []} />
          )}
        </section>
      </main>

      <VersionsDialog
        file={versionsModalFile}
        onClose={() => setVersionsModalFileId('')}
        onRestore={handleRestore}
        onDownloadVersion={handleDownload}
      />

      <ShareDialog shareInfo={shareInfo} onClose={() => setShareInfo(null)} />

      <PreviewDialog previewData={previewData} onClose={closePreview} />
    </div>
  );
}
