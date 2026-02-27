import { useEffect, useMemo, useState } from 'react';

import type { UserDto } from '../../../api/users';
import { DashboardCard } from '../../Dashboard/components/DashboardCard';

type Paged<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

function fmtUtcDate(utc: string | null | undefined) {
  if (!utc) return '—';
  const d = new Date(utc);
  if (!Number.isFinite(d.getTime())) return '—';
  // Handle .NET default/min values (e.g., 0001-01-01) which show as 01/01/1 in the UI.
  if (d.getUTCFullYear() <= 1900) return '—';
  return d.toLocaleDateString([], { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function fmtUtcDateTime(utc: string | null | undefined) {
  if (!utc) return '—';
  const d = new Date(utc);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString([], {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function matchesSearch(haystack: string, q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return haystack.toLowerCase().includes(needle);
}

function tableEscapeHtml(v: string) {
  return v
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function paginate<T>(items: T[], page: number, pageSize: number): Paged<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * pageSize;
  const sliced = items.slice(start, start + pageSize);
  return { items: sliced, page: safePage, pageSize, total, totalPages };
}

export function buildPrintableUsersHtml(args: {
  generatedAtUtc: string;
  search: string;
  users: UserDto[];
}) {
  const rows = (args.users ?? [])
    .map((u) => {
      return `
        <tr>
          <td>${tableEscapeHtml(u.fullName ?? '—')}</td>
          <td>${tableEscapeHtml(u.username ?? '—')}</td>
          <td>${tableEscapeHtml(u.phone ?? '—')}</td>
          <td>${tableEscapeHtml(u.role ?? '—')}</td>
          <td>${tableEscapeHtml(u.isActive ? 'Yes' : 'No')}</td>
          <td>${tableEscapeHtml(fmtUtcDate(u.createdAt))}</td>
        </tr>`;
    })
    .join('');

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>YMS Users Report</title>
    <style>
      :root { --text:#0f172a; --muted: rgba(15,23,42,.65); --border: rgba(15,23,42,.10); --bg:#fff; --soft: rgba(15,23,42,.03); }
      * { box-sizing: border-box; }
      body { margin:0; padding:32px; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial; color: var(--text); background: var(--bg); }
      .header { display:flex; justify-content:space-between; align-items:flex-start; gap:24px; padding-bottom:16px; border-bottom:2px solid var(--border); margin-bottom:16px; }
      .title { font-size:18px; font-weight:900; }
      .sub { margin-top:6px; color: var(--muted); font-size:12px; line-height:1.35; }
      .meta { text-align:right; font-size:12px; color: var(--muted); line-height:1.4; }
      table { width:100%; border-collapse:collapse; border:1px solid var(--border); border-radius:12px; overflow:hidden; }
      thead th { background: var(--soft); font-size:12px; text-align:left; padding:10px; color: var(--muted); font-weight:900; border-bottom:1px solid var(--border); }
      tbody td { padding:10px; font-size:12px; border-bottom:1px solid rgba(15,23,42,.06); vertical-align:top; }
      tbody tr:last-child td { border-bottom:0; }
      @media print { body { padding:18px; } }
    </style>
  </head>
  <body>
    <div class="header">
      <div>
        <div class="title">Reports &amp; Analytics • Users</div>
        <div class="sub">User directory snapshot for the current dataset.</div>
      </div>
      <div class="meta">
        <div><strong>Generated</strong>: ${tableEscapeHtml(fmtUtcDateTime(args.generatedAtUtc))}</div>
        <div><strong>Search</strong>: ${tableEscapeHtml(args.search || '—')}</div>
        <div><strong>Total</strong>: ${args.users.length}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Username</th>
          <th>Phone No.</th>
          <th>Role</th>
          <th>Active</th>
          <th>Created</th>
        </tr>
      </thead>
      <tbody>
        ${rows || '<tr><td colspan="6">No users.</td></tr>'}
      </tbody>
    </table>
  </body>
</html>`;
}

export function UsersReport(props: { users: UserDto[]; search: string; pageSize?: number }) {
  const pageSize = props.pageSize ?? 12;
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    return (props.users ?? []).filter((u) => matchesSearch(`${u.fullName} ${u.username} ${u.role} ${u.email ?? ''} ${u.phone ?? ''}`, props.search));
  }, [props.search, props.users]);

  const paged = useMemo(() => paginate(filtered, page, pageSize), [filtered, page, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [props.search]);

  return (
    <DashboardCard title="Users" description="User directory snapshot.">
      <div className="reportsToolbar" style={{ padding: '0.75rem' }}>
        <div className="reportsToolbarLeft">
          <div className="reportsHint" style={{ padding: 0 }}>
            Showing {filtered.length} users.
          </div>
        </div>
      </div>

      <div className="reportsTableWrap">
        <div className="reportsPager">
          <button className="reportsPagerBtn" type="button" onClick={() => setPage((x) => Math.max(1, x - 1))} disabled={paged.page <= 1}>
            Prev
          </button>
          <div className="reportsPagerMeta">
            Page {paged.page} of {paged.totalPages}
          </div>
          <button
            className="reportsPagerBtn"
            type="button"
            onClick={() => setPage((x) => Math.min(paged.totalPages, x + 1))}
            disabled={paged.page >= paged.totalPages}
          >
            Next
          </button>
        </div>

        <div className="reportsTableHeader reportsColsUsers">
          <div>Name</div>
          <div>Username</div>
          <div>Phone No.</div>
          <div>Role</div>
          <div>Active</div>
          <div>Created</div>
        </div>

        {filtered.length === 0 ? (
          <div className="reportsEmpty">No users found.</div>
        ) : (
          paged.items.map((u) => (
            <div key={u.id} className="reportsTableRow reportsColsUsers">
              <div className="reportsStrong" data-label="Name">{u.fullName}</div>
              <div data-label="Username">{u.username}</div>
              <div data-label="Phone">{u.phone}</div>
              <div data-label="Role">{u.role}</div>
              <div data-label="Active">{u.isActive ? 'Yes' : 'No'}</div>
              <div data-label="Created">{fmtUtcDate(u.createdAt)}</div>
            </div>
          ))
        )}
      </div>
    </DashboardCard>
  );
}
