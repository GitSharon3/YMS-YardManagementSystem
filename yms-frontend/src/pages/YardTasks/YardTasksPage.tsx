import { useEffect, useMemo, useState } from 'react';

import { Badge } from '../Dashboard/components/Badge';
import { DashboardCard } from '../Dashboard/components/DashboardCard';
import {
  getYardTasksOverview,
  moveDockToExit,
  moveGateToYardSlot,
  moveYardSlotToDock,
  type DockSlotDto,
  type YardSlotDto,
  type YardTaskTruckDto,
} from '../../api/yardTasks';

import './YardTasksPage.css';

type Tab = 'Gate→Yard Slot' | 'Yard Slot→Dock' | 'Dock→Exit';

function fmtRange(startUtc: string, endUtc: string) {
  const start = new Date(startUtc);
  const end = new Date(endUtc);
  const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = start.toLocaleDateString([], { day: '2-digit', month: 'short' });
  return `${day} ${time(start)} – ${time(end)}`;
}

function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

function groupSlots(slots: YardSlotDto[]) {
  const groups = new Map<string, YardSlotDto[]>();
  for (const s of slots.slice().sort(byName)) {
    const row = (s.name.split('-')[0] ?? 'X').trim().toUpperCase();
    const list = groups.get(row) ?? [];
    list.push(s);
    groups.set(row, list);
  }
  return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

function kpi(label: string, value: string, hint: string) {
  return (
    <div className="yardKpi">
      <div className="yardKpiLabel">{label}</div>
      <div className="yardKpiValue">{value}</div>
      <div className="yardKpiHint">{hint}</div>
    </div>
  );
}

export function YardTasksPage() {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [truckQuery, setTruckQuery] = useState('');
  const [truckLocationFilter, setTruckLocationFilter] = useState<'All' | 'Yard' | 'Dock'>('All');

  const [data, setData] = useState<Awaited<ReturnType<typeof getYardTasksOverview>> | null>(null);

  const [tab, setTab] = useState<Tab>('Gate→Yard Slot');
  const [selectedApptId, setSelectedApptId] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);

  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedDockId, setSelectedDockId] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const next = await getYardTasksOverview();
      setData(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load yard tasks');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!success) return;
    const t = window.setTimeout(() => setSuccess(null), 2200);
    return () => window.clearTimeout(t);
  }, [success]);

  useEffect(() => {
    void refresh();
  }, []);

  const checkedInTrucks: YardTaskTruckDto[] = useMemo(() => {
    return (data?.checkedInTrucks ?? []).slice();
  }, [data]);

  const filteredCheckedInTrucks: YardTaskTruckDto[] = useMemo(() => {
    const q = truckQuery.trim().toLowerCase();
    return checkedInTrucks.filter((t) => {
      if (q) {
        const truckId = (t.truckId ?? '').toLowerCase();
        const apptCode = (t.appointmentCode ?? '').toLowerCase();
        if (!truckId.includes(q) && !apptCode.includes(q)) return false;
      }
      if (truckLocationFilter === 'Yard') {
        if (!t.yardSectionName || t.dockName) return false;
      }
      if (truckLocationFilter === 'Dock') {
        if (!t.dockName) return false;
      }

      return true;
    });
  }, [checkedInTrucks, truckLocationFilter, truckQuery]);

  const yardSlots: YardSlotDto[] = useMemo(() => (data?.yardSlots ?? []).slice().sort(byName), [data]);
  const docks: DockSlotDto[] = useMemo(() => (data?.docks ?? []).slice().sort(byName), [data]);

  const yardSlotGroups = useMemo(() => groupSlots(yardSlots), [yardSlots]);

  const availableSlots = useMemo(() => yardSlots.filter((s) => !s.isOccupied), [yardSlots]);
  const availableDocks = useMemo(() => docks.filter((d) => d.status === 'Available' && !d.isOccupied), [docks]);

  useEffect(() => {
    if (tab === 'Gate→Yard Slot') {
      if (selectedSlotId && !availableSlots.some((s) => s.id === selectedSlotId)) {
        setSelectedSlotId(null);
      }
      return;
    }

    if (tab === 'Yard Slot→Dock') {
      if (selectedDockId && !availableDocks.some((d) => d.id === selectedDockId)) {
        setSelectedDockId(null);
      }
    }
  }, [availableDocks, availableSlots, selectedDockId, selectedSlotId, tab]);

  const selectedTruck = useMemo(() => {
    if (!selectedApptId) return null;
    return checkedInTrucks.find((t) => t.appointmentId === selectedApptId) ?? null;
  }, [checkedInTrucks, selectedApptId]);

  useEffect(() => {
    if (!selectedApptId) return;
    const t = checkedInTrucks.find((x) => x.appointmentId === selectedApptId);
    if (!t) return;
    const nextVehicleId = t.vehicleId ?? null;
    if (nextVehicleId && nextVehicleId !== selectedVehicleId) {
      setSelectedVehicleId(nextVehicleId);
    }
  }, [checkedInTrucks, selectedApptId, selectedVehicleId]);

  async function doGateToSlotWith(apptId: string, slotId: string) {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await moveGateToYardSlot(apptId, slotId);
      setSuccess('Moved to Yard Slot');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Move failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function doSlotToDockWith(vehicleId: string, dockId: string) {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await moveYardSlotToDock(vehicleId, dockId);
      setSuccess('Moved to Dock');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Move failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function doDockToExitWith(vehicleId: string) {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await moveDockToExit(vehicleId);
      setSuccess('Moved to Exit Lane');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Move failed');
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!selectedApptId && filteredCheckedInTrucks.length) {
      setSelectedApptId(filteredCheckedInTrucks[0].appointmentId);
      setSelectedVehicleId(filteredCheckedInTrucks[0].vehicleId ?? null);
      return;
    }

    if (selectedApptId && filteredCheckedInTrucks.length) {
      const stillVisible = filteredCheckedInTrucks.some((t) => t.appointmentId === selectedApptId);
      if (!stillVisible) {
        setSelectedApptId(filteredCheckedInTrucks[0].appointmentId);
        setSelectedVehicleId(filteredCheckedInTrucks[0].vehicleId ?? null);
      }
    }
  }, [filteredCheckedInTrucks, selectedApptId]);

  async function doGateToSlot() {
    if (!selectedApptId) return;
    if (selectedTruck?.yardSectionId || selectedTruck?.dockId) {
      setError('Location already assigned. Use Yard Inspection to update location.');
      return;
    }
    if (!selectedSlotId) {
      setError('Select a yard slot first.');
      return;
    }

    await doGateToSlotWith(selectedApptId, selectedSlotId);
  }

  async function doSlotToDock() {
    const vehicleId = selectedTruck?.vehicleId ?? selectedVehicleId;
    if (!vehicleId) {
      setError('Select a truck/vehicle first.');
      return;
    }
    if (selectedTruck?.dockId) {
      setError('Dock already assigned. Use Yard Inspection to update location.');
      return;
    }
    if (!selectedDockId) {
      setError('Select a dock first.');
      return;
    }

    await doSlotToDockWith(vehicleId, selectedDockId);
  }

  async function doDockToExit() {
    const vehicleId = selectedTruck?.vehicleId ?? selectedVehicleId;
    if (!vehicleId) {
      setError('Select a truck/vehicle first.');
      return;
    }

    await doDockToExitWith(vehicleId);
  }

  const occupiedSlotsCount = yardSlots.filter((s) => s.isOccupied).length;
  const occupiedDocksCount = docks.filter((d) => d.isOccupied).length;

  return (
    <div className="ymsPage yardTasksPage">
      <div className="ymsPageHeader">
        <div>
          <div className="ymsPageTitle">Yard Tasks</div>
          <div className="ymsPageSub">Gate → Parking Slot → Dock → Exit Lane</div>
        </div>
        <div className="yardHeaderActions">
          <button className="yardBtn" type="button" onClick={refresh} disabled={loading || submitting}>
            Refresh
          </button>
        </div>
      </div>

      {error ? <div className="ymsError">{error}</div> : null}
      {success ? <div className="yardSuccess">{success}</div> : null}

      <div className="yardTasksGrid">
        <div className="yardColLeft">
          <div className="yardKpis">
            {kpi('Checked-in trucks', String(checkedInTrucks.length), 'From Gate check-in')}
            {kpi('Yard slots', `${occupiedSlotsCount}/${yardSlots.length}`, 'Occupied')}
            {kpi('Docks', `${occupiedDocksCount}/${docks.length}`, 'Occupied')}
            {kpi('Exited from dock', String(data?.exitedFromDockTodayCount ?? 0), 'Today')}
          </div>

          <DashboardCard title="Checked-in Trucks" description="These trucks are eligible for yard movements.">
            <div className="yardTruckTools" role="search">
              <div className="yardTruckToolsRow">
                <input
                  className="yardSearchInput"
                  type="search"
                  value={truckQuery}
                  placeholder="Search by vehicle # or appointment code…"
                  onChange={(e) => setTruckQuery(e.target.value)}
                />

                <select
                  className="yardSelect yardFilterSelect"
                  value={truckLocationFilter}
                  onChange={(e) => setTruckLocationFilter(e.target.value as typeof truckLocationFilter)}
                >
                  <option value="All">All locations</option>
                  <option value="Yard">In Yard</option>
                  <option value="Dock">At Dock</option>
                </select>

                <button
                  className="yardBtn"
                  type="button"
                  onClick={() => setTruckQuery('')}
                  disabled={!truckQuery.trim()}
                >
                  Clear
                </button>
              </div>

              <div className="yardTruckToolsRow">
                <div className="yardTruckToolsCount">
                  Showing <span className="yardStrong">{filteredCheckedInTrucks.length}</span> of{' '}
                  <span className="yardStrong">{checkedInTrucks.length}</span>
                </div>
              </div>
            </div>

            <div className="yardTruckList">
              {loading && !data ? <div className="yardEmpty">Loading…</div> : null}
              {!loading && checkedInTrucks.length === 0 ? <div className="yardEmpty">No checked-in trucks.</div> : null}
              {!loading && checkedInTrucks.length > 0 && filteredCheckedInTrucks.length === 0 ? (
                <div className="yardEmpty">No trucks match the current filters.</div>
              ) : null}
              {filteredCheckedInTrucks.map((t) => {
                const active = t.appointmentId === selectedApptId;
                return (
                  <button
                    key={t.appointmentId}
                    type="button"
                    className={active ? 'yardTruckRow active' : 'yardTruckRow'}
                    onClick={() => {
                      setSelectedApptId(t.appointmentId);
                      setSelectedVehicleId(t.vehicleId ?? null);
                    }}
                  >
                    <div className="yardTruckMain">
                      <div className="yardTruckTitle">
                        <span className="yardTruckId">{t.truckId}</span>
                        <span className="yardTruckMeta">{t.appointmentCode ? `(${t.appointmentCode})` : ''}</span>
                      </div>
                      <div className="yardTruckSub">
                        <span>{t.driverName}</span>
                        <span className="yardDot" aria-hidden />
                        <span>{fmtRange(t.scheduledStartUtc, t.scheduledEndUtc)}</span>
                      </div>
                    </div>
                    <div className="yardTruckBadges">
                      <Badge value={t.appointmentStatus} />
                      {t.yardSectionName ? <Badge value={`Slot ${t.yardSectionName}`} /> : null}
                      {t.dockName ? <Badge value={`Dock ${t.dockName}`} /> : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </DashboardCard>

          <DashboardCard title="Movement Control" description="Select a step and complete the move.">
            <div className="yardTabs">
              {(['Gate→Yard Slot', 'Yard Slot→Dock', 'Dock→Exit'] as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={tab === t ? 'yardTab active' : 'yardTab'}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="yardMovePanel">
              {tab === 'Gate→Yard Slot' ? (
                <>
                  <div className="yardMoveRow">
                    <div className="yardMoveLabel">Selected truck</div>
                    <div className="yardMoveValue">
                      {selectedTruck ? (
                        <>
                          <span className="yardStrong">{selectedTruck.truckId}</span>
                          <span className="yardMuted">{selectedTruck.driverName}</span>
                        </>
                      ) : (
                        <span className="yardMuted">Select a checked-in truck</span>
                      )}
                    </div>
                  </div>

                  <div className="yardMoveRow">
                    <div className="yardMoveLabel">Target yard slot</div>
                    <div className="yardMoveValue">
                      <select
                        className="yardSelect"
                        value={selectedSlotId ?? ''}
                        onChange={(e) => setSelectedSlotId(e.target.value || null)}
                        disabled={submitting}
                      >
                        <option value="">Select an available slot…</option>
                        {availableSlots.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="yardMoveActions">
                    <button
                      className="yardBtn primary"
                      type="button"
                      onClick={doGateToSlot}
                      disabled={submitting || !selectedTruck || !selectedSlotId}
                    >
                      Move to Yard Slot
                    </button>
                  </div>
                </>
              ) : null}

              {tab === 'Yard Slot→Dock' ? (
                <>
                  <div className="yardMoveRow">
                    <div className="yardMoveLabel">Vehicle</div>
                    <div className="yardMoveValue">
                      <span className="yardMuted">Pick a truck from the list (must have a vehicle linked).</span>
                    </div>
                  </div>

                  <div className="yardMoveRow">
                    <div className="yardMoveLabel">Target dock</div>
                    <div className="yardMoveValue">
                      <select
                        className="yardSelect"
                        value={selectedDockId ?? ''}
                        onChange={(e) => setSelectedDockId(e.target.value || null)}
                        disabled={submitting}
                      >
                        <option value="">Select an available dock…</option>
                        {availableDocks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="yardMoveActions">
                    <button
                      className="yardBtn primary"
                      type="button"
                      onClick={doSlotToDock}
                      disabled={submitting || !(selectedTruck?.vehicleId ?? selectedVehicleId) || !selectedDockId}
                    >
                      Move to Dock
                    </button>
                  </div>
                </>
              ) : null}

              {tab === 'Dock→Exit' ? (
                <>
                  <div className="yardMoveRow">
                    <div className="yardMoveLabel">Vehicle</div>
                    <div className="yardMoveValue">
                      <span className="yardMuted">Pick a truck from the list.</span>
                    </div>
                  </div>

                  <div className="yardMoveActions">
                    <button
                      className="yardBtn danger"
                      type="button"
                      onClick={doDockToExit}
                      disabled={submitting || !(selectedTruck?.vehicleId ?? selectedVehicleId)}
                    >
                      Move to Exit Lane
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </DashboardCard>
        </div>

        <div className="yardColRight">
          <DashboardCard title="Yard Slots" description="">
            <div className="yardSlotGridWrap">
              {yardSlotGroups.map(([row, slots]) => (
                <div key={row} className="yardRow">
                  <div className="yardRowLabel">Row {row}</div>
                  <div className="yardSlotGrid">
                    {slots.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        disabled={submitting || (tab === 'Gate→Yard Slot' && s.isOccupied)}
                        className={
                          selectedSlotId === s.id
                            ? s.isOccupied
                              ? 'yardSlot occupied active'
                              : 'yardSlot active'
                            : s.isOccupied
                              ? 'yardSlot occupied'
                              : 'yardSlot'
                        }
                        onClick={() => setSelectedSlotId(s.id)}
                        title={s.isOccupied ? `Occupied by ${s.occupiedVehicleNumber ?? 'vehicle'}` : 'Available'}
                      >
                        <div className="yardSlotName">{s.name}</div>
                        <div className="yardSlotMeta">{s.isOccupied ? s.occupiedVehicleNumber ?? 'Occupied' : 'Available'}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </DashboardCard>

          <DashboardCard title="Docks" description="Dock readiness and occupancy.">
            <div className="yardDockGrid">
              {docks.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  disabled={
                    submitting ||
                    (tab === 'Yard Slot→Dock' && (d.isOccupied || d.status !== 'Available'))
                  }
                  className={
                    selectedDockId === d.id
                      ? d.isOccupied
                        ? 'yardDock occupied active'
                        : d.status === 'Maintenance'
                          ? 'yardDock maintenance active'
                          : 'yardDock active'
                      : d.isOccupied
                        ? 'yardDock occupied'
                        : d.status === 'Maintenance'
                          ? 'yardDock maintenance'
                          : 'yardDock'
                  }
                  onClick={() => setSelectedDockId(d.id)}
                  title={d.isOccupied ? `Occupied by ${d.occupiedVehicleNumber ?? 'vehicle'}` : d.status}
                >
                  <div className="yardDockName">{d.name}</div>
                  <div className="yardDockMeta">{d.isOccupied ? d.occupiedVehicleNumber ?? 'Occupied' : d.status}</div>
                </button>
              ))}
            </div>
          </DashboardCard>
        </div>
      </div>
    </div>
  );
}
