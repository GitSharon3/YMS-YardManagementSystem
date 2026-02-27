import { useCallback, useEffect, useMemo, useState } from 'react';

import { Badge } from '../Dashboard/components/Badge';
import { DashboardCard } from '../Dashboard/components/DashboardCard';
import { deleteAppointment, getAppointments, type AppointmentDto, type AppointmentStatus } from '../../api/appointments';
import { getGateOperationEvents, getReadyForGateCheckOut, submitGateCheckIn, submitGateCheckOut } from '../../api/gateOperations';
import { createExceptionEntry } from '../../api/exceptionEntries';
import { getVehicles, type VehicleDto } from '../../api/vehicles';
import { getUsers, type UserDto } from '../../api/users';

import './GateOperationsPage.css';

type GateActivityType = 'Created' | 'GateCheckIn' | 'GateCheckOut';

type GateDecision = 'approved' | 'denied';

type GateActionKind = 'checkIn' | 'checkOut';

type GateAppointmentStatus = AppointmentStatus;

type GateActivity = {
  id: string;
  appointmentId: string;
  atUtc: string;
  type: GateActivityType;
  label: string;
};

type GateActionAuditPayload = {
  appointmentId: string;
  action: GateActionKind;
  decision: GateDecision;
  reason?: string;
  notes?: string;
  atUtc: string;
};

function formatStatusLabel(status: GateAppointmentStatus) {
  if (status === 'CheckedInDenied') return 'Checked-In Denied';
  if (status === 'CheckedOutDenied') return 'Checked-Out Denied';
  return status;
}

type GateAppointment = {
  id: string;
  code: string;
  vehicleLabel: string;
  driver: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  gateName: string;
  status: GateAppointmentStatus;
  history: Array<{ status: GateAppointmentStatus; atUtc: string; note?: string }>;
};

function formatTimeRange(startUtc: string, endUtc: string) {
  const start = new Date(startUtc);
  const end = new Date(endUtc);
  const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${time(start)} – ${time(end)}`;
}

function formatDay(dUtc: string) {
  const d = new Date(dUtc);
  return d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
}

function displayAppointmentId(a: { code?: string; id: string }) {
  return a.code?.trim() ? a.code : a.id;
}

function isExceptionAppointment(a: { code?: string }) {
  return (a.code ?? '').toUpperCase().startsWith('EXC-');
}

function toGateAppointment(a: AppointmentDto): GateAppointment {
  const fallbackGate = 'Main Gate';
  const rawGate = (a.gateName ?? '').trim();
  
  // Debug logging for gateName
  if (rawGate && rawGate !== 'Main Gate' && rawGate !== 'North Gate') {
    console.log('[DEBUG] toGateAppointment - API gateName:', a.gateName, '| rawGate:', rawGate);
  }

  return {
    id: a.id,
    code: a.code,
    vehicleLabel: (a.truckId ?? a.vehicleId ?? '—').trim(),
    driver: (a.driver ?? '—').trim(),
    scheduledStartUtc: a.scheduledStartUtc,
    scheduledEndUtc: a.scheduledEndUtc,
    gateName: rawGate || fallbackGate,
    status: a.status,
    history: a.history ?? [],
  };
}

function seedActivities(appt: GateAppointment): GateActivity[] {
  const ordered = (appt.history ?? [])
    .slice()
    .sort((a, b) => new Date(a.atUtc).getTime() - new Date(b.atUtc).getTime());

  if (!ordered.length) {
    return [
      {
        id: `${appt.id}-created`,
        appointmentId: appt.id,
        atUtc: new Date().toISOString(),
        type: 'Created',
        label: 'Created',
      },
    ];
  }

  return ordered.map((h, idx) => ({
    id: `${appt.id}-hist-${idx}`,
    appointmentId: appt.id,
    atUtc: h.atUtc,
    type: 'Created',
    label: (h.note ?? '').trim() ? (h.note ?? '').trim() : formatStatusLabel(h.status),
  }));
}

function mockAppointments(nowUtc: string): GateAppointment[] {
  const now = new Date(nowUtc);
  const mk = (offsetHours: number, id: string, code: string, vehicle: string, driver: string, gate: string): GateAppointment => {
    const start = new Date(now.getTime() + offsetHours * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    return {
      id,
      code,
      vehicleLabel: vehicle,
      driver,
      gateName: gate,
      status: 'Scheduled',
      scheduledStartUtc: start.toISOString(),
      scheduledEndUtc: end.toISOString(),
      history: [{ status: 'Scheduled', atUtc: new Date(now.getTime() - 30 * 60 * 1000).toISOString() }],
    };
  };

  return [
    mk(1, 'appt-1003', 'APT-1003', 'VEH-00003', 'Saanvi Kadariya', 'West Gate'),
    mk(2, 'appt-1004', 'APT-1004', 'VEH-00001', 'Ram Pandit', 'South Gate'),
    mk(4, 'appt-1005', 'APT-1005', 'VEH-00009', 'Srijan Sharma', 'East Gate'),
  ];
}

export function GateOperationsPage() {
  const [appointments, setAppointments] = useState<GateAppointment[]>([]);
  const [readyForCheckout, setReadyForCheckout] = useState<GateAppointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [exceptionModalOpen, setExceptionModalOpen] = useState(false);
  const [exceptionSubmitting, setExceptionSubmitting] = useState(false);
  const [exceptionError, setExceptionError] = useState<string | null>(null);

  const [exceptionReferenceLoading, setExceptionReferenceLoading] = useState(false);
  const [registeredVehicles, setRegisteredVehicles] = useState<VehicleDto[]>([]);
  const [driverUsers, setDriverUsers] = useState<UserDto[]>([]);

  const GATE_OPTIONS = useMemo(() => ['East Gate', 'West Gate', 'North Gate', 'South Gate'] as const, []);

  const [exGateName, setExGateName] = useState<string>('');
  const [exVehicleRegistered, setExVehicleRegistered] = useState<'Registered' | 'Unregistered' | ''>('');
  const [exVehicleNumber, setExVehicleNumber] = useState<string>('');
  const [exVehicleType, setExVehicleType] = useState<string>('ContainerTruck');

  const [exDriverVerified, setExDriverVerified] = useState<'Verified' | 'Not Verified' | ''>('');
  const [exDriverUserId, setExDriverUserId] = useState<string>('');
  const [exDriverName, setExDriverName] = useState<string>('');
  const [exDriverMobile, setExDriverMobile] = useState<string>('');

  const [exReason, setExReason] = useState<string>('Emergency Loading');
  const [exNotes, setExNotes] = useState<string>('');

  const [query, setQuery] = useState('');
  const [activeGate, setActiveGate] = useState<string>('All Gates');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(true);

  const [activitiesByAppointmentId, setActivitiesByAppointmentId] = useState<Record<string, GateActivity[]>>({});

  const [gateEventsLoadedForAppointmentId, setGateEventsLoadedForAppointmentId] = useState<Record<string, boolean>>({});

  // Modal state for approve/deny.
  const [actionModal, setActionModal] = useState<{
    open: boolean;
    kind: GateActionKind;
    appointmentId: string | null;
  }>({ open: false, kind: 'checkIn', appointmentId: null });

  // Deny form state (reused for both check-in and check-out).
  const [denyReason, setDenyReason] = useState<string>('Invalid Document');
  const [denyNotes, setDenyNotes] = useState<string>('');
  const [denyOpen, setDenyOpen] = useState(false);

  const DENY_REASONS = useMemo(() => ['Invalid Document', 'Vehicle Not Allowed', 'Driver Not Verified', 'Slot Expired', 'Others'], []);

  const loadGateOperations = useCallback(async () => {
    const now = new Date().toISOString();
    setLoading(true);
    setError(null);

    try {
      const [items, ready] = await Promise.all([getAppointments({ take: 200 }), getReadyForGateCheckOut(150)]);
      setAppointments((items ?? []).map(toGateAppointment));
      setReadyForCheckout((ready ?? []).map(toGateAppointment));
    } catch (e) {
      setAppointments(mockAppointments(now));
      setReadyForCheckout([]);
      setError(e instanceof Error ? e.message : 'Failed to load appointments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadGateOperations();
    })();

    return () => {
    };
  }, [loadGateOperations]);

  useEffect(() => {
    if (!appointments.length) return;

    setActivitiesByAppointmentId((prev) => {
      const next: Record<string, GateActivity[]> = { ...prev };
      appointments.forEach((a) => {
        if (!next[a.id]) next[a.id] = seedActivities(a);
      });
      return next;
    });

    setSelectedId((prev) => {
      if (prev) return prev;
      return appointments[0]?.id ?? null;
    });
  }, [appointments]);

  const readyForCheckoutFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return readyForCheckout
      .filter((a) => {
        if (activeGate !== 'All Gates' && a.gateName !== activeGate) return false;
        if (!q) return true;
        const hay = `${a.code} ${a.vehicleLabel} ${a.driver} ${a.gateName}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => new Date(b.scheduledStartUtc).getTime() - new Date(a.scheduledStartUtc).getTime());
  }, [activeGate, query, readyForCheckout]);

  const gates = useMemo(() => {
    const set = new Set<string>();
    appointments.forEach((a) => set.add(a.gateName));
    const list = Array.from(set).sort((a, b) => a.localeCompare(b));
    return ['All Gates', ...list];
  }, [appointments]);

  const upcomingAppointments = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();

    const eligible = appointments
      .filter((a) => {
        const start = new Date(a.scheduledStartUtc).getTime();
        if (!Number.isFinite(start)) return false;
        if (start < now - 60 * 60 * 1000) return false;
        if (a.status === 'Cancelled' || a.status === 'Missed') return false;
        return true;
      })
      .sort((a, b) => new Date(a.scheduledStartUtc).getTime() - new Date(b.scheduledStartUtc).getTime());

    return eligible.filter((a) => {
      if (activeGate !== 'All Gates' && a.gateName !== activeGate) return false;
      if (!q) return true;
      const hay = `${a.code} ${a.vehicleLabel} ${a.driver} ${a.gateName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [appointments, activeGate, query]);

  const showNoResultsTrigger = useMemo(() => {
    const q = query.trim();
    if (!q) return false;
    return upcomingAppointments.length === 0;
  }, [query, upcomingAppointments.length]);

  const EXCEPTION_REASONS = useMemo(
    () => [
      'Emergency Loading',
      'Emergency Unloading',
      'Production Critical',
      'Substitute Driver',
      'Vehicle Number Mismatch',
      'Missed Appointment',
      'System Issue',
      'Data Mismatch',
      'Maintenance / Service',
      'Others',
    ],
    [],
  );

  const sortedRegisteredVehicles = useMemo(() => {
    return registeredVehicles
      .slice()
      .sort((a, b) => ((a.licensePlate ?? a.vehicleNumber) ?? '').localeCompare(((b.licensePlate ?? b.vehicleNumber) ?? '')));
  }, [registeredVehicles]);

  const sortedDriverUsers = useMemo(() => {
    return driverUsers
      .slice()
      .sort((a, b) => (a.fullName ?? '').localeCompare(b.fullName ?? ''));
  }, [driverUsers]);

  function openExceptionModal() {
    setExceptionModalOpen(true);
    setExceptionError(null);
    setExGateName(activeGate === 'All Gates' ? 'Main Gate' : activeGate);
    setExVehicleRegistered('');
    setExVehicleNumber(query.trim());
    setExVehicleType('ContainerTruck');
    setExDriverVerified('');
    setExDriverUserId('');
    setExDriverName('');
    setExDriverMobile('');
    setExReason('Emergency Loading');
    setExNotes('');
  }

  function closeExceptionModal() {
    if (exceptionSubmitting) return;
    setExceptionModalOpen(false);
  }

  useEffect(() => {
    if (!exceptionModalOpen) return;

    let mounted = true;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') closeExceptionModal();
    }

    window.addEventListener('keydown', onKeyDown);

    void (async () => {
      try {
        setExceptionReferenceLoading(true);
        const [vehiclesRes, usersRes] = await Promise.all([
          getVehicles({ take: 200 }),
          getUsers({ page: 1, pageSize: 100, role: 'Driver', isActive: true }),
        ]);

        if (!mounted) return;
        setRegisteredVehicles(vehiclesRes ?? []);
        setDriverUsers(usersRes?.items ?? []);
      } catch (e) {
        if (!mounted) return;
        const message = e instanceof Error ? e.message : 'Failed to load reference data.';
        setExceptionError(message);
      } finally {
        if (!mounted) return;
        setExceptionReferenceLoading(false);
      }
    })();

    return () => {
      mounted = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exceptionModalOpen]);

  useEffect(() => {
    if (exVehicleRegistered === 'Registered') {
      setExVehicleNumber('');
      return;
    }
    if (exVehicleRegistered === 'Unregistered') {
      setExVehicleNumber((prev) => prev);
      return;
    }
    setExVehicleNumber('');
  }, [exVehicleRegistered]);

  useEffect(() => {
    if (exDriverVerified !== 'Verified') {
      setExDriverUserId('');
      return;
    }
    if (!exDriverUserId) {
      setExDriverName('');
      setExDriverMobile('');
      return;
    }

    const selected = driverUsers.find((u) => u.id === exDriverUserId);
    if (!selected) return;
    setExDriverName(selected.fullName ?? '');
    setExDriverMobile(selected.phone ?? '');
  }, [exDriverUserId, exDriverVerified, driverUsers]);

  async function submitExceptionEntry() {
    if (exceptionSubmitting) return;
    setExceptionError(null);

    if (!exGateName.trim()) {
      setExceptionError('Gate is required.');
      return;
    }
    if (!exVehicleRegistered) {
      setExceptionError('Vehicle status is required.');
      return;
    }
    if (!exVehicleNumber.trim()) {
      setExceptionError('Vehicle number is required.');
      return;
    }
    if (!exDriverVerified) {
      setExceptionError('Driver status is required.');
      return;
    }
    if (exDriverVerified === 'Verified' && !exDriverUserId) {
      setExceptionError('Please select a driver.');
      return;
    }
    if (!exDriverName.trim()) {
      setExceptionError('Driver name is required.');
      return;
    }
    if (!exDriverMobile.trim()) {
      setExceptionError('Contact number is required.');
      return;
    }
    if (!exReason.trim()) {
      setExceptionError('Reason is required.');
      return;
    }
    if (exReason === 'Others' && !exNotes.trim()) {
      setExceptionError('Notes is required for Others.');
      return;
    }

    try {
      setExceptionSubmitting(true);
      setExceptionError(null);

      const now = new Date();
      const startUtc = now.toISOString();
      const endUtc = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();

      const res = await createExceptionEntry({
        gateName: exGateName.trim(),
        vehicleRegistered: exVehicleRegistered === 'Registered',
        vehicleNumber: exVehicleNumber.trim(),
        vehicleType: exVehicleType ? (exVehicleType as any) : null,
        driverVerified: exDriverVerified === 'Verified',
        driverName: exDriverName.trim(),
        driverMobile: exDriverMobile.trim(),
        reason: exReason.trim(),
        notes: exReason === 'Others' ? exNotes.trim() : exNotes.trim() ? exNotes.trim() : '',
        scheduledStartUtc: startUtc,
        scheduledEndUtc: endUtc,
        cargoType: 'Exception',
      });

      const created = toGateAppointment(res.appointment);
      setAppointments((prev) => {
        const byId = new Map(prev.map((x) => [x.id, x] as const));
        byId.set(created.id, created);
        return Array.from(byId.values());
      });
      setSelectedId(created.id);
      setDetailsOpen(true);
      setGateEventsLoadedForAppointmentId((prev) => ({ ...prev, [created.id]: false }));
      setActivitiesByAppointmentId((prev) => ({ ...prev, [created.id]: seedActivities(created) }));

      setExceptionModalOpen(false);
    } catch (e) {
      setExceptionError(e instanceof Error ? e.message : 'Failed to create unscheduled entry.');
    } finally {
      setExceptionSubmitting(false);
    }
  }

  const selected = useMemo(() => {
    if (!selectedId) return null;
    return appointments.find((a) => a.id === selectedId) ?? null;
  }, [appointments, selectedId]);

  const selectedActivities = useMemo(() => {
    if (!selected) return [];
    return (activitiesByAppointmentId[selected.id] ?? [])
      .slice()
      .sort((a, b) => new Date(a.atUtc).getTime() - new Date(b.atUtc).getTime());
  }, [activitiesByAppointmentId, selected]);

  useEffect(() => {
    if (!selected) return;
    if (gateEventsLoadedForAppointmentId[selected.id]) return;

    setGateEventsLoadedForAppointmentId((prev) => ({ ...prev, [selected.id]: true }));

    void (async () => {
      try {
        const events = await getGateOperationEvents(selected.id);
        setActivitiesByAppointmentId((prev) => {
          const existing = seedActivities(selected);
          const mapped: GateActivity[] = events
            .slice()
            .sort((a, b) => new Date(a.occurredAtUtc).getTime() - new Date(b.occurredAtUtc).getTime())
            .map((e) => {
              const labelBase = e.actionType === 'CheckIn' ? 'Gate Check-In' : 'Gate Check-Out';
              const decisionLabel = e.decision === 'Approved' ? 'Approved' : 'Denied';
              const reasonSuffix = e.decision === 'Denied' ? ` • ${e.reason ?? ''}${e.notes ? `: ${e.notes}` : ''}` : '';
              return {
                id: e.id,
                appointmentId: e.appointmentId,
                atUtc: e.occurredAtUtc,
                type: e.actionType === 'CheckIn' ? 'GateCheckIn' : 'GateCheckOut',
                label: `${labelBase} ${decisionLabel}${reasonSuffix}`.trim(),
              };
            });

          return { ...prev, [selected.id]: [...existing, ...mapped] };
        });
      } catch {
        // Ignore fetch failure; page can still render appointment history.
      }
    })();
  }, [gateEventsLoadedForAppointmentId, selected]);

  function onSelect(apptId: string) {
    setSelectedId((prev) => {
      if (prev === apptId) {
        setDetailsOpen((v) => !v);
        return prev;
      }
      setDetailsOpen(true);
      return apptId;
    });
  }

  function openDecisionModal(kind: GateActionKind) {
    if (!selected) return;
    setActionModal({ open: true, kind, appointmentId: selected.id });
    setDenyReason('Invalid Document');
    setDenyNotes('');
    setDenyOpen(false);
  }

  function closeDecisionModal() {
    setActionModal((prev) => ({ ...prev, open: false, appointmentId: null }));
    setDenyOpen(false);
  }

  async function onDeleteSelectedAppointment() {
    const appt = selected;
    if (!appt) return;
    if (deleting) return;

    try {
      setDeleting(true);
      setError(null);
      await deleteAppointment(appt.id);

      setAppointments((prev) => prev.filter((a) => a.id !== appt.id));
      setSelectedId(null);
      setDetailsOpen(false);
      setActivitiesByAppointmentId((prev) => {
        const next = { ...prev };
        delete next[appt.id];
        return next;
      });
      setGateEventsLoadedForAppointmentId((prev) => {
        const next = { ...prev };
        delete next[appt.id];
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete appointment.');
    } finally {
      setDeleting(false);
      setDeleteConfirmOpen(false);
    }
  }

  async function persistGateDecision(payload: GateActionAuditPayload) {
    if (payload.action === 'checkIn') {
      await submitGateCheckIn(payload.appointmentId, {
        decision: payload.decision === 'approved' ? 'Approved' : 'Denied',
        reason: payload.reason ?? null,
        notes: payload.notes ?? null,
      });
      return;
    }

    await submitGateCheckOut(payload.appointmentId, {
      decision: payload.decision === 'approved' ? 'Approved' : 'Denied',
      reason: payload.reason ?? null,
      notes: payload.notes ?? null,
    });
  }

  async function submitDecision(decision: GateDecision) {
    const appt = selected;
    if (!appt) return;

    if (submitting) return;

    const kind = actionModal.kind;

    const reason = decision === 'denied' ? denyReason : undefined;
    const notes = decision === 'denied' && denyReason === 'Others' ? denyNotes.trim() : undefined;

    const payload: GateActionAuditPayload = {
      appointmentId: appt.id,
      action: kind,
      decision,
      reason,
      notes,
      atUtc: new Date().toISOString(),
    };

    // Persist to backend first.
    try {
      setSubmitting(true);
      await persistGateDecision(payload);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to submit gate decision.';
      setError(message);

      // If a different tab/page updated the appointment concurrently, refresh to recover gracefully.
      if (message.toLowerCase().includes('updated by another operation')) {
        try {
          const refreshed = await getAppointments({ take: 200 });
          setAppointments((prev) => {
            const byId = new Map(prev.map((x) => [x.id, x] as const));
            refreshed.map(toGateAppointment).forEach((a) => byId.set(a.id, a));
            return Array.from(byId.values());
          });
        } catch {
          // ignore
        }
      }
      return;
    } finally {
      setSubmitting(false);
    }

    // Refresh appointment list item so status + history are synced.
    try {
      const refreshed = await getAppointments({ take: 200 });
      setAppointments((prev) => {
        const byId = new Map(prev.map((x) => [x.id, x] as const));
        refreshed.map(toGateAppointment).forEach((a) => byId.set(a.id, a));
        return Array.from(byId.values());
      });
    } catch {
      // ignore
    }

    try {
      const ready = await getReadyForGateCheckOut(150);
      setReadyForCheckout((ready ?? []).map(toGateAppointment));
    } catch {
      // ignore
    }

    // Refresh timeline from backend (source of truth) to avoid duplicates across refresh.
    try {
      const events = await getGateOperationEvents(appt.id);
      setActivitiesByAppointmentId((prev) => {
        const existing = seedActivities(appt);
        const mapped: GateActivity[] = events
          .slice()
          .sort((a, b) => new Date(a.occurredAtUtc).getTime() - new Date(b.occurredAtUtc).getTime())
          .map((e) => {
            const labelBase = e.actionType === 'CheckIn' ? 'Gate Check-In' : 'Gate Check-Out';
            const decisionLabel = e.decision === 'Approved' ? 'Approved' : 'Denied';
            const reasonSuffix = e.decision === 'Denied' ? ` • ${e.reason ?? ''}${e.notes ? `: ${e.notes}` : ''}` : '';
            return {
              id: e.id,
              appointmentId: e.appointmentId,
              atUtc: e.occurredAtUtc,
              type: e.actionType === 'CheckIn' ? 'GateCheckIn' : 'GateCheckOut',
              label: `${labelBase} ${decisionLabel}${reasonSuffix}`.trim(),
            };
          });

        return { ...prev, [appt.id]: [...existing, ...mapped] };
      });
    } catch {
      // ignore
    }

    closeDecisionModal();
  }

  return (
    <div className="ymsPage">
      <div className="ymsPageHeader">
        <div className="gateOpsHeaderRow">
          <div>
            <div className="ymsPageTitle">Gate Operations</div>
          </div>

          <div className="gateOpsHeaderActions">
            <button type="button" className="gateOpsBtn" onClick={() => void loadGateOperations()} disabled={loading || submitting || deleting}>
              Refresh
            </button>
          </div>
        </div>
      </div>

      {loading ? <div className="ymsLoading">Loading…</div> : null}
      {error ? <div className="ymsError">{error}</div> : null}

      <div className="gateOpsLayout">
        <div className="gateOpsLeft">
          <DashboardCard title="Create Unscheduled Entry" description="">
            <div className="gateOpsCreateCard">
              <div className="gateOpsCreateCopy">
                Create an unscheduled entry for arrivals or urgent cases.
              </div>
              <div className="gateOpsCreateActions">
                <button type="button" className="gateOpsActionBtn primary" onClick={openExceptionModal} disabled={submitting || deleting}>
                  Create Unscheduled Entry
                </button>
              </div>
            </div>
          </DashboardCard>

          <DashboardCard title="Ready for Gate Check-Out" description="Vehicles that have exited docks and are awaiting gate check-out.">
            <div className="gateOpsList" role="list">
              {readyForCheckoutFiltered.length ? (
                readyForCheckoutFiltered.map((a) => {
                  const active = selectedId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={active ? 'gateOpsRow active' : 'gateOpsRow'}
                      onClick={() => onSelect(a.id)}
                      role="listitem"
                    >
                      <div>
                        <div className="gateOpsRowTop">
                          <div className="gateOpsRowTitle">
                            <span className="gateOpsMono">{displayAppointmentId(a)}</span>
                            <span className="gateOpsDot" aria-hidden>
                              •
                            </span>
                            <span>{a.vehicleLabel}</span>
                            <span className="gateOpsDot" aria-hidden>
                              •
                            </span>
                            <span>{a.driver}</span>
                          </div>
                          <Badge value="Dock Exited" />
                        </div>

                        <div className="gateOpsRowMeta">
                          <div>
                            <div className="gateOpsMetaLabel">Schedule</div>
                            <div className="gateOpsMetaValue">
                              {formatDay(a.scheduledStartUtc)}
                              <span className="gateOpsDot" aria-hidden>
                                •
                              </span>
                              {formatTimeRange(a.scheduledStartUtc, a.scheduledEndUtc)}
                            </div>
                          </div>

                          <div>
                            <div className="gateOpsMetaLabel">Gate</div>
                            <div className="gateOpsMetaValue">{a.gateName}</div>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="emptyState">No dock-exited vehicles awaiting gate check-out.</div>
              )}
            </div>
          </DashboardCard>

          <DashboardCard title="Upcoming Appointments" description="Search and select an appointment to manage gate actions.">
            <div className="gateOpsToolbar">
              <input
                className="gateOpsSearch"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by Appointment Code or Vehicle Number"
              />

              <select className="gateOpsSelect" value={activeGate} onChange={(e) => setActiveGate(e.target.value)}>
                {gates.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div className="gateOpsList" role="list">
              {upcomingAppointments.length ? (
                upcomingAppointments.map((a) => {
                  const active = selectedId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={active ? 'gateOpsRow active' : 'gateOpsRow'}
                      onClick={() => onSelect(a.id)}
                      role="listitem"
                    >
                      <div>
                        <div className="gateOpsRowTop">
                          <div className="gateOpsRowTitle">
                            <span className="gateOpsMono">{displayAppointmentId(a)}</span>
                            {isExceptionAppointment(a) ? (
                              <>
                                <span className="gateOpsDot" aria-hidden>
                                  •
                                </span>
                                <span>Unscheduled</span>
                              </>
                            ) : null}
                            <span className="gateOpsDot" aria-hidden>
                              •
                            </span>
                            <span>{a.vehicleLabel}</span>
                            <span className="gateOpsDot" aria-hidden>
                              •
                            </span>
                            <span>{a.driver}</span>
                          </div>
                          <Badge value={formatStatusLabel(a.status)} />
                        </div>

                        <div className="gateOpsRowMeta">
                          <div>
                            <div className="gateOpsMetaLabel">Schedule</div>
                            <div className="gateOpsMetaValue">
                              {formatDay(a.scheduledStartUtc)}
                              <span className="gateOpsDot" aria-hidden>
                                •
                              </span>
                              {formatTimeRange(a.scheduledStartUtc, a.scheduledEndUtc)}
                            </div>
                          </div>

                          <div>
                            <div className="gateOpsMetaLabel">Gate</div>
                            <div className="gateOpsMetaValue">{a.gateName}</div>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="emptyState">
                  No upcoming appointments.
                  {showNoResultsTrigger ? (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ marginBottom: 8 }}>No matching appointment found</div>
                      <button type="button" className="gateOpsActionBtn primary" onClick={openExceptionModal}>
                        Create Unscheduled Entry
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </DashboardCard>
        </div>


        <div className="gateOpsRight">
          <div className={detailsOpen && selected ? 'gateOpsSidePanel open' : 'gateOpsSidePanel'}>
            <div className="gateOpsPanelScroll">
              <div className="gateOpsPanelSection">
                <div className="gateOpsDetailsHeader">
                  <div>
                    <div className="gateOpsDetailsTitle">Selected Appointment</div>
                    <div className="gateOpsDetailsSub">{selected ? `${selected.vehicleLabel} • ${displayAppointmentId(selected)} • ${selected.driver}` : '—'}</div>
                  </div>
                  <div>
                    <button
                      type="button"
                      className="gateOpsBtn danger"
                      onClick={() => setDeleteConfirmOpen(true)}
                      disabled={!selected || deleting || submitting}
                    >
                      Delete
                    </button>
                    <button type="button" className="gateOpsBtn" onClick={() => setDetailsOpen(false)} disabled={!selected}>
                      Hide
                    </button>
                  </div>
                </div>

                {selected ? (
                  <>
                    <div className="gateOpsDetailGrid">
                      <div className="gateOpsDetailField">
                        <div className="gateOpsDetailLabel">Appointment</div>
                        <div className="gateOpsDetailValue gateOpsMono">{displayAppointmentId(selected)}</div>
                      </div>
                      {isExceptionAppointment(selected) ? (
                        <div className="gateOpsDetailField">
                          <div className="gateOpsDetailLabel">Entry Type</div>
                          <div className="gateOpsDetailValue">
                            <Badge value="Exception" />
                          </div>
                        </div>
                      ) : null}
                      <div className="gateOpsDetailField">
                        <div className="gateOpsDetailLabel">Appointment Status</div>
                        <div className="gateOpsDetailValue">
                          <Badge value={formatStatusLabel(selected.status)} />
                        </div>
                      </div>
                      <div className="gateOpsDetailField">
                        <div className="gateOpsDetailLabel">Schedule</div>
                        <div className="gateOpsDetailValue">
                          {formatDay(selected.scheduledStartUtc)}
                          <div className="gateOpsDetailMuted">{formatTimeRange(selected.scheduledStartUtc, selected.scheduledEndUtc)}</div>
                        </div>
                      </div>
                      <div className="gateOpsDetailField">
                        <div className="gateOpsDetailLabel">Gate</div>
                        <div className="gateOpsDetailValue">{selected.gateName}</div>
                      </div>
                      <div className="gateOpsDetailField">
                        <div className="gateOpsDetailLabel">Vehicle</div>
                        <div className="gateOpsDetailValue gateOpsMono">{selected.vehicleLabel}</div>
                      </div>
                      <div className="gateOpsDetailField">
                        <div className="gateOpsDetailLabel">Driver</div>
                        <div className="gateOpsDetailValue">{selected.driver}</div>
                      </div>
                    </div>

                    <div className="gateOpsActions">
                      <div className="gateOpsActionsLabel">Actions</div>
                      <div className="gateOpsActionsRow">
                        <button
                          type="button"
                          className="gateOpsActionBtn primary"
                          onClick={() => openDecisionModal('checkIn')}
                          disabled={selected.status !== 'Scheduled' && selected.status !== 'Rescheduled'}
                        >
                          Gate Check-In
                        </button>
                        <button
                          type="button"
                          className="gateOpsActionBtn"
                          onClick={() => openDecisionModal('checkOut')}
                          disabled={selected.status !== 'CheckedIn' && selected.status !== 'Completed'}
                        >
                          Gate Check-Out
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="emptyState">Select an appointment to see details.</div>
                )}
              </div>

              <div className="gateOpsPanelSection">
                <div className="gateOpsTimelineHeader">
                  <div>
                    <div className="gateOpsTimelineTitle">Activity Timeline</div>
                    <div className="gateOpsTimelineSub">{selected ? `Vehicle ${selected.vehicleLabel}` : '—'}</div>
                  </div>
                </div>

                {selected ? (
                  <div className="activityList">
                    {selectedActivities.length ? (
                      selectedActivities.map((evt) => (
                        <div className="activityRow" key={evt.id}>
                          <div className="activityIcon" aria-hidden />
                          <div>
                            <div className="activityTitle">{evt.label}</div>
                            <div className="activityDesc">
                              <span className="gateOpsMono">{displayAppointmentId(selected)}</span>
                            </div>
                          </div>
                          <div className="activityMeta">{new Date(evt.atUtc).toLocaleString()}</div>
                        </div>
                      ))
                    ) : (
                      <div className="emptyState">No activity yet.</div>
                    )}
                  </div>
                ) : (
                  <div className="emptyState">Select an appointment to view activity.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {actionModal.open && selected ? (
        <div className="gateOpsModalOverlay" role="dialog" aria-modal="true">
          <div className="gateOpsModal">
            <div className="gateOpsModalHeader">
              <div>
                <div className="gateOpsModalTitle">
                  {actionModal.kind === 'checkIn' ? 'Gate Check-In Decision' : 'Gate Check-Out Decision'}
                </div>
                <div className="gateOpsModalSub">
                  <span className="gateOpsMono">{displayAppointmentId(selected)}</span>
                  <span className="gateOpsDot" aria-hidden>
                    •
                  </span>
                  {selected.vehicleLabel}
                  <span className="gateOpsDot" aria-hidden>
                    •
                  </span>
                  {selected.driver}
                </div>
              </div>
              <button type="button" className="gateOpsModalClose" onClick={closeDecisionModal} aria-label="Close">
                ✕
              </button>
            </div>

            <div className="gateOpsModalBody">
              <div className="gateOpsModalHint">
                Choose <span className="gateOpsStrong">Approve</span> to proceed, or <span className="gateOpsStrong">Deny</span> to reject.
              </div>

              <div className="gateOpsModalActions">
                <button
                  type="button"
                  className="gateOpsModalBtn primary"
                  disabled={submitting}
                  onClick={() => {
                    setDenyOpen(false);
                    void submitDecision('approved');
                  }}
                >
                  Approve
                </button>

                <button
                  type="button"
                  className={denyOpen ? 'gateOpsModalBtn danger active' : 'gateOpsModalBtn danger'}
                  disabled={submitting}
                  onClick={() => {
                    if (!denyOpen) {
                      setDenyOpen(true);
                      return;
                    }
                    void submitDecision('denied');
                  }}
                >
                  {denyOpen ? 'Confirm Deny' : 'Deny'}
                </button>
              </div>

              {denyOpen ? (
                <div className="gateOpsDenyBlock">
                  <div className="gateOpsDenyTitle">Deny Details</div>
                  <label className="gateOpsField">
                    <div className="gateOpsFieldLabel">Reason</div>
                    <select className="gateOpsFieldSelect" value={denyReason} onChange={(e) => setDenyReason(e.target.value)}>
                      {DENY_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>

                  {denyReason === 'Others' ? (
                    <label className="gateOpsField">
                      <div className="gateOpsFieldLabel">Notes</div>
                      <textarea
                        className="gateOpsFieldTextarea"
                        value={denyNotes}
                        onChange={(e) => setDenyNotes(e.target.value)}
                        placeholder="Add details for 'Others'…"
                        rows={4}
                      />
                    </label>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {exceptionModalOpen ? (
        <div
          className="gateOpsModalOverlay"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target !== e.currentTarget) return;
            closeExceptionModal();
          }}
        >
          <div className="gateOpsModal">
            <div className="gateOpsModalHeader">
              <div>
                <div className="gateOpsModalTitle">Unscheduled Entry</div>
                <div className="gateOpsModalSub">Create a unscheduled entry.</div>
              </div>
              <button type="button" className="gateOpsModalClose" onClick={closeExceptionModal} aria-label="Close" disabled={exceptionSubmitting}>
                ✕
              </button>
            </div>

            <div className="gateOpsModalBody">
              {exceptionError ? <div className="ymsError">{exceptionError}</div> : null}
              <div className="gateOpsExceptionGrid">
                <div className="gateOpsDenyBlock" style={{ marginTop: 0 }}>
                  <div className="gateOpsDenyTitle">Vehicle</div>
                  <label className="gateOpsField">
                    <div className="gateOpsFieldLabel">Gate</div>
                    <select className="gateOpsFieldSelect" value={exGateName} onChange={(e) => setExGateName(e.target.value)}>
                      {GATE_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="gateOpsField">
                    <div className="gateOpsFieldLabel">Vehicle status</div>
                    <select className="gateOpsFieldSelect" value={exVehicleRegistered} onChange={(e) => setExVehicleRegistered(e.target.value as any)}>
                      <option value="">Select</option>
                      <option value="Registered">Registered</option>
                      <option value="Unregistered">Unregistered</option>
                    </select>
                  </label>

                  <label className="gateOpsField">
                    <div className="gateOpsFieldLabel">Vehicle number</div>
                    {exVehicleRegistered === 'Registered' ? (
                      <select
                        className="gateOpsFieldSelect"
                        value={exVehicleNumber}
                        onChange={(e) => setExVehicleNumber(e.target.value)}
                        disabled={exceptionReferenceLoading}
                      >
                        <option value="">{exceptionReferenceLoading ? 'Loading vehicles…' : 'Select registered vehicle'}</option>
                        {!exceptionReferenceLoading && sortedRegisteredVehicles.length === 0 ? (
                          <option value="" disabled>
                            No registered vehicles available
                          </option>
                        ) : null}
                        {!exceptionReferenceLoading
                          ? sortedRegisteredVehicles.map((v) => (
                              <option key={v.id} value={v.licensePlate ?? v.vehicleNumber}>
                                {v.licensePlate ?? v.vehicleNumber}
                              </option>
                            ))
                          : null}
                      </select>
                    ) : (
                      <input
                        className="gateOpsFieldSelect"
                        value={exVehicleNumber}
                        onChange={(e) => setExVehicleNumber(e.target.value)}
                        placeholder="e.g. BA 2 PA 1234"
                      />
                    )}
                  </label>

                  <label className="gateOpsField">
                    <div className="gateOpsFieldLabel">Vehicle type (optional)</div>
                    <select className="gateOpsFieldSelect" value={exVehicleType} onChange={(e) => setExVehicleType(e.target.value)}>
                      <option value="ContainerTruck">Container Truck</option>
                      <option value="FlatbedTruck">Flatbed Truck</option>
                      <option value="ReeferTruck">Reefer Truck</option>
                      <option value="TankerTruck">Tanker Truck</option>
                      <option value="BoxTruck">Box Truck</option>
                    </select>
                  </label>
                </div>

                <div className="gateOpsDenyBlock" style={{ marginTop: 0 }}>
                  <div className="gateOpsDenyTitle">Driver</div>
                  <label className="gateOpsField">
                    <div className="gateOpsFieldLabel">Driver status</div>
                    <select className="gateOpsFieldSelect" value={exDriverVerified} onChange={(e) => setExDriverVerified(e.target.value as any)}>
                      <option value="">Select</option>
                      <option value="Verified">Verified</option>
                      <option value="Not Verified">Not Verified</option>
                    </select>
                  </label>

                  {exDriverVerified === 'Verified' ? (
                    <label className="gateOpsField">
                      <div className="gateOpsFieldLabel">Driver</div>
                      <select
                        className="gateOpsFieldSelect"
                        value={exDriverUserId}
                        onChange={(e) => setExDriverUserId(e.target.value)}
                        disabled={exceptionReferenceLoading}
                      >
                        <option value="">{exceptionReferenceLoading ? 'Loading drivers…' : 'Select driver'}</option>
                        {!exceptionReferenceLoading && sortedDriverUsers.length === 0 ? (
                          <option value="" disabled>
                            No drivers available
                          </option>
                        ) : null}
                        {!exceptionReferenceLoading
                          ? sortedDriverUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.fullName}
                              </option>
                            ))
                          : null}
                      </select>
                    </label>
                  ) : (
                    <label className="gateOpsField">
                      <div className="gateOpsFieldLabel">Driver name</div>
                      <input className="gateOpsFieldSelect" value={exDriverName} onChange={(e) => setExDriverName(e.target.value)} placeholder="Driver name" />
                    </label>
                  )}

                  <label className="gateOpsField">
                    <div className="gateOpsFieldLabel">Contact number</div>
                    <input
                      className="gateOpsFieldSelect"
                      value={exDriverMobile}
                      onChange={(e) => setExDriverMobile(e.target.value)}
                      placeholder="98XXXXXXXX"
                      disabled={exDriverVerified === 'Verified' && !!exDriverUserId}
                    />
                  </label>
                </div>
              </div>

              <div className="gateOpsDenyBlock" style={{ marginTop: 12 }}>
                <div className="gateOpsDenyTitle">Reason</div>
                <label className="gateOpsField">
                  <div className="gateOpsFieldLabel">Reason</div>
                  <select className="gateOpsFieldSelect" value={exReason} onChange={(e) => setExReason(e.target.value)}>
                    {EXCEPTION_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="gateOpsField">
                  <div className="gateOpsFieldLabel">Notes{exReason === 'Others' ? ' (mandatory)' : ''}</div>
                  <textarea
                    className="gateOpsFieldTextarea"
                    value={exNotes}
                    onChange={(e) => setExNotes(e.target.value)}
                    placeholder="Add details..."
                    rows={4}
                  />
                </label>
              </div>

              <div className="gateOpsModalActions">
                <button type="button" className="gateOpsModalBtn" onClick={closeExceptionModal} disabled={exceptionSubmitting}>
                  Cancel
                </button>
                <button type="button" className="gateOpsModalBtn primary" onClick={() => void submitExceptionEntry()} disabled={exceptionSubmitting}>
                  {exceptionSubmitting ? 'Creating…' : 'Create Unscheduled Entry'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {deleteConfirmOpen && selected ? (
        <div className="gateOpsModalOverlay" role="dialog" aria-modal="true">
          <div className="gateOpsModal">
            <div className="gateOpsModalHeader">
              <div>
                <div className="gateOpsModalTitle">Delete Appointment</div>
                <div className="gateOpsModalSub">
                  <span className="gateOpsMono">{displayAppointmentId(selected)}</span>
                  <span className="gateOpsDot" aria-hidden>
                    •
                  </span>
                  {selected.vehicleLabel}
                </div>
              </div>
              <button
                type="button"
                className="gateOpsModalClose"
                onClick={() => setDeleteConfirmOpen(false)}
                aria-label="Close"
                disabled={deleting}
              >
                ✕
              </button>
            </div>

            <div className="gateOpsModalBody">
              <div className="gateOpsModalHint">
                This will permanently remove the appointment from the database.
              </div>

              <div className="gateOpsModalActions">
                <button type="button" className="gateOpsModalBtn" onClick={() => setDeleteConfirmOpen(false)} disabled={deleting}>
                  Cancel
                </button>
                <button type="button" className="gateOpsModalBtn danger active" onClick={() => void onDeleteSelectedAppointment()} disabled={deleting}>
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
