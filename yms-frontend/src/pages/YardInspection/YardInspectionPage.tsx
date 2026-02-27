import { useEffect, useMemo, useState } from 'react';

import { getYardTasksOverview, moveGateToYardSlot, moveYardSlotToDock, type DockSlotDto, type YardSlotDto, type YardTaskTruckDto } from '../../api/yardTasks';
import { Badge } from '../Dashboard/components/Badge';
import { DashboardCard } from '../Dashboard/components/DashboardCard';

import './YardInspectionPage.css';

function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

function fmtRange(startUtc: string, endUtc: string) {
  const start = new Date(startUtc);
  const end = new Date(endUtc);
  const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = start.toLocaleDateString([], { day: '2-digit', month: 'short' });
  return `${day} ${time(start)} – ${time(end)}`;
}

function TruckRow({
  truck,
  active,
  onSelect,
  onUpdateLocation,
}: {
  truck: YardTaskTruckDto;
  active: boolean;
  onSelect: () => void;
  onUpdateLocation: () => void;
}) {
  return (
    <div className={active ? 'yardInspectionRow active' : 'yardInspectionRow'}>
      <button
        type="button"
        className="yardInspectionRowSelect"
        onClick={onSelect}
      >
        <div className="yardInspectionRowMain">
          <div className="yardInspectionRowTitle">
            <span className="yardInspectionMono">{truck.truckId}</span>
            {truck.appointmentCode ? <span className="yardInspectionMuted">({truck.appointmentCode})</span> : null}
          </div>
          <div className="yardInspectionRowSub">
            {truck.driverName} • {fmtRange(truck.scheduledStartUtc, truck.scheduledEndUtc)}
          </div>
        </div>
        <div className="yardInspectionRowBadges">
          <Badge value={truck.appointmentStatus} />
          {truck.yardSectionName ? <Badge value={`Slot ${truck.yardSectionName}`} /> : null}
          {truck.dockName ? <Badge value={`Dock ${truck.dockName}`} /> : null}
        </div>
      </button>
      <button
        type="button"
        className="yardInspectionUpdateBtn"
        onClick={onUpdateLocation}
        title="Update location"
      >
        Update Location
      </button>
    </div>
  );
}

export function YardInspectionPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getYardTasksOverview>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const [selectedYardSlotId, setSelectedYardSlotId] = useState<string | null>(null);
  const [selectedDockId, setSelectedDockId] = useState<string | null>(null);

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const res = await getYardTasksOverview();
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load yard inspection');
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(true);
  }, []);

  useEffect(() => {
    if (!success) return;
    const t = window.setTimeout(() => setSuccess(null), 2200);
    return () => window.clearTimeout(t);
  }, [success]);

  const checkedInTrucks: YardTaskTruckDto[] = useMemo(() => (data?.checkedInTrucks ?? []).slice(), [data?.checkedInTrucks]);
  const yardSlots: YardSlotDto[] = useMemo(() => (data?.yardSlots ?? []).slice().sort(byName), [data?.yardSlots]);
  const docks: DockSlotDto[] = useMemo(() => (data?.docks ?? []).slice().sort(byName), [data?.docks]);

  const filteredTrucks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return checkedInTrucks;
    return checkedInTrucks.filter((t) => {
      const truck = (t.truckId ?? '').toLowerCase();
      const code = (t.appointmentCode ?? '').toLowerCase();
      const driver = (t.driverName ?? '').toLowerCase();
      return truck.includes(q) || code.includes(q) || driver.includes(q);
    });
  }, [checkedInTrucks, query]);

  const trucksInYard = useMemo(() => filteredTrucks.filter((t) => !!t.yardSectionId && !t.dockId), [filteredTrucks]);
  const trucksAtDock = useMemo(() => filteredTrucks.filter((t) => !!t.dockId), [filteredTrucks]);
  const trucksUnassigned = useMemo(() => filteredTrucks.filter((t) => !t.yardSectionId && !t.dockId), [filteredTrucks]);
  const trucksReadyForExit = useMemo(
    () => filteredTrucks.filter((t) => t.isReadyForExit),
    [filteredTrucks],
  );

  useEffect(() => {
    if (selectedAppointmentId) {
      const stillThere = filteredTrucks.some((t) => t.appointmentId === selectedAppointmentId);
      if (!stillThere) setSelectedAppointmentId(filteredTrucks[0]?.appointmentId ?? null);
      return;
    }
    if (!selectedAppointmentId && filteredTrucks.length) {
      setSelectedAppointmentId(filteredTrucks[0].appointmentId);
    }
  }, [filteredTrucks, selectedAppointmentId]);

  const selectedTruck = useMemo(() => {
    if (!selectedAppointmentId) return null;
    return checkedInTrucks.find((t) => t.appointmentId === selectedAppointmentId) ?? null;
  }, [checkedInTrucks, selectedAppointmentId]);

  useEffect(() => {
    if (!selectedTruck) {
      setSelectedYardSlotId(null);
      setSelectedDockId(null);
      return;
    }

    const yardSlot = selectedTruck.yardSectionId ?? null;
    const dock = selectedTruck.dockId ?? null;
    setSelectedYardSlotId(yardSlot);
    setSelectedDockId(dock);
  }, [selectedTruck?.appointmentId]);

  const availableYardSlots = useMemo(() => yardSlots.filter((s) => !s.isOccupied || s.occupiedVehicleId === selectedTruck?.vehicleId), [selectedTruck?.vehicleId, yardSlots]);
  const availableDocks = useMemo(() => docks.filter((d) => (d.status === 'Available' && !d.isOccupied) || d.occupiedVehicleId === selectedTruck?.vehicleId), [docks, selectedTruck?.vehicleId]);

  function applyOptimisticUpdate(next: Awaited<ReturnType<typeof getYardTasksOverview>>) {
    setData(next);
  }

  async function assignToYardSlot() {
    if (!selectedTruck) return;
    if (!selectedYardSlotId) {
      setError('Select a yard slot first.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      await moveGateToYardSlot(selectedTruck.appointmentId, selectedYardSlotId, true);

      if (data && selectedTruck.vehicleId) {
        const slotName = yardSlots.find((s) => s.id === selectedYardSlotId)?.name ?? null;
        const prevDockId = selectedTruck.dockId ?? null;
        const prevSlotId = selectedTruck.yardSectionId ?? null;

        const next: Awaited<ReturnType<typeof getYardTasksOverview>> = {
          ...data,
          checkedInTrucks: data.checkedInTrucks.map((t) =>
            t.appointmentId === selectedTruck.appointmentId
              ? {
                  ...t,
                  yardSectionId: selectedYardSlotId,
                  yardSectionName: slotName,
                  dockId: null,
                  dockName: null,
                }
              : t,
          ),
          yardSlots: data.yardSlots.map((s) => {
            if (s.id === selectedYardSlotId) {
              return {
                ...s,
                isOccupied: true,
                occupiedVehicleId: selectedTruck.vehicleId,
                occupiedVehicleNumber: selectedTruck.truckId,
              };
            }
            if (prevSlotId && s.id === prevSlotId) {
              return { ...s, isOccupied: false, occupiedVehicleId: null, occupiedVehicleNumber: null };
            }
            return s;
          }),
          docks: data.docks.map((d) => {
            if (prevDockId && d.id === prevDockId) {
              return { ...d, status: 'Available', isOccupied: false, occupiedVehicleId: null, occupiedVehicleNumber: null };
            }
            return d;
          }),
        };
        applyOptimisticUpdate(next);
      }

      setSuccess('Updated yard slot');
      await refresh(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function assignToDock() {
    if (!selectedTruck) return;
    if (!selectedDockId) {
      setError('Select a dock first.');
      return;
    }
    if (!selectedTruck.vehicleId) {
      setError('This appointment has no vehicle assigned.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      await moveYardSlotToDock(selectedTruck.vehicleId, selectedDockId, true);

      if (data && selectedTruck.vehicleId) {
        const dockName = docks.find((d) => d.id === selectedDockId)?.name ?? null;
        const prevDockId = selectedTruck.dockId ?? null;
        const prevSlotId = selectedTruck.yardSectionId ?? null;

        const next: Awaited<ReturnType<typeof getYardTasksOverview>> = {
          ...data,
          checkedInTrucks: data.checkedInTrucks.map((t) =>
            t.appointmentId === selectedTruck.appointmentId
              ? {
                  ...t,
                  dockId: selectedDockId,
                  dockName,
                  yardSectionId: null,
                  yardSectionName: null,
                }
              : t,
          ),
          docks: data.docks.map((d) => {
            if (d.id === selectedDockId) {
              return {
                ...d,
                status: 'Occupied',
                isOccupied: true,
                occupiedVehicleId: selectedTruck.vehicleId,
                occupiedVehicleNumber: selectedTruck.truckId,
              };
            }
            if (prevDockId && d.id === prevDockId) {
              return { ...d, status: 'Available', isOccupied: false, occupiedVehicleId: null, occupiedVehicleNumber: null };
            }
            return d;
          }),
          yardSlots: data.yardSlots.map((s) => {
            if (prevSlotId && s.id === prevSlotId) {
              return { ...s, isOccupied: false, occupiedVehicleId: null, occupiedVehicleNumber: null };
            }
            return s;
          }),
        };
        applyOptimisticUpdate(next);
      }

      setSuccess('Updated dock location');
      await refresh(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ymsPage yardInspectionPage">
      <div className="ymsPageHeader">
        <div>
          <div className="ymsPageTitle">Yard Inspection</div>
          <div className="ymsPageSub">Update selected vehicle yard slot and dock locations with a single operational interface.</div>
        </div>
        <div className="yardInspectionHeaderActions">
          <button className="yardInspectionBtn" type="button" onClick={() => void refresh(true)} disabled={loading || submitting}>
            Refresh
          </button>
        </div>
      </div>

      {error ? <div className="ymsError">{error}</div> : null}
      {success ? <div className="yardInspectionSuccess">{success}</div> : null}
      {loading && !data ? <div className="ymsLoading">Loading…</div> : null}

      <div className="yardInspectionGrid">
        <div className="yardInspectionLeft">
          {/* Global Search & Stats Bar */}
          <div className="yardInspectionGlobalTools">
            <div className="yardInspectionSearchWrapper">
              <input
                className="yardInspectionSearch"
                type="search"
                value={query}
                placeholder="Search"
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="yardInspectionStats">
              <div className="yardInspectionStatItem">
                <span className="yardInspectionStatLabel">Yard</span>
                <span className="yardInspectionStatValue">{trucksInYard.length}</span>
              </div>
              <div className="yardInspectionStatItem">
                <span className="yardInspectionStatLabel">Dock</span>
                <span className="yardInspectionStatValue">{trucksAtDock.length}</span>
              </div>
              <div className="yardInspectionStatItem">
                <span className="yardInspectionStatLabel">Unassigned</span>
                <span className="yardInspectionStatValue">{trucksUnassigned.length}</span>
              </div>
              <div className="yardInspectionStatItem">
                <span className="yardInspectionStatLabel">Ready Exit</span>
                <span className="yardInspectionStatValue">{trucksReadyForExit.length}</span>
              </div>
            </div>
          </div>

          <DashboardCard title="Vehicles at Yard" description="Vehicles currently parked in a yard slot.">

            <div className="yardInspectionList">
              {!loading && checkedInTrucks.length === 0 ? <div className="emptyState">No checked-in vehicles.</div> : null}
              {!loading && checkedInTrucks.length > 0 && filteredTrucks.length === 0 ? <div className="emptyState">No matches.</div> : null}
              {trucksInYard.length === 0 && checkedInTrucks.length > 0 && filteredTrucks.length > 0 ? (
                <div className="emptyState">No vehicles currently in yard slots.</div>
              ) : null}
              {trucksInYard.map((t) => (
                <TruckRow
                  key={t.appointmentId}
                  truck={t}
                  active={t.appointmentId === selectedAppointmentId}
                  onSelect={() => setSelectedAppointmentId(t.appointmentId)}
                  onUpdateLocation={() => {
                    setSelectedAppointmentId(t.appointmentId);
                    const updatePanel = document.querySelector('.yardInspectionRight');
                    updatePanel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              ))}
            </div>
          </DashboardCard>

          <DashboardCard title="Vehicles at Dock" description="Vehicles currently occupying a dock.">
            <div className="yardInspectionList">
              {trucksAtDock.length === 0 && checkedInTrucks.length > 0 && filteredTrucks.length > 0 ? (
                <div className="emptyState">No vehicles currently at dock.</div>
              ) : null}
              {trucksAtDock.map((t) => (
                <TruckRow
                  key={t.appointmentId}
                  truck={t}
                  active={t.appointmentId === selectedAppointmentId}
                  onSelect={() => setSelectedAppointmentId(t.appointmentId)}
                  onUpdateLocation={() => {
                    setSelectedAppointmentId(t.appointmentId);
                    const updatePanel = document.querySelector('.yardInspectionRight');
                    updatePanel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              ))}
            </div>
          </DashboardCard>

          <DashboardCard title="Unassigned Vehicles" description="Checked-in vehicles not assigned to any yard slot or dock.">
            <div className="yardInspectionList">
              {trucksUnassigned.length === 0 && checkedInTrucks.length > 0 && filteredTrucks.length > 0 ? (
                <div className="emptyState">No unassigned vehicles.</div>
              ) : null}
              {trucksUnassigned.map((t) => (
                <TruckRow
                  key={t.appointmentId}
                  truck={t}
                  active={t.appointmentId === selectedAppointmentId}
                  onSelect={() => setSelectedAppointmentId(t.appointmentId)}
                  onUpdateLocation={() => {
                    setSelectedAppointmentId(t.appointmentId);
                    const updatePanel = document.querySelector('.yardInspectionRight');
                    updatePanel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              ))}
            </div>
          </DashboardCard>

          <DashboardCard title="Ready for Dock Exit" description="Vehicles at dock with completed status, ready to exit.">
            <div className="yardInspectionList">
              {trucksReadyForExit.length === 0 && checkedInTrucks.length > 0 && filteredTrucks.length > 0 ? (
                <div className="emptyState">No vehicles ready for dock exit.</div>
              ) : null}
              {trucksReadyForExit.map((t) => (
                <TruckRow
                  key={t.appointmentId}
                  truck={t}
                  active={t.appointmentId === selectedAppointmentId}
                  onSelect={() => setSelectedAppointmentId(t.appointmentId)}
                  onUpdateLocation={() => {
                    setSelectedAppointmentId(t.appointmentId);
                    const updatePanel = document.querySelector('.yardInspectionRight');
                    updatePanel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              ))}
            </div>
          </DashboardCard>
        </div>

        <div className="yardInspectionRight">
          <div className="yardInspectionSectionHeader">
            <h2 className="yardInspectionSectionTitle"></h2>
            <p className="yardInspectionSectionDesc"></p>
          </div>
          <DashboardCard title="Selected Vehicle" description="Confirm the current location and apply updates.">
            {!selectedTruck ? (
              <div className="emptyState">Select a checked-in vehicle.</div>
            ) : (
              <div className="yardInspectionSelected">
                <div className="yardInspectionSelectedHeader">
                  <div>
                    <div className="yardInspectionSelectedTitle">{selectedTruck.truckId}</div>
                    <div className="yardInspectionSelectedSub">{selectedTruck.driverName}</div>
                  </div>
                  <div className="yardInspectionSelectedBadges">
                    <Badge value={selectedTruck.appointmentStatus} />
                  </div>
                </div>

                <div className="yardInspectionMetaGrid">
                  <div className="yardInspectionMetaItem">
                    <div className="yardInspectionMetaLabel">Current Yard Slot</div>
                    <div className="yardInspectionMetaValue">{selectedTruck.yardSectionName ?? '—'}</div>
                  </div>
                  <div className="yardInspectionMetaItem">
                    <div className="yardInspectionMetaLabel">Current Dock</div>
                    <div className="yardInspectionMetaValue">{selectedTruck.dockName ?? '—'}</div>
                  </div>
                </div>

                <div className="yardInspectionActions">
                  <div className="yardInspectionActionRow">
                    <div className="yardInspectionActionLabel">Update Yard Slot</div>
                    <div className="yardInspectionActionControls">
                      <select
                        className="yardInspectionSelect"
                        value={selectedYardSlotId ?? ''}
                        onChange={(e) => setSelectedYardSlotId(e.target.value || null)}
                        disabled={submitting}
                      >
                        <option value="">Select yard slot…</option>
                        {availableYardSlots.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}{s.isOccupied && s.occupiedVehicleId === selectedTruck.vehicleId ? ' (current)' : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        className="yardInspectionBtn primary"
                        type="button"
                        onClick={() => void assignToYardSlot()}
                        disabled={submitting || !selectedYardSlotId}
                      >
                        Update
                      </button>
                    </div>
                  </div>

                  <div className="yardInspectionActionRow">
                    <div className="yardInspectionActionLabel">Update Dock</div>
                    <div className="yardInspectionActionControls">
                      <select
                        className="yardInspectionSelect"
                        value={selectedDockId ?? ''}
                        onChange={(e) => setSelectedDockId(e.target.value || null)}
                        disabled={submitting}
                      >
                        <option value="">Select dock…</option>
                        {availableDocks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}{d.isOccupied && d.occupiedVehicleId === selectedTruck.vehicleId ? ' (current)' : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        className="yardInspectionBtn primary"
                        type="button"
                        onClick={() => void assignToDock()}
                        disabled={submitting || !selectedDockId}
                      >
                        Update
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </DashboardCard>

          <div className="yardInspectionBoards">
            <DashboardCard title="Yard Slots" description="Click to pre-select a slot for the selected vehicle.">
              <div className="yardInspectionSlotGrid">
                {yardSlots.length === 0 ? <div className="emptyState">No yard slots found.</div> : null}
                {yardSlots.map((s) => {
                  const selected = s.id === selectedYardSlotId;
                  const occupied = s.isOccupied;
                  const isCurrentSlot = s.occupiedVehicleId === selectedTruck?.vehicleId;
                  const disabled = submitting || !selectedTruck || (occupied && !isCurrentSlot);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={selected ? 'yardInspectionSlot selected' : occupied ? 'yardInspectionSlot occupied' : 'yardInspectionSlot'}
                      onClick={() => setSelectedYardSlotId(s.id)}
                      disabled={disabled}
                      title={occupied && !isCurrentSlot ? `Occupied by ${s.occupiedVehicleNumber ?? 'vehicle'}` : isCurrentSlot ? 'Current slot' : 'Available'}
                    >
                      <div className="yardInspectionSlotName">{s.name}</div>
                      <div className="yardInspectionSlotMeta">
                        {occupied && !isCurrentSlot ? s.occupiedVehicleNumber ?? 'Occupied' : isCurrentSlot ? 'Current' : 'Available'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </DashboardCard>

            <DashboardCard title="Docks" description="Click to pre-select a dock for the selected vehicle.">
              <div className="yardInspectionDockGrid">
                {docks.length === 0 ? <div className="emptyState">No docks found.</div> : null}
                {docks.map((d) => {
                  const selected = d.id === selectedDockId;
                  const occupied = d.isOccupied;
                  const isCurrentDock = d.occupiedVehicleId === selectedTruck?.vehicleId;
                  const unavailable = (d.status !== 'Available' || occupied) && !isCurrentDock;
                  const disabled = submitting || !selectedTruck || unavailable;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      className={selected ? 'yardInspectionDock selected' : occupied ? 'yardInspectionDock occupied' : 'yardInspectionDock'}
                      onClick={() => setSelectedDockId(d.id)}
                      disabled={disabled}
                      title={occupied && !isCurrentDock ? `${d.status}${d.occupiedVehicleNumber ? ` • ${d.occupiedVehicleNumber}` : ''}` : isCurrentDock ? 'Current dock' : 'Available'}
                    >
                      <div className="yardInspectionDockName">{d.name}</div>
                      <div className="yardInspectionDockMeta">
                        {occupied && !isCurrentDock ? d.occupiedVehicleNumber ?? d.status : isCurrentDock ? 'Current' : 'Available'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </DashboardCard>
          </div>
        </div>
      </div>
    </div>
  );
}
