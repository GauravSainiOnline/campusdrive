export default function ActivityLog({ activity }) {
  if (!activity || activity.length === 0) {
    return <p className="muted">No activity recorded for this tenant yet.</p>;
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby="activity-table-caption"
      className="table-wrapper"
    >
      <table className="data-table activity-table">
        <caption id="activity-table-caption" className="visually-hidden">
          Tenant activity log
        </caption>
        <thead>
          <tr>
            <th>Action</th>
            <th>File</th>
            <th>User</th>
            <th>Details</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {activity.map((item) => (
            <tr key={item.id}>
              <th>
                <span className={`action-pill ${item.action}`}>{item.action}</span>
              </th>
              <td>{item.file_name}</td>
              <td>{item.user_name}</td>
              <td className="muted small">{item.details || '—'}</td>
              <td className="muted small">{new Date(item.created_at).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
