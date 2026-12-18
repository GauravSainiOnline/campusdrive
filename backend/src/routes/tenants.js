const express = require('express');
const parameters = require('../../config/parameters');
const { supabase } = require('../supabase');
const { requireAuth } = require('../middleware/auth');
const { getTenantStorageStats } = require('../utils/storageHelpers');

const router = express.Router();

/**
 * GET /api/tenants/:id/usage
 * Returns quota, storage usage, deduplication savings, and usage history chart points.
 * Strictly enforces tenant isolation (403 if :id !== req.user.tenantId).
 */
router.get('/:id/usage', requireAuth, async (req, res) => {
  try {
    if (req.params.id !== req.user.tenantId) {
      return res.status(403).json({
        error: 'Access denied: you cannot view storage usage for another tenant.',
      });
    }

    const stats = await getTenantStorageStats(req.user.tenantId);

    const { data: logs, error: logErr } = await supabase
      .from('activity_logs')
      .select('id, action, file_name, user_name, details, used_bytes_after, created_at')
      .eq('tenant_id', req.user.tenantId)
      .order('created_at', { ascending: true })
      .limit(100);

    if (logErr) {
      return res.status(500).json({ error: logErr.message });
    }

    return res.json({
      tenantId: req.user.tenantId,
      ...stats,
      parameters: {
        quotaMb: parameters.QUOTA_MB,
        quotaBytes: parameters.QUOTA_BYTES,
        shareLinkExpiryMinutes: parameters.SHARE_LINK_EXPIRY_MINUTES,
        maxVersions: parameters.MAX_VERSIONS,
        allowedFileTypes: parameters.ALLOWED_EXTENSIONS,
      },
      usageHistory: (logs || []).map((entry) => ({
        time: entry.created_at,
        usedBytes: Number(entry.used_bytes_after) || 0,
        action: entry.action,
        fileName: entry.file_name,
      })),
      activity: [...(logs || [])].reverse(),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
