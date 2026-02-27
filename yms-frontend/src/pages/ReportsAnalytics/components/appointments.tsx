import { useEffect, useMemo, useState } from 'react';

import type { AppointmentDto, AppointmentStatus } from '../../../api/appointments';
import { DashboardCard } from '../../Dashboard/components/DashboardCard';

type EffectiveRange = {
  fromDate: string;
  toDate: string;
  label: string;
};

type Paged<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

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

function fmtUtcDate(utc: string | null | undefined) {
  if (!utc) return '—';
  const d = new Date(utc);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString([], { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function timeToMinutes(t: string): number | null {
  const s = (t ?? '').trim();
  if (!s) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function isUtcWithinLocalTimeWindow(utc: string | null | undefined, fromTime: string, toTime: string) {
  const fromMin = timeToMinutes(fromTime);
  const toMin = timeToMinutes(toTime);
  if (fromMin === null && toMin === null) return true;
  if (!utc) return false;
  const d = new Date(utc);
  const ms = d.getTime();
  if (!Number.isFinite(ms)) return false;
  const mins = d.getHours() * 60 + d.getMinutes();
  if (fromMin !== null && mins < fromMin) return false;
  if (toMin !== null && mins > toMin) return false;
  return true;
}

function matchesSearch(haystack: string, q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return haystack.toLowerCase().includes(needle);
}

function normalizeAppointmentStatus(s: string) {
  return (s ?? '').replace(/\s+/g, '').toLowerCase();
}

function getAppointmentCheckedOutAtUtc(a: AppointmentDto): string | null {
  const items = a.history ?? [];
  const checkedOutItems = items.filter((h) => normalizeAppointmentStatus(h.status) === 'checkedout');
  if (checkedOutItems.length === 0) return null;
  checkedOutItems.sort((x, y) => new Date(x.atUtc).getTime() - new Date(y.atUtc).getTime());
  return checkedOutItems[checkedOutItems.length - 1]?.atUtc ?? null;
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

export function buildPrintableAppointmentsHtml(args: {
  generatedAtUtc: string;
  rangeLabel: string;
  search: string;
  fromTime: string;
  toTime: string;
  status: AppointmentStatus | 'All';
  appointments: AppointmentDto[];
}) {
  const rows = (args.appointments ?? [])
    .map((a) => {
      return `
        <tr>
          <td>${tableEscapeHtml(a.code ?? a.id)}</td>
          <td>${tableEscapeHtml(a.truckId ?? '—')}</td>
          <td>${tableEscapeHtml(a.driver ?? '—')}</td>
          <td>${tableEscapeHtml(a.status ?? '—')}</td>
          <td>${tableEscapeHtml(fmtUtcDateTime(a.scheduledStartUtc))}</td>
          <td>${tableEscapeHtml(fmtUtcDateTime(a.scheduledEndUtc))}</td>
        </tr>`;
    })
    .join('');

  const timeLabel = (() => {
    const f = args.fromTime?.trim();
    const t = args.toTime?.trim();
    if (!f && !t) return '—';
    return `${f || '—'} → ${t || '—'}`;
  })();

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>YMS Appointments Report</title>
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
        <div class="title">Reports &amp; Analytics • Appointments</div>
        <div class="sub">Appointments list for the selected date range and filters.</div>
      </div>
      <div class="meta">
        <div><strong>Generated</strong>: ${tableEscapeHtml(fmtUtcDateTime(args.generatedAtUtc))}</div>
        <div><strong>Range</strong>: ${tableEscapeHtml(args.rangeLabel)}</div>
        <div><strong>Time</strong>: ${tableEscapeHtml(timeLabel)}</div>
        <div><strong>Status</strong>: ${tableEscapeHtml(args.status)}</div>
        <div><strong>Search</strong>: ${tableEscapeHtml(args.search || '—')}</div>
        <div><strong>Total</strong>: ${args.appointments.length}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Appointment</th>
          <th>Truck</th>
          <th>Driver</th>
          <th>Status</th>
          <th>Scheduled Start</th>
          <th>Scheduled End</th>
        </tr>
      </thead>
      <tbody>
        ${rows || '<tr><td colspan="6">No appointments.</td></tr>'}
      </tbody>
    </table>
  </body>
</html>`;
}

export function filterAppointments(args: {
  appointments: AppointmentDto[];
  search: string;
  fromTime: string;
  toTime: string;
  status: AppointmentStatus | 'All';
}) {
  return (args.appointments ?? [])
    .filter((a) => (args.status === 'All' ? true : a.status === args.status))
    .filter((a) => {
      // For checked-out appointments, use the actual checkout time for time filtering
      // instead of the scheduled start time
      const timeUtc = a.status === 'CheckedOut' ? getAppointmentCheckedOutAtUtc(a) : a.scheduledStartUtc;
      return isUtcWithinLocalTimeWindow(timeUtc, args.fromTime, args.toTime);
    })
    .filter((a) =>
      matchesSearch(
        `${a.code} ${a.truckId} ${a.driver} ${a.status} ${a.type ?? ''} ${a.gateName ?? ''}`,
        args.search
      )
    );
}

export function AppointmentsReport(props: {
  appointments: AppointmentDto[];
  checkedOutAppointments?: AppointmentDto[];
  search: string;
  fromTime: string;
  toTime: string;
  effectiveRange: EffectiveRange;
  status: AppointmentStatus | 'All';
  onStatusChange: (next: AppointmentStatus | 'All') => void;
  pageSize?: number;
}) {
  const pageSize = props.pageSize ?? 10;
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const allAppointments = [...(props.appointments ?? []), ...(props.checkedOutAppointments ?? [])];
    // Remove duplicates by id
    const uniqueAppointments = Array.from(new Map(allAppointments.map((a) => [a.id, a])).values());
    return filterAppointments({
      appointments: uniqueAppointments,
      search: props.search,
      fromTime: props.fromTime,
      toTime: props.toTime,
      status: props.status,
    });
  }, [props.appointments, props.checkedOutAppointments, props.fromTime, props.search, props.status, props.toTime]);

  const paged = useMemo(() => paginate(filtered, page, pageSize), [filtered, page, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [props.search, props.fromTime, props.toTime, props.effectiveRange.fromDate, props.effectiveRange.toDate, props.status]);

  const statusOptions: Array<AppointmentStatus | 'All'> = [
    'All',
    'Scheduled',
    'Rescheduled',
    'CheckedIn',
    'Completed',
    'CheckedOut',
    'CheckedInDenied',
    'CheckedOutDenied',
    'Missed',
    'Cancelled',
  ];

  return (
    <DashboardCard title="Appointments" description="Appointments within the selected date range.">
      <div className="reportsToolbar" style={{ padding: '0.75rem' }}>
        <div className="reportsToolbarLeft">
          <select
            className="reportsSelect"
            value={props.status}
            onChange={(e) => props.onStatusChange(e.target.value as AppointmentStatus | 'All')}
            aria-label="Status"
          >
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <div className="reportsHint" style={{ padding: 0 }}>
            Showing {filtered.length} appointments.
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

        <div className="reportsTableHeader reportsColsAppointments">
          <div>Appointment</div>
          <div>Truck</div>
          <div>Driver</div>
          <div>Status</div>
          <div>Start</div>
          <div>End</div>
        </div>

        {filtered.length === 0 ? (
          <div className="reportsEmpty">No appointments found.</div>
        ) : (
          paged.items.map((a) => (
            <div key={a.id} className="reportsTableRow reportsColsAppointments">
              <div className="reportsStrong" data-label="Appointment">{a.code ?? a.id}</div>
              <div data-label="Truck">{a.truckId}</div>
              <div data-label="Driver">{a.driver}</div>
              <div data-label="Status">{a.status}</div>
              <div data-label="Start">{fmtUtcDate(a.scheduledStartUtc)}</div>
              <div data-label="End">{fmtUtcDate(a.scheduledEndUtc)}</div>
            </div>
          ))
        )}
      </div>
    </DashboardCard>
  );
}
