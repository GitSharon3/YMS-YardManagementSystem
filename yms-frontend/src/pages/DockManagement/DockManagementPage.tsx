import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DashboardCard } from '../Dashboard/components/DashboardCard';
import { StatCard } from '../Dashboard/components/StatCard';
import { AnimatedDonutChart } from '../Dashboard/components/AnimatedDonutChart';
import {
  allocateDockTime,
  completeDockSession,
  dockExit,
  getDockManagementOverview,
  setReadyForDockExit,
  startDockSession,
  type DockBoardDockDto,
  type DockManagementOverviewDto,
} from '../../api/dockManagement';

import './DockManagementPage.css';

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function fmtUtcTime(utc: string | null | undefined) {
  if (!utc) return '—';
  const d = new Date(utc);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtUtcDateTime(utc: string | null | undefined) {
  if (!utc) return '—';
  const d = new Date(utc);
  return d.toLocaleString([], { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function computeRemainingSeconds(dock: DockBoardDockDto, now: number): number | null {
  const s = dock.session;
  if (!s) return null;
  if (isCompletedStatus(s.status)) return null;
  if (!s.startedAtUtc || !s.allocatedMinutes) return null;

  if (s.plannedEndUtc) {
    const end = new Date(s.plannedEndUtc).getTime();
    const sec = Math.ceil((end - now) / 1000);
    return clamp(sec, 0, 24 * 60 * 60);
  }

  const started = new Date(s.startedAtUtc).getTime();
  const end = started + s.allocatedMinutes * 60_000;
  const diff = end - now;
  const sec = Math.ceil(diff / 1000);
  return clamp(sec, 0, 24 * 60 * 60);
}

function formatRemainingLabel(seconds: number | null) {
  if (seconds === null) return '—';
  const total = Math.max(0, seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  if (h > 0) return `${h}:${pad2(m)}:${pad2(s)}`;
  return `${m}:${pad2(s)}`;
}

function sessionStatusLabel(s?: string | null) {
  const key = (s ?? '').toLowerCase();
  if (key === 'notstarted') return 'Not Started';
  if (key === 'inprogress') return 'In Progress';
  if (key === 'completed') return 'Completed';
  return s ?? '—';
}

function isCompletedStatus(status?: string | null) {
  return (status ?? '').toLowerCase() === 'completed';
}

function isInProgressStatus(status?: string | null) {
  return (status ?? '').toLowerCase() === 'inprogress';
}

export function DockManagementPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<DockManagementOverviewDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Dialog state for dock actions
  const [selectedDock, setSelectedDock] = useState<DockBoardDockDto | null>(null);
  const [actionDialogOpen, setActionDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogSuccess, setDialogSuccess] = useState<string | null>(null);

  const [now, setNow] = useState(Date.now());

  const allocationDraftByDockIdRef = useRef<Record<string, string>>({});
  const [, rerender] = useState(0);

  function setAllocationDraft(dockId: string, v: string) {
    allocationDraftByDockIdRef.current[dockId] = v;
    rerender((x) => x + 1);
  }

  function allocationDraft(dockId: string): string {
    return allocationDraftByDockIdRef.current[dockId] ?? '';
  }

  function openActionDialog(dock: DockBoardDockDto) {
    setSelectedDock(dock);
    setDialogError(null);
    setDialogSuccess(null);
    setActionDialogOpen(true);
  }

  function closeActionDialog() {
    setSelectedDock(null);
    setDialogError(null);
    setDialogSuccess(null);
    setActionDialogOpen(false);
  }

  async function refresh(showLoading = true) {
    if (showLoading) setLoading(true);
    setError(null);

    try {
      const res = await getDockManagementOverview();
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dock management');
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(true);

    const poll = window.setInterval(() => {
      void refresh(false);
    }, 30_000);

    return () => window.clearInterval(poll);
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!success) return;
    const t = window.setTimeout(() => setSuccess(null), 2200);
    return () => window.clearTimeout(t);
  }, [success]);

  const segments = useMemo(() => {
    const total = data?.kpis.totalDocks ?? 0;
    const occupied = data?.kpis.occupiedDocks ?? 0;
    const available = Math.max(0, total - occupied);

    return [
      { label: 'Occupied', value: occupied, color: '#f59e0b' },
      { label: 'Available', value: available, color: '#22c55e' },
    ];
  }, [data?.kpis.occupiedDocks, data?.kpis.totalDocks]);

  const readyForExit = useMemo(() => {
    return (data?.docks ?? []).filter((d) => isCompletedStatus(d.session?.status));
  }, [data?.docks]);

  const occupiedDocks = useMemo(() => {
    return (data?.docks ?? []).filter((d) => d.isOccupied);
  }, [data?.docks]);

  const allDocks = useMemo(() => {
    return data?.docks ?? [];
  }, [data?.docks]);

  async function doAllocate(d: DockBoardDockDto, isDialog = false) {
    if (submitting) return;
    if (!d.vehicleId) {
      const errorMsg = 'No vehicle assigned to this dock.';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
      return;
    }

    const raw = allocationDraft(d.dockId).trim();
    const minutes = Number(raw);
    if (!Number.isFinite(minutes) || minutes <= 0) {
      const errorMsg = 'Enter a valid allocation minutes value.';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
      return;
    }

    try {
      setSubmitting(true);
      isDialog ? setDialogError(null) : setError(null);
      await allocateDockTime(d.dockId, d.vehicleId, minutes);
      setSuccess('Time allocated');
      isDialog ? setDialogSuccess('Time allocated successfully') : null;
      setAllocationDraft(d.dockId, '');
      await refresh(false);
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : 'Allocation failed';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  }

  async function doStart(sessionId: string, isDialog = false) {
    if (submitting) return;
    try {
      setSubmitting(true);
      isDialog ? setDialogError(null) : setError(null);
      await startDockSession(sessionId);
      setSuccess('Started');
      isDialog ? setDialogSuccess('Session started successfully') : null;
      await refresh(false);
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : 'Start failed';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  }

  async function doComplete(sessionId: string, isDialog = false) {
    if (submitting) return;
    try {
      setSubmitting(true);
      isDialog ? setDialogError(null) : setError(null);
      await completeDockSession(sessionId);
      await setReadyForDockExit(sessionId, true);
      setSuccess('Completed');
      isDialog ? setDialogSuccess('Session completed successfully') : null;
      await refresh(false);
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : 'Complete failed';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  }

  async function doMarkReady(sessionId: string, isDialog = false) {
    if (submitting) return;
    try {
      setSubmitting(true);
      isDialog ? setDialogError(null) : setError(null);
      await setReadyForDockExit(sessionId, true);
      setSuccess('Ready for dock exit');
      isDialog ? setDialogSuccess('Marked ready for dock exit') : null;
      await refresh(false);
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : 'Update failed';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  }

  async function doAddTime(d: DockBoardDockDto, addMinutes: number, isDialog = false) {
    if (submitting) return;
    if (!d.vehicleId) {
      const errorMsg = 'No vehicle assigned to this dock.';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
      return;
    }

    const current = d.session?.allocatedMinutes ?? 0;
    const next = clamp(current + addMinutes, 1, 24 * 60);

    try {
      setSubmitting(true);
      isDialog ? setDialogError(null) : setError(null);
      await allocateDockTime(d.dockId, d.vehicleId, next);
      setSuccess('Time updated');
      isDialog ? setDialogSuccess('Time updated successfully') : null;
      await refresh(false);
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : 'Update failed';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  }

  async function doDockExit(vehicleId: string, isDialog = false) {
    if (submitting) return;
    try {
      setSubmitting(true);
      isDialog ? setDialogError(null) : setError(null);
      await dockExit(vehicleId);
      setSuccess('Dock exited');
      isDialog ? setDialogSuccess('Dock exit completed') : null;
      await refresh(false);
      navigate('/app/gate-operations');
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : 'Dock exit failed';
      isDialog ? setDialogError(errorMsg) : setError(errorMsg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ymsPage dockMgmtPage">
      <div className="ymsPageHeader">
        <div>
          <div className="ymsPageTitle">Dock Management</div>
          <div className="ymsPageSub">Live dock board with loading/unloading progress, allocation, and dock-exit readiness.</div>
        </div>
        <div className="dockMgmtHeaderActions">
          <button className="dockBtn" type="button" onClick={() => void refresh(true)} disabled={loading || submitting}>
            Refresh
          </button>
        </div>
      </div>

      {error ? <div className="ymsError">{error}</div> : null}
      {success ? <div className="dockSuccess">{success}</div> : null}
      {loading && !data ? <div className="ymsLoading">Loading…</div> : null}

      <div className="dockTopRow">
        <div className="dockKpiGrid">
          <StatCard label="Dock Utilization" value={`${data?.kpis.dockUtilizationPercent ?? 0}%`} subtitle="Occupied/Total" />
          <StatCard label="Available Docks" value={data?.kpis.availableDocks ?? 0} subtitle="Ready" />
          <StatCard label="Occupied Docks" value={data?.kpis.occupiedDocks ?? 0} subtitle="In use" />
          <StatCard label="Ready for Dock Exit" value={data?.kpis.readyForDockExitCount ?? 0} subtitle="Awaiting exit" />
        </div>
      </div>

      <div className="dockMgmtMainGrid">
        <DashboardCard title="Vehicles at Dock" description="Only occupied docks are shown here.">
          <div className="dockTableWrap">
            {loading ? (
              <div className="dockSkeletonTable">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="dockSkeletonRow" style={{ animationDelay: `${i * 100}ms` }}>
                    <div className="dockSkeletonCell dockSkeletonDock" />
                    <div className="dockSkeletonCell dockSkeletonVehicle" />
                    <div className="dockSkeletonCell dockSkeletonDriver" />
                    <div className="dockSkeletonCell dockSkeletonStatus" />
                    <div className="dockSkeletonCell dockSkeletonRemaining" />
                    <div className="dockSkeletonCell dockSkeletonAllocated" />
                    <div className="dockSkeletonCell dockSkeletonActions" />
                  </div>
                ))}
              </div>
            ) : (
              <>
                {occupiedDocks.length === 0 ? <div className="emptyState dockEmptyState">No vehicles currently at dock.</div> : null}

                {occupiedDocks.length > 0 ? (
                  <div className="dockGridTable">
                    <div className="dockGridHeader">
                      <div className="dockGridCell dockGridDock">Dock</div>
                      <div className="dockGridCell dockGridVehicle">Vehicle</div>
                      <div className="dockGridCell dockGridDriver">Driver</div>
                      <div className="dockGridCell dockGridStatus">Status</div>
                      <div className="dockGridCell dockGridRemaining">Remaining</div>
                      <div className="dockGridCell dockGridAllocated">Allocated</div>
                    </div>
                    {occupiedDocks.map((d, index) => {
                      const s = d.session;
                      const status = sessionStatusLabel(s?.status ?? null);
                      const remainingSec = computeRemainingSeconds(d, now);
                      const isCompleted = !!s && isCompletedStatus(s.status);

                      return (
                        <div 
                          key={d.dockId} 
                          className="dockGridRow dockGridRowClickable" 
                          style={{ animationDelay: `${index * 50}ms` }}
                          onClick={() => openActionDialog(d)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openActionDialog(d); }}
                        >
                          <div className="dockGridCell dockGridDock">
                            <span className="dockColDockBadge">{d.dockName}</span>
                          </div>
                          <div className="dockGridCell dockGridVehicle">
                            <span className="dockMono">{d.vehicleNumber ?? '—'}</span>
                          </div>
                          <div className="dockGridCell dockGridDriver">{d.driverName ?? '—'}</div>
                          <div className="dockGridCell dockGridStatus">
                            <span className={`dockStatusBadge ${(s?.status ?? '').toLowerCase()}`}>
                              {status}
                            </span>
                          </div>
                          <div className="dockGridCell dockGridRemaining">
                            {isCompleted ? (
                              <span className="dockCompletedTime">Ended {fmtUtcTime(s?.completedAtUtc ?? s?.plannedEndUtc)}</span>
                            ) : (
                              <span className="dockRemainingTime">{formatRemainingLabel(remainingSec)}</span>
                            )}
                          </div>
                          <div className="dockGridCell dockGridAllocated">{s?.allocatedMinutes ? `${s.allocatedMinutes} min` : '—'}</div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </>
            )}

            <div className="dockTinyNote">
              Generated: {fmtUtcTime(data?.generatedAtUtc)} • Countdown updates every second
            </div>
          </div>
        </DashboardCard>

        <div className="dockRightCol">
          <DashboardCard title="Dock Utilization" description="">
            <AnimatedDonutChart 
              segments={segments} 
              size={150} 
              thickness={16}
            />
          </DashboardCard>

          <DashboardCard title="All Docks" description="">
            <div className="dockAllDocks">
              {allDocks.length === 0 ? <div className="emptyState">No docks found.</div> : null}
              {allDocks.map((d, index) => (
                <span
                  key={d.dockId}
                  className={d.isOccupied ? 'dockTag dockTagOccupied' : 'dockTag dockTagAvailable'}
                  title={d.isOccupied ? `Occupied • ${d.vehicleNumber ?? 'Vehicle'}` : 'Available'}
                  style={{ animationDelay: `${index * 30}ms` }}
                >
                  {d.dockName}
                </span>
              ))}
            </div>
          </DashboardCard>
        </div>
      </div>

      <DashboardCard title="Ready for Dock Exit" description="Vehicles that can be moved out of dock.">
        <div className="dockReadyList">
          {readyForExit.length === 0 ? <div className="emptyState">No vehicles ready for dock exit.</div> : null}
          {readyForExit.map((d) => (
            <div key={d.dockId} className="dockReadyRow">
              <div>
                <div className="dockReadyTitle">
                  <span className="dockMono">{d.dockName}</span>
                  <span>{d.vehicleNumber ?? '—'}</span>
                </div>
                <div className="dockReadySub">
                  {d.driverName ?? '—'}
                  {' • '}
                  Start: {fmtUtcDateTime(d.session?.startedAtUtc)}
                  {' • '}
                  Planned End: {fmtUtcDateTime(d.session?.plannedEndUtc)}
                  {' • '}
                  Completed: {fmtUtcDateTime(d.session?.completedAtUtc)}
                </div>
              </div>
              <div className="dockReadyActions">
                {d.session && !d.session.isReadyForExit ? (
                  <button className="dockBtn" type="button" onClick={() => void doMarkReady(d.session!.id)} disabled={submitting}>
                    Mark Ready
                  </button>
                ) : null}
                {d.vehicleId ? (
                  <button
                    className="dockBtn danger"
                    type="button"
                    onClick={() => void doDockExit(d.vehicleId!)}
                    disabled={submitting || !d.session?.isReadyForExit}
                  >
                    Dock Exit
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </DashboardCard>

      <DashboardCard title="Dock Activity" description="Dock session history with start and completion times.">
        <div className="dockActivityWrap">
          <div className="dockActivityHeader">
            <div>Dock</div>
            <div>Vehicle</div>
            <div>Driver</div>
            <div>Started</div>
            <div>Completed</div>
            <div>Status</div>
          </div>
          {(() => {
            const activityDocks = (data?.docks ?? []).filter((d) => d.session);
            if (activityDocks.length === 0) {
              return <div className="emptyState">No dock activity recorded.</div>;
            }
            return activityDocks.map((d) => {
              const s = d.session;
              const status = sessionStatusLabel(s?.status ?? null);
              return (
                <div key={d.dockId} className="dockActivityRow">
                  <div className="dockActivityDock">{d.dockName}</div>
                  <div className="dockActivityVehicle">{d.vehicleNumber ?? '—'}</div>
                  <div>{d.driverName ?? '—'}</div>
                  <div>{fmtUtcDateTime(s?.startedAtUtc)}</div>
                  <div>{fmtUtcDateTime(s?.completedAtUtc)}</div>
                  <div>
                    <span className={`dockActivityStatus ${status.toLowerCase().replace(/\s/g, '')}`}>{status}</span>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </DashboardCard>

      {/* Action Dialog Modal */}
      {actionDialogOpen && selectedDock && (
        <div className="dockActionModalOverlay" onClick={closeActionDialog}>
          <div className="dockActionModal" onClick={(e) => e.stopPropagation()}>
            <div className="dockActionModalHeader">
              <h3 className="dockActionModalTitle">Dock Actions - {selectedDock.dockName}</h3>
              <button className="dockActionModalClose" onClick={closeActionDialog} type="button">×</button>
            </div>
            
            <div className="dockActionModalBody">
              {/* Dialog Success Display */}
              {dialogSuccess ? (
                <div className="dockDialogSuccess">{dialogSuccess}</div>
              ) : null}
              
              {/* Dialog Error Display */}
              {dialogError ? (
                <div className="dockDialogError">{dialogError}</div>
              ) : null}
              
              {/* Dock Details Section */}
              <div className="dockActionModalDetails">
                <div className="dockDetailRow">
                  <span className="dockDetailLabel">Vehicle:</span>
                  <span className="dockDetailValue">{selectedDock.vehicleNumber ?? '—'}</span>
                </div>
                <div className="dockDetailRow">
                  <span className="dockDetailLabel">Driver:</span>
                  <span className="dockDetailValue">{selectedDock.driverName ?? '—'}</span>
                </div>
                <div className="dockDetailRow">
                  <span className="dockDetailLabel">Status:</span>
                  <span className="dockDetailValue">
                    <span className={`dockStatusBadge ${(selectedDock.session?.status ?? '').toLowerCase()}`}>
                      {sessionStatusLabel(selectedDock.session?.status ?? null)}
                    </span>
                  </span>
                </div>
                {selectedDock.session?.allocatedMinutes ? (
                  <div className="dockDetailRow">
                    <span className="dockDetailLabel">Allocated:</span>
                    <span className="dockDetailValue">{selectedDock.session.allocatedMinutes} min</span>
                  </div>
                ) : null}
              </div>

              {/* Action Buttons */}
              <div className="dockActionModalActions">
                {!selectedDock.session ? (
                  <div className="dockModalActionGroup">
                    <p className="dockModalActionDesc">No active session. Allocate time:</p>
                    <div className="dockModalInputGroup">
                      <input
                        className="dockModalInput"
                        inputMode="numeric"
                        placeholder="Minutes"
                        value={allocationDraft(selectedDock.dockId)}
                        onChange={(e) => setAllocationDraft(selectedDock.dockId, e.target.value)}
                        disabled={submitting}
                      />
                      <button 
                        className="dockModalBtn dockModalBtnPrimary" 
                        type="button" 
                        onClick={() => { 
                          setDialogError(null);
                          void doAllocate(selectedDock, true); 
                        }}
                        disabled={submitting}
                      >
                        Allocate Time
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="dockModalActionButtons">
                    <button 
                      className="dockModalBtn" 
                      type="button" 
                      onClick={() => { 
                        setDialogError(null);
                        void doStart(selectedDock.session!.id, true); 
                      }}
                      disabled={submitting || !(!isInProgressStatus(selectedDock.session.status) && !isCompletedStatus(selectedDock.session.status))}
                    >
                      Start Session
                    </button>
                    <button 
                      className="dockModalBtn" 
                      type="button" 
                      onClick={() => { 
                        setDialogError(null);
                        void doComplete(selectedDock.session!.id, true); 
                      }}
                      disabled={submitting || isCompletedStatus(selectedDock.session.status)}
                    >
                      Complete Session
                    </button>
                    {isCompletedStatus(selectedDock.session.status) && !selectedDock.session.isReadyForExit ? (
                      <button 
                        className="dockModalBtn dockModalBtnReady" 
                        type="button" 
                        onClick={() => { 
                          setDialogError(null);
                          void doMarkReady(selectedDock.session!.id, true); 
                        }}
                        disabled={submitting}
                      >
                        Mark Ready for Exit
                      </button>
                    ) : null}
                    {isCompletedStatus(selectedDock.session.status) ? (
                      <button
                        className="dockModalBtn dockModalBtnDanger"
                        type="button"
                        onClick={() => { 
                          setDialogError(null);
                          void doDockExit(selectedDock.vehicleId || '', true); 
                        }}
                        disabled={submitting || !selectedDock.session.isReadyForExit || !selectedDock.vehicleId}
                      >
                        Dock Exit
                      </button>
                    ) : null}
                    <div className="dockModalAddTimeSection">
                      <span className="dockModalAddTimeLabel">Add Time:</span>
                      <div className="dockModalInputGroup">
                        <input
                          className="dockModalInput"
                          inputMode="numeric"
                          placeholder="Minutes"
                          value={allocationDraft(selectedDock.dockId)}
                          onChange={(e) => setAllocationDraft(selectedDock.dockId, e.target.value)}
                          disabled={submitting || isCompletedStatus(selectedDock.session.status)}
                        />
                        <button
                          className="dockModalBtn"
                          type="button"
                          onClick={() => {
                            setDialogError(null);
                            const raw = allocationDraft(selectedDock.dockId).trim();
                            const add = Number(raw);
                            if (!Number.isFinite(add) || add <= 0) {
                              setDialogError('Enter valid minutes');
                              return;
                            }
                            setAllocationDraft(selectedDock.dockId, '');
                            void doAddTime(selectedDock, add, true);
                          }}
                          disabled={submitting || isCompletedStatus(selectedDock.session.status)}
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
