const express = require('express');
const parameters = require('../../config/parameters');
const { supabase, STORAGE_BUCKET } = require('../supabase');
const { getTenantStorageStats, logActivity } = require('../utils/storageHelpers');

const router = express.Router();

/**
 * GET /s/:token
 * Public expiring share-link download endpoint.
 * Returns HTTP 410 Gone with a clear message after expiry.
 */
router.get('/:token', async (req, res) => {
  try {
    const token = (req.params.token || '').trim();
    const { data: link, error } = await supabase
      .from('share_links')
      .select('*')
      .eq('token', token)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    if (!link) {
      return res.status(404).json({ error: 'Share link not found or file was deleted.' });
    }

    if (new Date(link.expires_at).getTime() <= Date.now()) {
      return res.status(410).json({
        error: `This share link has expired. Share links are only valid for ${parameters.SHARE_LINK_EXPIRY_MINUTES} minutes.`,
        expiredAt: link.expires_at,
      });
    }

    const { data: file } = await supabase
      .from('files')
      .select('*')
      .eq('id', link.file_id)
      .maybeSingle();

    if (!file || !file.current_version_id) {
      return res.status(404).json({ error: 'Shared file is no longer available.' });
    }

    const { data: version } = await supabase
      .from('file_versions')
      .select('*')
      .eq('id', file.current_version_id)
      .maybeSingle();

    if (!version) {
      return res.status(404).json({ error: 'Shared file version is missing.' });
    }

    const { data: blob, error: dlErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(version.storage_path);

    if (dlErr || !blob) {
      return res.status(500).json({ error: 'Failed to read shared file from cloud storage.' });
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const stats = await getTenantStorageStats(link.tenant_id);

    await logActivity({
      tenantId: link.tenant_id,
      userId: null,
      userName: 'Shared Link Visitor',
      action: 'download',
      fileName: file.name,
      details: `Downloaded via expiring share link (v${version.version_number})`,
      usedBytesAfter: stats.usedBytes,
    });

    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${file.name}"`);
    return res.send(buffer);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
