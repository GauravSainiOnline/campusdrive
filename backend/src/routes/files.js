const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const parameters = require('../../config/parameters');
const { supabase, STORAGE_BUCKET } = require('../supabase');
const { requireAuth } = require('../middleware/auth');
const {
  formatBytes,
  getFileExtension,
  sanitizeFilename,
  computeSha256,
  getTenantStorageStats,
  cleanupUnreferencedBlobs,
  logActivity,
} = require('../utils/storageHelpers');

const router = express.Router();

// Store uploaded file in RAM temporarily before streaming to Supabase Storage (stateless: never write to disk)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB hard cap so our quota checker returns exact numbers
  },
});

/**
 * Helper to fetch a file and enforce strict tenant isolation.
 * Returns { errorStatus, errorMessage, file }.
 */
async function getOwnedFileOrError(fileId, tenantId) {
  const { data: file, error } = await supabase
    .from('files')
    .select('*')
    .eq('id', fileId)
    .maybeSingle();

  if (error) {
    return { errorStatus: 500, errorMessage: error.message };
  }
  if (!file) {
    return { errorStatus: 404, errorMessage: 'File not found.' };
  }
  if (file.tenant_id !== tenantId) {
    return {
      errorStatus: 403,
      errorMessage: 'Access denied: this file belongs to another tenant.',
    };
  }
  return { file };
}

/**
 * GET /api/files
 * Lists all files and their versions for the authenticated tenant only.
 */
router.get('/', requireAuth, async (req, res) => {
  try {
    const { data: files, error: filesErr } = await supabase
      .from('files')
      .select('*')
      .eq('tenant_id', req.user.tenantId)
      .order('updated_at', { ascending: false });

    if (filesErr) {
      return res.status(500).json({ error: filesErr.message });
    }

    const { data: versions, error: verErr } = await supabase
      .from('file_versions')
      .select('id, file_id, version_number, size_bytes, content_hash, uploaded_by, created_at')
      .eq('tenant_id', req.user.tenantId)
      .order('version_number', { ascending: false });

    if (verErr) {
      return res.status(500).json({ error: verErr.message });
    }

    const versionsByFile = new Map();
    for (const v of versions || []) {
      if (!versionsByFile.has(v.file_id)) {
        versionsByFile.set(v.file_id, []);
      }
      versionsByFile.get(v.file_id).push(v);
    }

    const enriched = (files || []).map((f) => {
      const fileVersions = versionsByFile.get(f.id) || [];
      const currentVersion =
        fileVersions.find((v) => v.id === f.current_version_id) || fileVersions[0] || null;
      return {
        ...f,
        currentVersion,
        versions: fileVersions,
      };
    });

    return res.json({ files: enriched });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/files
 * Uploads a file to Supabase Storage, enforces allowed types, tenant quota,
 * deduplication by SHA-256 content hash, and versioning (max 3 versions kept).
 */
router.post('/', requireAuth, (req, res) => {
  upload.single('file')(req, res, async (multerErr) => {
    if (multerErr) {
      return res.status(400).json({ error: multerErr.message });
    }

    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded. Attach a file under field "file".' });
      }

      const cleanName = sanitizeFilename(req.file.originalname);
      const ext = getFileExtension(cleanName);

      if (!parameters.ALLOWED_EXTENSIONS.includes(ext)) {
        return res.status(400).json({
          error: `File type ".${ext || 'unknown'}" is rejected. Allowed file types: ${parameters.ALLOWED_EXTENSIONS.map((e) => e.toUpperCase()).join(', ')}.`,
        });
      }

      const fileSize = req.file.size;
      const contentHash = computeSha256(req.file.buffer);
      const storagePath = `tenants/${req.user.tenantId}/blobs/${contentHash}.${ext}`;

      // Check if this exact content already exists in this tenant (Bonus: Deduplication)
      const { data: existingBlob } = await supabase
        .from('file_versions')
        .select('id')
        .eq('tenant_id', req.user.tenantId)
        .eq('storage_path', storagePath)
        .limit(1)
        .maybeSingle();

      const isDeduplicated = Boolean(existingBlob);
      const statsBefore = await getTenantStorageStats(req.user.tenantId);

      // Enforce 15 MB quota with exact numbers (deduplicated files store 0 extra bytes)
      if (!isDeduplicated && statsBefore.usedBytes + fileSize > parameters.QUOTA_BYTES) {
        return res.status(413).json({
          error: `Storage quota exceeded! Used ${formatBytes(statsBefore.usedBytes)} (${statsBefore.usedBytes} bytes) of ${parameters.QUOTA_MB} MB (${parameters.QUOTA_BYTES} bytes). File "${cleanName}" is ${formatBytes(fileSize)} (${fileSize} bytes), exceeding the remaining ${formatBytes(statsBefore.remainingBytes)} (${statsBefore.remainingBytes} bytes).`,
          quota: statsBefore,
          fileSizeBytes: fileSize,
        });
      }

      // Upload bytes to Supabase Storage if not already stored
      if (!isDeduplicated) {
        const { error: uploadErr } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(storagePath, req.file.buffer, {
            contentType: req.file.mimetype || 'application/octet-stream',
            upsert: true,
          });

        if (uploadErr) {
          return res.status(500).json({
            error: 'Cloud object storage upload failed: ' + uploadErr.message,
          });
        }
      }

      // Check if a file with the same name already exists for this tenant (Versioning)
      let { data: fileRecord, error: findErr } = await supabase
        .from('files')
        .select('*')
        .eq('tenant_id', req.user.tenantId)
        .eq('name', cleanName)
        .maybeSingle();

      if (findErr) {
        return res.status(500).json({ error: findErr.message });
      }

      const detectedMime =
        (parameters.ALLOWED_MIME_TYPES[ext] && parameters.ALLOWED_MIME_TYPES[ext][0]) ||
        req.file.mimetype;

      if (!fileRecord) {
        const { data: createdFile, error: createFileErr } = await supabase
          .from('files')
          .insert({
            tenant_id: req.user.tenantId,
            name: cleanName,
            extension: ext,
            mime_type: detectedMime,
            created_by: req.user.id,
          })
          .select()
          .single();

        if (createFileErr) {
          if (!isDeduplicated) await cleanupUnreferencedBlobs([storagePath]);
          return res.status(500).json({ error: createFileErr.message });
        }
        fileRecord = createdFile;
      }

      const { data: existingVersions } = await supabase
        .from('file_versions')
        .select('*')
        .eq('file_id', fileRecord.id)
        .order('version_number', { ascending: false });

      const nextVersionNumber =
        existingVersions && existingVersions.length > 0
          ? existingVersions[0].version_number + 1
          : 1;

      const { data: newVersion, error: verInsertErr } = await supabase
        .from('file_versions')
        .insert({
          file_id: fileRecord.id,
          tenant_id: req.user.tenantId,
          version_number: nextVersionNumber,
          storage_path: storagePath,
          size_bytes: fileSize,
          content_hash: contentHash,
          uploaded_by: req.user.id,
        })
        .select()
        .single();

      if (verInsertErr) {
        if (!isDeduplicated) await cleanupUnreferencedBlobs([storagePath]);
        return res.status(500).json({ error: verInsertErr.message });
      }

      await supabase
        .from('files')
        .update({
          current_version_id: newVersion.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', fileRecord.id);

      // Keep only latest MAX_VERSIONS (3); delete older versions automatically
      const { data: allVersions } = await supabase
        .from('file_versions')
        .select('*')
        .eq('file_id', fileRecord.id)
        .order('version_number', { ascending: false });

      let prunedCount = 0;
      if (allVersions && allVersions.length > parameters.MAX_VERSIONS) {
        const toPrune = allVersions.slice(parameters.MAX_VERSIONS);
        const pruneIds = toPrune.map((v) => v.id);
        const prunePaths = toPrune.map((v) => v.storage_path);

        await supabase.from('file_versions').delete().in('id', pruneIds);
        await cleanupUnreferencedBlobs(prunePaths);
        prunedCount = toPrune.length;
      }

      const statsAfter = await getTenantStorageStats(req.user.tenantId);

      await logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'upload',
        fileName: cleanName,
        details: `Version v${nextVersionNumber} (${formatBytes(fileSize)})${isDeduplicated ? ' · Deduplicated' : ''}${prunedCount ? ` · Oldest ${prunedCount} version removed` : ''}`,
        usedBytesAfter: statsAfter.usedBytes,
      });

      return res.status(201).json({
        message: 'File uploaded to cloud object storage.',
        file: {
          ...fileRecord,
          current_version_id: newVersion.id,
        },
        version: newVersion,
        deduplicated: isDeduplicated,
        prunedOldVersions: prunedCount,
        usage: statsAfter,
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });
});

/**
 * GET /api/files/:id/download
 * Streams the file from Supabase Storage (supports ?versionId=... and ?inline=1 for previews).
 */
router.get('/:id/download', requireAuth, async (req, res) => {
  try {
    const check = await getOwnedFileOrError(req.params.id, req.user.tenantId);
    if (check.errorStatus) {
      return res.status(check.errorStatus).json({ error: check.errorMessage });
    }

    const file = check.file;
    const versionId = req.query.versionId || file.current_version_id;

    const { data: version, error: verErr } = await supabase
      .from('file_versions')
      .select('*')
      .eq('id', versionId)
      .eq('file_id', file.id)
      .maybeSingle();

    if (verErr || !version) {
      return res.status(404).json({ error: 'Requested file version not found.' });
    }

    const { data: blob, error: dlErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(version.storage_path);

    if (dlErr || !blob) {
      return res.status(500).json({
        error: 'Failed to retrieve file from cloud storage: ' + (dlErr ? dlErr.message : 'Empty'),
      });
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const isInline = req.query.inline === '1';

    if (!isInline) {
      const stats = await getTenantStorageStats(req.user.tenantId);
      await logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'download',
        fileName: file.name,
        details: `Downloaded version v${version.version_number}`,
        usedBytesAfter: stats.usedBytes,
      });
    }

    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename="${file.name}"`
    );
    return res.send(buffer);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/files/:id/restore
 * Restores an older version as the active current version.
 */
router.post('/:id/restore', requireAuth, async (req, res) => {
  try {
    const check = await getOwnedFileOrError(req.params.id, req.user.tenantId);
    if (check.errorStatus) {
      return res.status(check.errorStatus).json({ error: check.errorMessage });
    }

    const file = check.file;
    const versionId = req.body.versionId;
    if (!versionId) {
      return res.status(400).json({ error: 'versionId is required.' });
    }

    const { data: version } = await supabase
      .from('file_versions')
      .select('*')
      .eq('id', versionId)
      .eq('file_id', file.id)
      .maybeSingle();

    if (!version) {
      return res.status(404).json({ error: 'Version not found for this file.' });
    }

    await supabase
      .from('files')
      .update({
        current_version_id: version.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', file.id);

    const stats = await getTenantStorageStats(req.user.tenantId);
    await logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userName: req.user.name,
      action: 'restore',
      fileName: file.name,
      details: `Restored active version to v${version.version_number}`,
      usedBytesAfter: stats.usedBytes,
    });

    return res.json({
      message: `Restored ${file.name} to version v${version.version_number}.`,
      currentVersionId: version.id,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/files/:id/share
 * Creates a public expiring share link (valid for SHARE_LINK_EXPIRY_MINUTES = 10 min).
 */
router.post('/:id/share', requireAuth, async (req, res) => {
  try {
    const check = await getOwnedFileOrError(req.params.id, req.user.tenantId);
    if (check.errorStatus) {
      return res.status(check.errorStatus).json({ error: check.errorMessage });
    }

    const file = check.file;
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(
      Date.now() + parameters.SHARE_LINK_EXPIRY_MINUTES * 60 * 1000
    ).toISOString();

    const { data: shareLink, error } = await supabase
      .from('share_links')
      .insert({
        tenant_id: req.user.tenantId,
        file_id: file.id,
        token,
        created_by: req.user.id,
        expires_at: expiresAt,
      })
      .select()
      .single();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const stats = await getTenantStorageStats(req.user.tenantId);
    await logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userName: req.user.name,
      action: 'share',
      fileName: file.name,
      details: `Created share link (expires in ${parameters.SHARE_LINK_EXPIRY_MINUTES} minutes)`,
      usedBytesAfter: stats.usedBytes,
    });

    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const shareUrl = `${protocol}://${req.get('host')}/s/${token}`;

    return res.status(201).json({
      token: shareLink.token,
      shareUrl,
      expiresAt: shareLink.expires_at,
      expiresInMinutes: parameters.SHARE_LINK_EXPIRY_MINUTES,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/files/:id
 * Deletes a file and all of its versions, freeing cloud storage space immediately.
 */
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const check = await getOwnedFileOrError(req.params.id, req.user.tenantId);
    if (check.errorStatus) {
      return res.status(check.errorStatus).json({ error: check.errorMessage });
    }

    const file = check.file;
    const { data: versions } = await supabase
      .from('file_versions')
      .select('storage_path')
      .eq('file_id', file.id);

    const candidatePaths = (versions || []).map((v) => v.storage_path);

    const { error: delErr } = await supabase.from('files').delete().eq('id', file.id);
    if (delErr) {
      return res.status(500).json({ error: delErr.message });
    }

    await cleanupUnreferencedBlobs(candidatePaths);
    const statsAfter = await getTenantStorageStats(req.user.tenantId);

    await logActivity({
      tenantId: req.user.tenantId,
      userId: req.user.id,
      userName: req.user.name,
      action: 'delete',
      fileName: file.name,
      details: `Deleted file and all versions`,
      usedBytesAfter: statsAfter.usedBytes,
    });

    return res.json({
      message: `Deleted "${file.name}" and freed storage space.`,
      usage: statsAfter,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
