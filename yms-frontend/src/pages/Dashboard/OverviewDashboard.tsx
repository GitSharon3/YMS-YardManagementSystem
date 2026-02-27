 import { motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';

/**
 * Overview dashboard page.
 *
 * Responsibilities:
 * - Fetch the dashboard overview payload and render KPI/widgets
 * - Provide a high-level snapshot of yard capacity, vehicles, appointments, and activity
 *
 * Data source:
 * - `src/api/dashboard.ts`
 */

import { getDashboardOverview, type DashboardOverviewDto } from '../../api/dashboard';
import { getAppointments, type AppointmentDto } from '../../api/appointments';
import { getVehicles, type VehicleDto } from '../../api/vehicles';
import { Badge } from './components/Badge';
import { AnimatedDashboardCard } from './components/AnimatedDashboardCard';
import { AnimatedStatCard } from './components/AnimatedStatCard';
import { AnimatedDonutChart } from './components/AnimatedDonutChart';
import { AnimatedBarChart } from './components/AnimatedBarChart';
import { YardMap } from '../YardMap/YardMap';

function formatUtcRange(startUtc: string, endUtc: string) {
  const start = new Date(startUtc);
  const end = new Date(endUtc);
  const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const date = start.toLocaleDateString([], { month: 'short', day: '2-digit' });
  return `${date} • ${time(start)} - ${time(end)}`;
}

export function OverviewDashboard() {
  const [data, setData] = useState<DashboardOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vehicleDirectory, setVehicleDirectory] = useState<VehicleDto[]>([]);
  const [appointmentsDirectory, setAppointmentsDirectory] = useState<AppointmentDto[]>([]);

  useEffect(() => {
    let mounted = true;

    async function refresh(showLoading: boolean) {
      if (showLoading) setLoading(true);
      setError(null);

      try
      {
        const [res, vehicles, appointments] = await Promise.all([
          getDashboardOverview(),
          getVehicles({ take: 500 }),
          getAppointments({ take: 500 }),
        ]);
        if (!mounted) return;
        setData(res);
        setVehicleDirectory(vehicles ?? []);
        setAppointmentsDirectory(appointments ?? []);
      } catch (e) {
        if (!mounted) return;
        setError(e instanceof Error ? e.message : 'Failed to load dashboard');
        setVehicleDirectory([]);
        setAppointmentsDirectory([]);
      } finally {
        if (!mounted) return;
        if (showLoading) setLoading(false);
      }
    }

    void refresh(true);

    const interval = window.setInterval(() => {
      void refresh(false);
    }, 60_000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, []);

  const vehicleMetaById = useMemo(() => {
    const map = new Map<string, { vehicleNumber: string; driverName: string | null }>();
    vehicleDirectory.forEach((v) => {
      const id = (v.id ?? '').trim();
      const vehicleNumber = (v.vehicleNumber ?? '').trim();
      if (!id || !vehicleNumber) return;
      map.set(id, { vehicleNumber, driverName: (v.driverName ?? '').trim() || null });
    });
    return map;
  }, [vehicleDirectory]);

  const upcomingAppointmentsFromAppointmentsApi = useMemo(() => {
    const now = Date.now();

    const isUpcomingStatus = (s: string) => {
      const key = (s ?? '').replace(/[^a-z]/gi, '').toLowerCase();
      return key === 'scheduled' || key === 'rescheduled';
    };

    return (appointmentsDirectory ?? [])
      .filter((a) => {
        if (!a?.scheduledStartUtc) return false;
        const start = new Date(a.scheduledStartUtc).getTime();
        if (!Number.isFinite(start)) return false;
        if (start < now) return false;
        return isUpcomingStatus(a.status);
      })
      .sort((a, b) => new Date(a.scheduledStartUtc).getTime() - new Date(b.scheduledStartUtc).getTime())
      .slice(0, 6)
      .map((a) => ({
        id: a.id,
        scheduledStartUtc: a.scheduledStartUtc,
        scheduledEndUtc: a.scheduledEndUtc,
        status: a.status,
        vehicleNumber:
          (vehicleMetaById.get(a.vehicleId ?? '')?.vehicleNumber ?? (a.truckId || a.code || '')).trim() || null,
        driverName: ((a.driver || '').trim() || vehicleMetaById.get(a.vehicleId ?? '')?.driverName || null) ?? null,
        gateName: a.gateName ?? null,
        dockName: null,
      }));
  }, [appointmentsDirectory, vehicleMetaById]);

  const upcomingAppointments = useMemo(() => {
    if (upcomingAppointmentsFromAppointmentsApi.length > 0) return upcomingAppointmentsFromAppointmentsApi;
    return data?.upcomingAppointments ?? [];
  }, [data?.upcomingAppointments, upcomingAppointmentsFromAppointmentsApi]);

  const upcomingCount = useMemo(() => upcomingAppointmentsFromAppointmentsApi.length, [upcomingAppointmentsFromAppointmentsApi]);

  // Debug: log Missed appointments from appointmentsDirectory
  const missedCount = useMemo(() => {
    const count = (appointmentsDirectory ?? []).filter(a => a.status === 'Missed').length;
    if (count > 0) {
      console.debug('OverviewDashboard: Missed appointments from API', count);
    }
    return count;
  }, [appointmentsDirectory]);

  // Avoid unused variable warning
  void missedCount;

  const yardSegments = useMemo(
    () =>
      data
        ? [
            { label: 'Occupied', value: data.yardCapacity.allocated, color: '#EF4444' }, // red
            { label: 'Available', value: data.yardCapacity.available, color: '#10B981' }, // emerald green
          ]
        : [],
    [data],
  );

  const licensePlateByVehicleNumber = useMemo(() => {
    const map = new Map<string, string>();
    vehicleDirectory.forEach((v) => {
      const key = (v.vehicleNumber ?? '').trim();
      if (!key) return;
      const plate = (v.licensePlate ?? '').trim();
      if (!plate) return;
      map.set(key, plate);
    });
    return map;
  }, [vehicleDirectory]);

  const carrierByVehicleNumber = useMemo(() => {
    const map = new Map<string, string>();
    vehicleDirectory.forEach((v) => {
      const key = (v.vehicleNumber ?? '').trim();
      if (!key) return;
      const carrier = (v.carrierName ?? '').trim();
      if (!carrier) return;
      map.set(key, carrier);
    });
    return map;
  }, [vehicleDirectory]);

  const appointmentBars = useMemo(
    () =>
      data
        ? [
            { label: 'Scheduled', value: data.appointmentsDistribution.scheduled, color: '#2563eb' },
            { label: 'Checked In', value: data.appointmentsDistribution.checkedIn, color: '#f59e0b' },
            { label: 'Completed', value: data.appointmentsDistribution.completed, color: '#22c55e' },
            { label: 'Missed', value: data.appointmentsDistribution.missed, color: '#ef4444' },
            { label: 'Cancelled', value: data.appointmentsDistribution.cancelled, color: '#94a3b8' },
          ]
        : [],
    [data],
  );

  if (loading) {
    return (
      <motion.div
        className="ymsPage"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <div className="ymsLoading loadingShimmer">Loading dashboard…</div>
      </motion.div>
    );
  }

  if (error) {
    return (
      <div className="ymsPage">
        <div className="ymsError">{error}</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="ymsPage">
        <div className="ymsError">No data.</div>
      </div>
    );
  }

  return (
    <div className="ymsPage">
      <div className="ymsPageHeader">
        <div>
          <div className="ymsPageTitle">Overview Dashboard</div>
          <div className="ymsPageSub">Operational visibility across yard, gates, docks, and appointments.</div>
        </div>
      </div>

      <div className="kpiGrid">
        <AnimatedStatCard label="Trucks in Yard" value={data.kpis.trucksInYard} subtitle="Current" index={0} />
        <AnimatedStatCard label="Available Yard Slots" value={data.yardCapacity.available} subtitle="Open" index={1} />
        <AnimatedStatCard
          label="Recent Gate Activities"
          value={data.kpis.recentGateActivities}
          subtitle={`In ${data.kpis.gateCheckInsLast24h ?? 0} • Out ${data.kpis.gateCheckOutsLast24h ?? 0} (24h)`}
          index={2}
        />
        <AnimatedStatCard label="Available Docks" value={data.kpis.availableDocks} subtitle="Ready" index={3} />
        <AnimatedStatCard label="Upcoming Appointments" value={upcomingCount} subtitle="Scheduled / Rescheduled" index={4} />
      </div>

      <div className="grid2">
        <div className="stack">
          <AnimatedDashboardCard title="Yard Map Overview" description="High-level yard visualization." index={0}>
            <div className="dashboardYardMapContainer">
              <YardMap compact={true} />
            </div>
          </AnimatedDashboardCard>

          <AnimatedDashboardCard title="Vehicles List" description="Overview of vehicles currently in the system." index={1}>
            <div className="tableWrap">
              <div className="tableHeader">
                <div>Vehicle</div>
                <div>Type</div>
                <div>License Plate</div>
                <div>Carrier</div>
                <div>Driver</div>
              </div>
              {data.vehicles.length === 0 ? (
                <div className="tableEmpty">No vehicles found.</div>
              ) : (
                data.vehicles.map((v, i) => (
                  <motion.div
                    className="tableRow"
                    key={v.vehicleNumber}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05, duration: 0.3 }}
                  >
                    <div className="cellStrong" data-label="Vehicle">{v.vehicleNumber}</div>
                    <div data-label="Type">{v.type}</div>
                    <div data-label="License Plate">{licensePlateByVehicleNumber.get(v.vehicleNumber) ?? '—'}</div>
                    <div data-label="Carrier">{carrierByVehicleNumber.get(v.vehicleNumber) ?? '—'}</div>
                    <div data-label="Driver">{v.driver}</div>
                  </motion.div>
                ))
              )}
            </div>
          </AnimatedDashboardCard>
        </div>

        <div className="stack">
          <AnimatedDashboardCard title="Yard Capacity" description="Current utilization of yard spaces." index={2}>
            <AnimatedDonutChart segments={yardSegments} />
          </AnimatedDashboardCard>

          <AnimatedDashboardCard title="Appointments Overview" description="Distribution by status." index={3}>
            <AnimatedBarChart bars={appointmentBars} />
          </AnimatedDashboardCard>

          <AnimatedDashboardCard title="Upcoming Appointments" description="Next scheduled appointments." index={4}>
            {upcomingAppointments.length === 0 ? (
              <div className="activityEmpty">No upcoming appointments.</div>
            ) : (
              <div className="apptList">
                {upcomingAppointments.map((a, i) => (
                  <motion.div
                    className="apptRow"
                    key={a.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.08, duration: 0.3 }}
                  >
                    <div className="apptMain">
                      <div className="apptTitle">
                        {a.vehicleNumber ?? 'Unassigned'}
                        {a.driverName ? (
                          <>
                            <span className="apptDot">•</span>
                            {a.driverName}
                          </>
                        ) : null}
                      </div>
                      <div className="apptSub">
                        {formatUtcRange(a.scheduledStartUtc, a.scheduledEndUtc)}
                        {a.gateName ? (
                          <>
                            <span className="apptDot">•</span>
                            {a.gateName}
                          </>
                        ) : null}
                        {a.dockName ? (
                          <>
                            <span className="apptDot">•</span>
                            {a.dockName}
                          </>
                        ) : null}
                      </div>
                    </div>
                    <Badge value={a.status} />
                  </motion.div>
                ))}
              </div>
            )}
          </AnimatedDashboardCard>
        </div>
      </div>
    </div>
  );
}
