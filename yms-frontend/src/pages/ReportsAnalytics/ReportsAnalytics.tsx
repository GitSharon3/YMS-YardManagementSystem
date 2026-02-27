import { useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../../auth/AuthContext';
import { getAppointments, type AppointmentDto, type AppointmentStatus } from '../../api/appointments';
import { getDockManagementOverview, type DockBoardDockDto } from '../../api/dockManagement';
import { getUsers, type UserDto } from '../../api/users';
import { getVehicles, type VehicleDto } from '../../api/vehicles';
import { getYardTasksOverview } from '../../api/yardTasks';
import { AppointmentsReport, buildPrintableAppointmentsHtml, filterAppointments } from './components/appointments';
import { ActivityReport } from './components/activity';
import { CurrentSnapshotReport } from './components/current_snapshot';
import { buildPrintableUsersHtml, UsersReport } from './components/users_reports';
import { buildPrintableVehiclesHtml, VehiclesReport } from './components/vehicles_reports';

import './ReportsAnalytics.css';

type TabKey = 'Snapshot' | 'Appointments' | 'Users' | 'Vehicles' | 'Activity';

type QuickRange = 'All' | 'Last 7 days' | 'Last 30 days' | 'Today' | 'Custom';

type SnapshotKpis = {
  totalInYard: number;
  checkedIn: number;
  checkedOut: number;
  inYardSlot: number;
  inDock: number;
  exitedFromDock: number;
};

function buildPrintableActivityIndexHtml(args: {
  generatedAtUtc: string;
  rangeLabel: string;
  search: string;
  appointments: Array<{
    code: string;
    truckId: string;
    driver: string;
    status: string;
    scheduledStartUtc: string;
    scheduledEndUtc: string;
  }>;
}) {
  const tableEscapeHtmlLocal = (v: string) =>
    (v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');

  const fmt = (utc: string) => {
    const d = new Date(utc);
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleString([], {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const rows = (args.appointments ?? [])
    .map((a) =>
      `
        <tr>
          <td>${tableEscapeHtmlLocal(a.code)}</td>
          <td>${tableEscapeHtmlLocal(a.truckId)}</td>
          <td>${tableEscapeHtmlLocal(a.driver)}</td>
          <td>${tableEscapeHtmlLocal(a.status)}</td>
          <td>${tableEscapeHtmlLocal(fmt(a.scheduledStartUtc))}</td>
          <td>${tableEscapeHtmlLocal(fmt(a.scheduledEndUtc))}</td>
        </tr>`,
    )
    .join('');

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>YMS Activity Report</title>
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
        <div class="title">Reports &amp; Analytics • Activity</div>
        <div class="sub">Appointment activity index for the selected range and search filter. Use the in-app Activity tab to download per-appointment journey PDFs.</div>
      </div>
      <div class="meta">
        <div><strong>Generated</strong>: ${tableEscapeHtmlLocal(fmt(args.generatedAtUtc))}</div>
        <div><strong>Range</strong>: ${tableEscapeHtmlLocal(args.rangeLabel)}</div>
        <div><strong>Search</strong>: ${tableEscapeHtmlLocal(args.search || '—')}</div>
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

function fmtLocalDateInputValue(d: Date) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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

function deriveSnapshotKpis(args: {
  yardSlotOccupiedCount: number;
  dockOccupiedCount: number;
  exitedFromDockToday: number;
  checkedInCount: number;
  checkedOutCount: number;
}): SnapshotKpis {
  const checkedInCount = args.checkedInCount;
  const checkedOutCount = args.checkedOutCount;

  const inYardSlot = args.yardSlotOccupiedCount;
  const inDock = args.dockOccupiedCount;
  const totalInYard = inYardSlot + inDock;

  return {
    totalInYard,
    checkedIn: checkedInCount,
    checkedOut: checkedOutCount,
    inYardSlot,
    inDock,
    exitedFromDock: args.exitedFromDockToday,
  };
}

function buildPrintableSnapshotHtml(args: {
  generatedAtUtc: string;
  rangeLabel: string;
  search: string;
  kpis: SnapshotKpis;
  checkedInTrucks: Array<{
    appointmentId: string;
    appointmentCode?: string | null;
    truckId: string;
    driverName: string;
    scheduledStartUtc: string;
    scheduledEndUtc: string;
    location: string;
  }>;
  checkedOutTrucks: Array<{
    appointmentId: string;
    appointmentCode?: string | null;
    truckId: string;
    driverName: string;
    scheduledStartUtc: string;
    scheduledEndUtc: string;
  }>;
  readyForDockExit: DockBoardDockDto[];
  yardSlots: Array<{ name: string; isOccupied: boolean; vehicle: string }>;
  docks: DockBoardDockDto[];
}) {
  const { kpis } = args;

  const rowsCheckedIn = args.checkedInTrucks
    .map((t) => {
      return `
        <tr>
          <td>${tableEscapeHtml(t.appointmentCode ?? t.appointmentId)}</td>
          <td>${tableEscapeHtml(t.truckId)}</td>
          <td>${tableEscapeHtml(t.driverName)}</td>
          <td>${tableEscapeHtml(fmtUtcDateTime(t.scheduledStartUtc))}</td>
          <td>${tableEscapeHtml(t.location)}</td>
        </tr>`;
    })
    .join('');

  const rowsSlots = args.yardSlots
    .map((s) => {
      return `
        <tr>
          <td>${tableEscapeHtml(s.name)}</td>
          <td><span class="pill ${s.isOccupied ? 'pill--occ' : 'pill--avail'}">${s.isOccupied ? 'OCCUPIED' : 'AVAILABLE'}</span></td>
          <td>${tableEscapeHtml(s.vehicle || '—')}</td>
        </tr>`;
    })
    .join('');

  const rowsDocks = args.docks
    .map((d) => {
      return `
        <tr>
          <td>${tableEscapeHtml(d.dockName)}</td>
          <td><span class="pill ${d.isOccupied ? 'pill--occ' : 'pill--avail'}">${d.isOccupied ? 'OCCUPIED' : 'AVAILABLE'}</span></td>
          <td>${tableEscapeHtml(d.vehicleNumber ?? '—')}</td>
          <td>${tableEscapeHtml(d.driverName ?? '—')}</td>
          <td>${tableEscapeHtml(d.session?.status ?? '—')}</td>
        </tr>`;
    })
    .join('');

  const rowsReadyForExit = (args.readyForDockExit ?? [])
    .map((d) => {
      return `
        <tr>
          <td>${tableEscapeHtml(d.dockName)}</td>
          <td>${tableEscapeHtml(d.vehicleNumber ?? '—')}</td>
          <td>${tableEscapeHtml(d.driverName ?? '—')}</td>
          <td>${tableEscapeHtml(fmtUtcDateTime(d.session?.startedAtUtc ?? null))}</td>
          <td>${tableEscapeHtml(fmtUtcDateTime(d.session?.completedAtUtc ?? null))}</td>
        </tr>`;
    })
    .join('');

  const rowsCheckedOut = args.checkedOutTrucks
    .map((t) => {
      return `
        <tr>
          <td>${tableEscapeHtml(t.appointmentCode ?? t.appointmentId)}</td>
          <td>${tableEscapeHtml(t.truckId)}</td>
          <td>${tableEscapeHtml(t.driverName)}</td>
          <td>${tableEscapeHtml(fmtUtcDateTime(t.scheduledStartUtc))}</td>
          <td>${tableEscapeHtml(fmtUtcDateTime(t.scheduledEndUtc))}</td>
        </tr>`;
    })
    .join('');

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>YMS Report</title>
    <style>
      :root {
        --text: #0f172a;
        --muted: rgba(15, 23, 42, 0.65);
        --border: rgba(15, 23, 42, 0.10);
        --bg: #ffffff;
        --soft: rgba(15, 23, 42, 0.03);
        --green: #15803d;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 32px;
        font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial;
        color: var(--text);
        background: var(--bg);
      }
      .header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 24px;
        padding-bottom: 16px;
        border-bottom: 2px solid var(--border);
        margin-bottom: 16px;
      }
      .title { font-size: 18px; font-weight: 900; }
      .sub { margin-top: 6px; color: var(--muted); font-size: 12px; line-height: 1.35; }
      .meta { text-align: right; font-size: 12px; color: var(--muted); line-height: 1.4; }
      .kpis {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        margin: 14px 0 20px;
      }
      .kpi {
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 12px 12px;
        background: linear-gradient(180deg, rgba(29, 78, 216, 0.07), rgba(29, 78, 216, 0.00));
      }
      .kpi .label { font-size: 12px; color: var(--muted); font-weight: 800; }
      .kpi .value { font-size: 24px; font-weight: 950; margin-top: 6px; }
      .section { margin-top: 18px; page-break-inside: avoid; }
      .section h2 { font-size: 14px; font-weight: 900; margin: 0 0 8px; }
      .section .desc { margin: 0 0 10px; color: var(--muted); font-size: 12px; }
      table {
        width: 100%;
        border-collapse: collapse;
        border: 1px solid var(--border);
        border-radius: 12px;
        overflow: hidden;
      }
      thead th {
        background: var(--soft);
        font-size: 12px;
        text-align: left;
        padding: 10px 10px;
        color: var(--muted);
        font-weight: 900;
        border-bottom: 1px solid var(--border);
      }
      tbody td {
        padding: 10px 10px;
        font-size: 12px;
        border-bottom: 1px solid rgba(15, 23, 42, 0.06);
        vertical-align: top;
      }
      tbody tr:last-child td { border-bottom: 0; }
      .pill {
        display: inline-block;
        padding: 3px 8px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 900;
        border: 1px solid var(--border);
      }
      .pill--avail { color: var(--green); background: rgba(34, 197, 94, 0.10); border-color: rgba(34, 197, 94, 0.25); }
      .pill--occ { color: #b45309; background: rgba(245, 158, 11, 0.10); border-color: rgba(245, 158, 11, 0.25); }
      .footer {
        margin-top: 24px;
        padding-top: 12px;
        border-top: 1px solid var(--border);
        font-size: 11px;
        color: var(--muted);
        display: flex;
        justify-content: space-between;
        gap: 12px;
      }
      @media print { body { padding: 18px; } }
    </style>
  </head>
  <body>
    <div class="header">
      <div>
        <div class="title">Reports &amp; Analytics • Current Yard Snapshot</div>
        <div class="sub">This report is generated from the live Yard Management System dataset.</div>
      </div>
      <div class="meta">
        <div><strong>Generated</strong>: ${tableEscapeHtml(fmtUtcDateTime(args.generatedAtUtc))}</div>
        <div><strong>Range</strong>: ${tableEscapeHtml(args.rangeLabel)}</div>
        <div><strong>Search</strong>: ${tableEscapeHtml(args.search || '—')}</div>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi"><div class="label">Total In Yard</div><div class="value">${kpis.totalInYard}</div></div>
      <div class="kpi"><div class="label">Checked In</div><div class="value">${kpis.checkedIn}</div></div>
      <div class="kpi"><div class="label">Checked Out</div><div class="value">${kpis.checkedOut}</div></div>
      <div class="kpi"><div class="label">In Yard Slot</div><div class="value">${kpis.inYardSlot}</div></div>
      <div class="kpi"><div class="label">In Dock</div><div class="value">${kpis.inDock}</div></div>
      <div class="kpi"><div class="label">Exited from Dock</div><div class="value">${kpis.exitedFromDock}</div></div>
    </div>

    <div class="section">
      <h2>Checked-in Trucks</h2>
      <p class="desc">Appointments currently checked in and visible in yard tasks.</p>
      <table>
        <thead>
          <tr>
            <th>Appointment</th>
            <th>Truck</th>
            <th>Driver</th>
            <th>Scheduled</th>
            <th>Location</th>
          </tr>
        </thead>
        <tbody>
          ${rowsCheckedIn || '<tr><td colspan="5">No checked-in trucks.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Checked-out Trucks</h2>
      <p class="desc">Appointments checked out within the selected range.</p>
      <table>
        <thead>
          <tr>
            <th>Appointment</th>
            <th>Truck</th>
            <th>Driver</th>
            <th>Scheduled Start</th>
            <th>Scheduled End</th>
          </tr>
        </thead>
        <tbody>
          ${rowsCheckedOut || '<tr><td colspan="5">No checked-out appointments.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Yard Slots</h2>
      <p class="desc">Slot occupancy overview.</p>
      <table>
        <thead>
          <tr>
            <th>Slot</th>
            <th>Occupied</th>
            <th>Vehicle</th>
          </tr>
        </thead>
        <tbody>
          ${rowsSlots || '<tr><td colspan="3">No yard slots.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Docks</h2>
      <p class="desc">Dock occupancy overview.</p>
      <table>
        <thead>
          <tr>
            <th>Dock</th>
            <th>Occupied</th>
            <th>Vehicle</th>
            <th>Driver</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsDocks || '<tr><td colspan="5">No docks.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Ready for Dock Exit</h2>
      <p class="desc">Completed dock sessions marked ready for exit.</p>
      <table>
        <thead>
          <tr>
            <th>Dock</th>
            <th>Vehicle</th>
            <th>Driver</th>
            <th>Started</th>
            <th>Completed</th>
          </tr>
        </thead>
        <tbody>
          ${rowsReadyForExit || '<tr><td colspan="5">No vehicles ready for dock exit.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="footer">
      <div>Yard Management System</div>
      <div>Generated: ${tableEscapeHtml(fmtUtcDateTime(args.generatedAtUtc))}</div>
    </div>
  </body>
</html>`;
}

export function ReportsAnalyticsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const isGateSecurity = user?.role === 'GateSecurity';
  const isYardJockey = user?.role === 'YardJockey';
  const isViewOnly = user?.role === 'ViewOnly';

  const [tab, setTab] = useState<TabKey>(isGateSecurity ? 'Vehicles' : 'Snapshot');

  const [quickRange, setQuickRange] = useState<QuickRange>('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pdfPreviewHtml, setPdfPreviewHtml] = useState<string | null>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement | null>(null);

  const [generatedAtUtc, setGeneratedAtUtc] = useState<string>(new Date().toISOString());
  const [appointmentsStatus, setAppointmentsStatus] = useState<AppointmentStatus | 'All'>('All');

  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [users, setUsers] = useState<UserDto[]>([]);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [checkedInTrucks, setCheckedInTrucks] = useState<Awaited<ReturnType<typeof getYardTasksOverview>>['checkedInTrucks']>([]);
  const [yardSlots, setYardSlots] = useState<Awaited<ReturnType<typeof getYardTasksOverview>>['yardSlots']>([]);
  const [dockBoard, setDockBoard] = useState<Awaited<ReturnType<typeof getDockManagementOverview>>['docks']>([]);
  const [exitedFromDockToday, setExitedFromDockToday] = useState<number>(0);

  const lastLoadKeyRef = useRef<string>('');

  const effectiveRange = useMemo(() => {
    const now = new Date();

    if (quickRange === 'All') {
      return { fromDate: '', toDate: '', label: 'All' };
    }

    if (quickRange === 'Custom') {
      return { fromDate, toDate, label: `${fromDate || '—'} → ${toDate || '—'}` };
    }

    if (quickRange === 'Today') {
      const d = fmtLocalDateInputValue(now);
      return { fromDate: d, toDate: d, label: 'Today' };
    }

    if (quickRange === 'Last 30 days') {
      const from = new Date(now);
      from.setDate(from.getDate() - 30);
      return { fromDate: fmtLocalDateInputValue(from), toDate: fmtLocalDateInputValue(now), label: 'Last 30 days' };
    }

    const from = new Date(now);
    from.setDate(from.getDate() - 7);
    return { fromDate: fmtLocalDateInputValue(from), toDate: fmtLocalDateInputValue(now), label: 'Last 7 days' };
  }, [fromDate, quickRange, toDate]);

  useEffect(() => {
    if (quickRange === 'Custom') return;
    if (quickRange === 'All') {
      setFromDate('');
      setToDate('');
      return;
    }
    setFromDate(effectiveRange.fromDate);
    setToDate(effectiveRange.toDate);
  }, [effectiveRange.fromDate, effectiveRange.toDate, quickRange]);

  async function refresh(showLoading = false) {
    const loadKey = `${tab}|${effectiveRange.fromDate}|${effectiveRange.toDate}`;
    if (lastLoadKeyRef.current === loadKey && !showLoading) return;
    lastLoadKeyRef.current = loadKey;
    if (showLoading) setLoading(true);
    setError(null);

    try {
      const fromUtc = effectiveRange.fromDate ? `${effectiveRange.fromDate}T00:00:00.000Z` : undefined;
      const toUtc = effectiveRange.toDate ? `${effectiveRange.toDate}T23:59:59.999Z` : undefined;
      const pageSize = 500;

      const [firstPage, yard, dock] = await Promise.all([
        getAppointments({ fromUtc, toUtc, page: 1, pageSize }),
        getYardTasksOverview(),
        getDockManagementOverview(),
      ]);

      const allAppointments: AppointmentDto[] = [...(firstPage ?? [])];

      // Note: total pages are provided via response headers. The `http()` helper currently
      // returns only JSON and doesn't expose headers, so we iterate until a page returns < pageSize.
      for (let page = 2; page <= 200; page += 1) {
        const next = await getAppointments({ fromUtc, toUtc, page, pageSize });
        if (!next || next.length === 0) break;
        allAppointments.push(...next);
        if (next.length < pageSize) break;
      }

      // Remove duplicates by id (defensive)
      const unique = Array.from(new Map(allAppointments.map((a) => [a.id, a])).values());
      setAppointments(unique);
      setCheckedInTrucks(yard?.checkedInTrucks ?? []);
      setYardSlots(yard?.yardSlots ?? []);
      setExitedFromDockToday(yard?.exitedFromDockTodayCount ?? 0);
      setDockBoard(dock?.docks ?? []);

      setGeneratedAtUtc(dock?.generatedAtUtc ?? yard?.generatedAtUtc ?? new Date().toISOString());

      if (tab === 'Users' && isAdmin) {
        const res = await getUsers({ page: 1, pageSize: 100 });
        setUsers(res.items ?? []);
      }
      if (tab === 'Vehicles') {
        const res = await getVehicles({ take: 500 });
        setVehicles(res ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load reports');
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(true);
  }, [tab, effectiveRange.fromDate, effectiveRange.toDate]);

  const filteredCheckedInTrucks = useMemo(() => {
    return (checkedInTrucks ?? [])
      .map((t) => {
        const location = t.dockName ? `Dock ${t.dockName}` : t.yardSectionName ? `Slot ${t.yardSectionName}` : '—';
        return { ...t, location };
      })
      .filter((t) => matchesSearch(`${t.truckId} ${t.driverName} ${t.appointmentCode ?? ''} ${t.location}`, search));
  }, [checkedInTrucks, search]);

  const filteredYardSlots = useMemo(() => {
    return (yardSlots ?? [])
      .filter((s) => s.isOccupied)
      .filter((s) => matchesSearch(`${s.name} ${s.occupiedVehicleNumber ?? ''}`, search));
  }, [search, yardSlots]);

  const filteredDockBoard = useMemo(() => {
    return (dockBoard ?? [])
      .filter((d) => d.isOccupied)
      .filter((d) => matchesSearch(`${d.dockName} ${d.vehicleNumber ?? ''} ${d.driverName ?? ''}`, search));
  }, [dockBoard, search]);

  const checkedOutAppointments = useMemo(() => {
    const fromMs = effectiveRange.fromDate ? new Date(`${effectiveRange.fromDate}T00:00:00.000Z`).getTime() : null;
    const toMs = effectiveRange.toDate ? new Date(`${effectiveRange.toDate}T23:59:59.999Z`).getTime() : null;

    return (appointments ?? [])
      .filter((a) => {
        const atUtc = getAppointmentCheckedOutAtUtc(a);
        if (!atUtc) return false;
        const atMs = new Date(atUtc).getTime();
        if (!Number.isFinite(atMs)) return false;
        if (fromMs !== null && atMs < fromMs) return false;
        if (toMs !== null && atMs > toMs) return false;
        return true;
      })
      .filter((a) => matchesSearch(`${a.truckId} ${a.driver} ${a.code}`, search));
  }, [appointments, effectiveRange.fromDate, effectiveRange.toDate, search]);

  const readyForDockExit = useMemo(() => {
    const fromMs = effectiveRange.fromDate ? new Date(`${effectiveRange.fromDate}T00:00:00.000Z`).getTime() : null;
    const toMs = effectiveRange.toDate ? new Date(`${effectiveRange.toDate}T23:59:59.999Z`).getTime() : null;

    return (dockBoard ?? [])
      .filter((d) => d.isOccupied)
      .filter((d) => d.session?.status === 'Completed' && d.session?.isReadyForExit)
      .filter((d) => {
        const atUtc = d.session?.completedAtUtc ?? null;
        if (!atUtc) return false;
        const atMs = new Date(atUtc).getTime();
        if (!Number.isFinite(atMs)) return false;
        if (fromMs !== null && atMs < fromMs) return false;
        if (toMs !== null && atMs > toMs) return false;
        return true;
      })
      .filter((d) => matchesSearch(`${d.dockName} ${d.vehicleNumber ?? ''} ${d.driverName ?? ''}`, search));
  }, [dockBoard, effectiveRange.fromDate, effectiveRange.toDate, search]);

  const snapshotKpis = useMemo(() => {
    const yardOccupiedCount = (yardSlots ?? []).filter((s) => s.isOccupied).length;
    const dockOccupiedCount = (dockBoard ?? []).filter((d) => d.isOccupied).length;

    return deriveSnapshotKpis({
      yardSlotOccupiedCount: yardOccupiedCount,
      dockOccupiedCount,
      exitedFromDockToday,
      checkedInCount: filteredCheckedInTrucks.length,
      checkedOutCount: checkedOutAppointments.length,
    });
  }, [checkedOutAppointments.length, dockBoard, exitedFromDockToday, filteredCheckedInTrucks.length, yardSlots]);

  async function downloadSnapshotPdf(generatedAtUtcOverride?: string) {
    const html = buildPrintableSnapshotHtml({
      generatedAtUtc: generatedAtUtcOverride ?? generatedAtUtc,
      rangeLabel: effectiveRange.label,
      search,
      kpis: snapshotKpis,
      checkedInTrucks: filteredCheckedInTrucks.map((t) => ({
        appointmentId: t.appointmentId,
        appointmentCode: t.appointmentCode,
        truckId: t.truckId,
        driverName: t.driverName,
        scheduledStartUtc: t.scheduledStartUtc,
        scheduledEndUtc: t.scheduledEndUtc,
        location: t.location,
      })),
      checkedOutTrucks: checkedOutAppointments.map((a) => ({
        appointmentId: a.id,
        appointmentCode: a.code,
        truckId: a.truckId,
        driverName: a.driver,
        scheduledStartUtc: a.scheduledStartUtc,
        scheduledEndUtc: a.scheduledEndUtc,
      })),
      readyForDockExit,
      yardSlots: filteredYardSlots.map((s) => ({
        name: s.name,
        isOccupied: s.isOccupied,
        vehicle: s.occupiedVehicleNumber ?? '',
      })),
      docks: filteredDockBoard,
    });

    setPdfPreviewHtml(html);
  }

  function downloadCurrentTabPdf() {
    const nextGeneratedAtUtc = new Date().toISOString();
    setGeneratedAtUtc(nextGeneratedAtUtc);

    if (tab === 'Snapshot') {
      void downloadSnapshotPdf(nextGeneratedAtUtc);
      return;
    }

    if (tab === 'Appointments') {
      const filtered = filterAppointments({
        appointments,
        search,
        fromTime: '',
        toTime: '',
        status: appointmentsStatus,
      });

      const html = buildPrintableAppointmentsHtml({
        generatedAtUtc: nextGeneratedAtUtc,
        rangeLabel: effectiveRange.label,
        search,
        fromTime: '',
        toTime: '',
        status: appointmentsStatus,
        appointments: filtered,
      });

      setPdfPreviewHtml(html);
      return;
    }

    if (tab === 'Users') {
      const filtered = (users ?? []).filter((u) => matchesSearch(`${u.fullName} ${u.username} ${u.role} ${u.email ?? ''}`, search));

      const html = buildPrintableUsersHtml({
        generatedAtUtc: nextGeneratedAtUtc,
        search,
        users: filtered,
      });

      setPdfPreviewHtml(html);
      return;
    }

    if (tab === 'Vehicles') {
      const filtered = (vehicles ?? []).filter((v) =>
        matchesSearch(
          `${v.vehicleNumber ?? ''} ${v.type ?? ''} ${v.status ?? ''} ${v.driverName ?? ''} ${v.dockName ?? ''} ${v.yardSectionName ?? ''}`,
          search,
        ),
      );

      const html = buildPrintableVehiclesHtml({
        generatedAtUtc: nextGeneratedAtUtc,
        search,
        vehicles: filtered,
      });

      setPdfPreviewHtml(html);
      return;
    }

    if (tab === 'Activity') {
      const allAppointments = [...(appointments ?? []), ...(checkedOutAppointments ?? [])];
      const uniqueAppointments = Array.from(new Map(allAppointments.map((a) => [a.id, a])).values());
      const filtered = uniqueAppointments.filter((a) =>
        matchesSearch(
          `${a.code} ${a.truckId} ${a.driver} ${a.status} ${a.type ?? ''} ${a.gateName ?? ''}`,
          search,
        ),
      );

      const html = buildPrintableActivityIndexHtml({
        generatedAtUtc: nextGeneratedAtUtc,
        rangeLabel: effectiveRange.label,
        search,
        appointments: filtered.map((a) => ({
          code: a.code ?? a.id,
          truckId: a.truckId ?? '—',
          driver: a.driver ?? '—',
          status: a.status ?? '—',
          scheduledStartUtc: a.scheduledStartUtc,
          scheduledEndUtc: a.scheduledEndUtc,
        })),
      });

      setPdfPreviewHtml(html);
      return;
    }
  }

  function printPdfPreview() {
    try {
      const w = pdfIframeRef.current?.contentWindow;
      w?.focus();
      w?.print();
    } catch {
      setError('Unable to open print dialog. Please try again.');
    }
  }

  const tabButtons: Array<{ key: TabKey; label: string }> = isGateSecurity
    ? [{ key: 'Vehicles', label: 'Vehicles' }]
    : isYardJockey
      ? [
          { key: 'Snapshot', label: 'Snapshot' },
          { key: 'Activity', label: 'Activity' },
        ]
      : isViewOnly
        ? [{ key: 'Snapshot', label: 'Snapshot' }]
        : [
            { key: 'Snapshot', label: 'Snapshot' },
            { key: 'Appointments', label: 'Appointments' },
            ...(isAdmin ? [{ key: 'Users' as TabKey, label: 'Users' }] : []),
            { key: 'Vehicles', label: 'Vehicles' },
            { key: 'Activity', label: 'Activity' },
          ];

  return (
    <div className="ymsPage reportsPage">
      <div className="ymsPageHeader">
        <div>
          <div className="ymsPageTitle">Reports &amp; Analytics</div>
          <div className="reportsGenerated">Generated: {fmtUtcDateTime(generatedAtUtc)}</div>
        </div>
      </div>

      <div className="reportsTabs" role="tablist" aria-label="Reports tabs">
        {tabButtons.map((t) => (
          <button
            key={t.key}
            type="button"
            className={tab === t.key ? 'reportsTab active' : 'reportsTab'}
            onClick={() => setTab(t.key)}
            role="tab"
            aria-selected={tab === t.key}
          >
            {t.label}
          </button>
        ))}
      </div>

      {pdfPreviewHtml ? (
        <div className="reportsModalOverlay" role="presentation" onClick={() => setPdfPreviewHtml(null)}>
          <div className="reportsModal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="reportsModalHeader">
              <div className="reportsModalTitle">Report Preview</div>
              <div className="reportsModalActions">
                <button className="reportsBtn" type="button" onClick={() => setPdfPreviewHtml(null)}>
                  Close
                </button>
                <button className="reportsBtn primary" type="button" onClick={printPdfPreview}>
                  Print / Save as PDF
                </button>
              </div>
            </div>
            <div className="reportsModalBody">
              <iframe ref={pdfIframeRef} className="reportsModalFrame" title="PDF Preview" srcDoc={pdfPreviewHtml} />
            </div>
          </div>
        </div>
      ) : null}

      <div className="reportsToolbar">
        <div className="reportsToolbarLeft">
          <select
            className="reportsSelect"
            value={quickRange}
            onChange={(e) => setQuickRange(e.target.value as QuickRange)}
            aria-label="Quick range"
          >
            <option>All</option>
            <option>Last 7 days</option>
            <option>Last 30 days</option>
            <option>Today</option>
            <option>Custom</option>
          </select>

          <input
            className="reportsInput"
            type="search"
            placeholder="Search for vehicle or user..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="reportsToolbarRight">
          <input
            className="reportsInput"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setQuickRange('Custom');
              setFromDate(e.target.value);
            }}
            aria-label="From date"
          />
          <input
            className="reportsInput"
            type="date"
            value={toDate}
            onChange={(e) => {
              setQuickRange('Custom');
              setToDate(e.target.value);
            }}
            aria-label="To date"
          />

          <button
            className="reportsBtn"
            type="button"
            onClick={() => {
              setQuickRange('All');
              setFromDate('');
              setToDate('');
              setSearch('');
              setAppointmentsStatus('All');
              setPdfPreviewHtml(null);
              lastLoadKeyRef.current = '';
              window.setTimeout(() => {
                void refresh(true);
              }, 0);
            }}
          >
            Clear
          </button>

          <button className="reportsBtn" type="button" onClick={() => void refresh(true)} disabled={loading}>
            Refresh
          </button>

          <button
            className="reportsBtn primary"
            type="button"
            onClick={() => {
              downloadCurrentTabPdf();
            }}
            disabled={loading}
            aria-disabled={loading}
            title={'Download PDF for current tab'}
          >
            Download PDF
          </button>
        </div>
      </div>

      {error ? <div className="ymsError">{error}</div> : null}
      {loading ? <div className="ymsLoading">Loading…</div> : null}

      {tab === 'Snapshot' && !isGateSecurity ? (
        <CurrentSnapshotReport
          snapshotKpis={snapshotKpis}
          filteredCheckedInTrucks={filteredCheckedInTrucks}
          readyForDockExit={readyForDockExit}
          filteredYardSlots={filteredYardSlots}
          filteredDockBoard={filteredDockBoard}
          resetKey={`${effectiveRange.fromDate}|${effectiveRange.toDate}|${search}`}
        />
      ) : null}

      {tab === 'Appointments' && !isGateSecurity && !isYardJockey && !isViewOnly ? (
        <AppointmentsReport
          appointments={appointments}
          checkedOutAppointments={checkedOutAppointments}
          search={search}
          fromTime={''}
          toTime={''}
          effectiveRange={effectiveRange}
          status={appointmentsStatus}
          onStatusChange={setAppointmentsStatus}
        />
      ) : null}

      {tab === 'Users' && isAdmin ? (
        <UsersReport users={users} search={search} />
      ) : null}

      {tab === 'Vehicles' && !isYardJockey && !isViewOnly ? (
        <VehiclesReport vehicles={vehicles} search={search} />
      ) : null}

      {tab === 'Activity' && !isGateSecurity && !isViewOnly ? (
        <ActivityReport
          appointments={appointments}
          checkedOutAppointments={checkedOutAppointments}
          search={search}
          fromTime={''}
          toTime={''}
          effectiveRange={effectiveRange}
          onRequestPdfPreview={({ html }) => setPdfPreviewHtml(html)}
        />
      ) : null}
    </div>
  );
}

