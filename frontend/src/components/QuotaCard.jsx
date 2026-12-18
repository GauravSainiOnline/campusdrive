import { formatBytes } from '../api';

export default function QuotaCard({ usage }) {
  if (!usage) return null;

  const pct = Math.min(100, usage.usedPercent || 0);
  const danger = pct >= 85;
  const history = usage.usageHistory || [];

  // Build simple responsive SVG chart points for Storage Usage Over Time (Bonus feature)
  const chartWidth = 420;
  const chartHeight = 110;
  const pad = 12;
  const maxY = usage.quotaBytes || 15 * 1024 * 1024;
  const points =
    history.length > 0
      ? history.map((pt, idx) => {
          const x =
            history.length === 1
              ? chartWidth / 2
              : pad + (idx / (history.length - 1)) * (chartWidth - pad * 2);
          const y =
            chartHeight - pad - (Math.min(pt.usedBytes, maxY) / maxY) * (chartHeight - pad * 2);
          return { x, y, pt };
        })
      : [];

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <section className="grid-2" aria-label="Storage quota and usage chart">
      <div className="card">
        <div className="card-head">
          <h2>Tenant Storage Quota</h2>
          <span className={`pill ${danger ? 'warn' : 'ok'}`}>{pct}% used</span>
        </div>

        <div className="meter-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div
            className={`meter-fill ${danger ? 'warn' : ''}`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="quota-stats">
          <div>
            <span className="stat-label">Used</span>
            <strong>{formatBytes(usage.usedBytes)}</strong>
          </div>
          <div>
            <span className="stat-label">Remaining</span>
            <strong>{formatBytes(usage.remainingBytes)}</strong>
          </div>
          <div>
            <span className="stat-label">Total Quota</span>
            <strong>{formatBytes(usage.quotaBytes)}</strong>
          </div>
        </div>

        <div className="dedup-note">
          <span>
            Stored versions: <strong>{usage.totalVersionsStored}</strong> · Unique blobs:{' '}
            <strong>{usage.uniqueBlobsStored}</strong>
          </span>
          {usage.deduplicatedBytesSaved > 0 && (
            <span className="pill ok">
              Deduplication saved {formatBytes(usage.deduplicatedBytesSaved)}
            </span>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Usage Over Time</h2>
          <span className="muted small">Quota cap: 15 MB</span>
        </div>

        {points.length === 0 ? (
          <p className="muted chart-empty">
            Upload or delete files to see your tenant&apos;s storage usage timeline.
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="usage-chart"
            role="img"
            aria-label="Storage usage over time line chart"
          >
            <line
              x1={pad}
              y1={pad}
              x2={chartWidth - pad}
              y2={pad}
              stroke="#fca5a5"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            <line
              x1={pad}
              y1={chartHeight - pad}
              x2={chartWidth - pad}
              y2={chartHeight - pad}
              stroke="#cbd5e1"
              strokeWidth="1"
            />
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="#2563eb"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polyline}
              />
            )}
            {points.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r="3.5" fill="#1d4ed8">
                <title>
                  {p.pt.action}: {p.pt.fileName} ({formatBytes(p.pt.usedBytes)})
                </title>
              </circle>
            ))}
          </svg>
        )}
      </div>
    </section>
  );
}
