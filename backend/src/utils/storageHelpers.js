const crypto = require('crypto');
const path = require('path');
const parameters = require('../../config/parameters');
const { supabase, STORAGE_BUCKET } = require('../supabase');

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(filename) {
  return path.extname(filename || '').replace('.', '').toLowerCase();
}

function sanitizeFilename(filename) {
  return path.basename(filename || 'unnamed').replace(/[^\w.\- ()]/g, '_');
}

function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Computes total bytes currently used by a tenant.
 * Identical content (same storage_path via deduplication) is counted once.
 * Every distinct stored version counts toward the tenant's quota.
 */
async function getTenantStorageStats(tenantId) {
  const { data: versions, error } = await supabase
    .from('file_versions')
    .select('storage_path, size_bytes')
    .eq('tenant_id', tenantId);

  if (error) {
    throw new Error('Failed to compute tenant storage usage: ' + error.message);
  }

  const uniqueBlobs = new Map();
  let logicalTotalBytes = 0;

  for (const v of versions || []) {
    const size = Number(v.size_bytes) || 0;
    logicalTotalBytes += size;
    if (!uniqueBlobs.has(v.storage_path)) {
      uniqueBlobs.set(v.storage_path, size);
    }
  }

  let usedBytes = 0;
  for (const size of uniqueBlobs.values()) {
    usedBytes += size;
  }

  const quotaBytes = parameters.QUOTA_BYTES;
  const remainingBytes = Math.max(0, quotaBytes - usedBytes);

  return {
    usedBytes,
    quotaBytes,
    remainingBytes,
    usedPercent: Number(((usedBytes / quotaBytes) * 100).toFixed(2)),
    totalVersionsStored: (versions || []).length,
    uniqueBlobsStored: uniqueBlobs.size,
    deduplicatedBytesSaved: Math.max(0, logicalTotalBytes - usedBytes),
  };
}

/**
 * Deletes an object from Supabase Storage only if no file_versions row still references it.
 */
async function cleanupUnreferencedBlobs(storagePaths) {
  const uniquePaths = [...new Set((storagePaths || []).filter(Boolean))];
  const toDelete = [];

  for (const storagePath of uniquePaths) {
    const { count, error } = await supabase
      .from('file_versions')
      .select('id', { count: 'exact', head: true })
      .eq('storage_path', storagePath);

    if (!error && count === 0) {
      toDelete.push(storagePath);
    }
  }

  if (toDelete.length > 0) {
    const { error: removeErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove(toDelete);

    if (removeErr) {
      console.error('Supabase Storage cleanup warning:', removeErr.message);
    }
  }
}

async function logActivity({ tenantId, userId, userName, action, fileName, details, usedBytesAfter }) {
  const { error } = await supabase.from('activity_logs').insert({
    tenant_id: tenantId,
    user_id: userId || null,
    user_name: userName,
    action,
    file_name: fileName,
    details: details || null,
    used_bytes_after: usedBytesAfter,
  });

  if (error) {
    console.error('Activity log insert warning:', error.message);
  }
}

module.exports = {
  formatBytes,
  getFileExtension,
  sanitizeFilename,
  computeSha256,
  getTenantStorageStats,
  cleanupUnreferencedBlobs,
  logActivity,
};
