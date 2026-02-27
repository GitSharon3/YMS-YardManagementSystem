
import { useEffect, useMemo, useState } from 'react';

import { getAppointmentActivityTimeline, type AppointmentActivityTimelineDto, type AppointmentDto } from '../../../api/appointments';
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

function fmtUtcDate(utc: string | null | undefined) {
  if (!utc) return '—';
  const d = new Date(utc);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString([], {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function fmtUtcTime(utc: string | null | undefined) {
  if (!utc) return '—';
  const d = new Date(utc);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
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

export function buildPrintableAppointmentJourneyHtml(args: {
  generatedAtUtc: string;
  search: string;
  rangeLabel: string;
  fromTime: string;
  toTime: string;
  appointmentStatus?: string;
  timeline: AppointmentActivityTimelineDto;
}) {
  const currentStatus = (() => {
    const override = (args.appointmentStatus ?? '').trim();
    if (override) return override;

    const items = (args.timeline.items ?? [])
      .filter((it) => !!it.occurredAtUtc)
      .slice()
      .sort((a, b) => new Date(a.occurredAtUtc).getTime() - new Date(b.occurredAtUtc).getTime());

    const apptItems = items.filter((it) => (it.source ?? '').toLowerCase() === 'appointment');
    const last = (apptItems.length > 0 ? apptItems[apptItems.length - 1] : items[items.length - 1]) ?? null;
    return last?.type ?? '—';
  })();

  const rows = (args.timeline.items ?? [])
    .filter((it) => !!it.occurredAtUtc)
    .slice()
    .sort((a, b) => new Date(a.occurredAtUtc).getTime() - new Date(b.occurredAtUtc).getTime())
    .map((it) => {
      return `
        <tr>
          <td>${tableEscapeHtml(fmtUtcDate(it.occurredAtUtc))}</td>
          <td>${tableEscapeHtml(fmtUtcTime(it.occurredAtUtc))}</td>
          <td>${tableEscapeHtml(it.type ?? '—')}</td>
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
    <title>YMS Appointment Journey Report</title>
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
        <div class="title">Reports &amp; Analytics • Appointment Journey</div>
        <div class="sub">Full timeline from check-in through check-out/completion (including yard/dock events).</div>
      </div>
      <div class="meta">
        <div><strong>Generated</strong>: ${tableEscapeHtml(fmtUtcDateTime(args.generatedAtUtc))}</div>
        <div><strong>Range</strong>: ${tableEscapeHtml(args.rangeLabel || '—')}</div>
        <div><strong>Time</strong>: ${tableEscapeHtml(timeLabel)}</div>
        <div><strong>Search</strong>: ${tableEscapeHtml(args.search || '—')}</div>
      </div>
    </div>

    <div style="margin-bottom: 12px; font-size: 12px; color: rgba(15,23,42,.75); line-height: 1.55;">
      <div><strong>Appointment</strong>: ${tableEscapeHtml(args.timeline.appointmentCode || args.timeline.appointmentId)}</div>
      <div><strong>Vehicle</strong>: ${tableEscapeHtml(args.timeline.vehicleNumber || '—')}</div>
      <div><strong>Driver</strong>: ${tableEscapeHtml(args.timeline.driverName || '—')}</div>
      <div><strong>Current Status</strong>: ${tableEscapeHtml(currentStatus)}</div>
      <div><strong>Checked In</strong>: ${tableEscapeHtml(fmtUtcDateTime(args.timeline.checkedInAtUtc))}</div>
      <div><strong>Checked Out</strong>: ${tableEscapeHtml(fmtUtcDateTime(args.timeline.checkedOutAtUtc))}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Time</th>
          <th>Event</th>
        </tr>
      </thead>
      <tbody>
        ${rows || '<tr><td colspan="3">No timeline events.</td></tr>'}
      </tbody>
    </table>
  </body>
</html>`;
}

export function ActivityReport(props: {
  appointments: AppointmentDto[];
  checkedOutAppointments?: AppointmentDto[];
  search: string;
  fromTime: string;
  toTime: string;
  effectiveRange: EffectiveRange;
  onRequestPdfPreview: (args: { html: string }) => void;
  pageSize?: number;
}) {
  const pageSize = props.pageSize ?? 12;
  const [page, setPage] = useState(1);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const allAppointments = [...(props.appointments ?? []), ...(props.checkedOutAppointments ?? [])];
    // Remove duplicates by id
    const uniqueAppointments = Array.from(new Map(allAppointments.map((a) => [a.id, a])).values());
    return uniqueAppointments.filter((a) =>
      matchesSearch(
        `${a.code} ${a.truckId} ${a.driver} ${a.status} ${a.type ?? ''} ${a.gateName ?? ''}`,
        props.search,
      ),
    );
  }, [props.appointments, props.checkedOutAppointments, props.search]);

  const paged = useMemo(() => paginate(filtered, page, pageSize), [filtered, page, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [props.search, props.fromTime, props.toTime, props.effectiveRange.fromDate, props.effectiveRange.toDate]);

  async function downloadAppointmentPdf(appt: AppointmentDto) {
    try {
      setError(null);
      setDownloadingId(appt.id);
      const timeline = await getAppointmentActivityTimeline(appt.id);

      const html = buildPrintableAppointmentJourneyHtml({
        generatedAtUtc: new Date().toISOString(),
        search: props.search,
        rangeLabel: props.effectiveRange.label,
        fromTime: props.fromTime,
        toTime: props.toTime,
        appointmentStatus: appt.status,
        timeline: timeline as AppointmentActivityTimelineDto,
      });

      props.onRequestPdfPreview({ html });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to build appointment activity PDF');
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <DashboardCard title="Activity" description="Appointment journey (CheckedIn → CheckedOut/Completed with all events in between).">
      <div className="reportsToolbar" style={{ padding: '0.75rem' }}>
        <div className="reportsToolbarLeft">
          <div className="reportsHint" style={{ padding: 0 }}>
            Showing {filtered.length} appointments.
          </div>
        </div>
      </div>

      {error ? <div className="reportsEmpty">{error}</div> : null}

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

        <div className="reportsTableHeader reportsColsActivity">
          <div>Appointment</div>
          <div>Vehicle</div>
          <div>Driver</div>
          <div>Status</div>
          <div>Scheduled</div>
          <div style={{ textAlign: 'right' }}>PDF</div>
        </div>

        {filtered.length === 0 ? (
          <div className="reportsEmpty">No appointments found.</div>
        ) : (
          paged.items.map((a) => (
            <div key={a.id} className="reportsTableRow reportsColsActivity reportsRowAnimated">
              <div className="reportsStrong" data-label="Appointment">{a.code}</div>
              <div data-label="Vehicle">{a.truckId}</div>
              <div data-label="Driver">{a.driver}</div>
              <div data-label="Status">{a.status}</div>
              <div className="reportsClamp" data-label="Scheduled">
                <div style={{ fontWeight: 800 }}>{fmtUtcDate(a.scheduledStartUtc)}</div>
                <div style={{ color: 'rgba(15, 23, 42, 0.65)', fontSize: '0.85rem' }}>
                  {fmtUtcTime(a.scheduledStartUtc)} → {fmtUtcTime(a.scheduledEndUtc)}
                </div>
              </div>
              <div style={{ textAlign: 'right' }} data-label="PDF">
                <button className="reportsBtn" type="button" onClick={() => void downloadAppointmentPdf(a)} disabled={downloadingId === a.id}>
                  {downloadingId === a.id ? 'Preparing…' : 'Download'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </DashboardCard>
  );
}
