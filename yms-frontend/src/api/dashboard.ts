import { http } from './http';

// Dashboard API calls (overview KPIs and summary data)

export type DashboardKpisDto = {
  /** Number of trucks currently in yard */
  trucksInYard: number;
  
  /** Vehicles waiting at gate */
  gateQueue: number;
  
  /** Recent gate activity count */
  recentGateActivities: number;

  /** Approved gate check-ins in the last 24 hours */
  gateCheckInsLast24h: number;

  /** Approved gate check-outs in the last 24 hours */
  gateCheckOutsLast24h: number;
  
  /** Available dock count */
  availableDocks: number;
  
  /** Scheduled appointments count */
  upcomingAppointments: number;
};

export type YardCapacityDto = {
  /** Allocated yard spaces */
  allocated: number;
  
  /** Available yard spaces */
  available: number;
  
  /** Under maintenance spaces */
  maintenance: number;
};

export type VehicleStatusRowDto = {
  /** Vehicle identification */
  vehicleNumber: string;
  
  /** Vehicle type */
  type: string;
  
  /** Current status */
  status: string;
  
  /** Current location */
  location: string;
  
  /** Assigned driver */
  driver: string;
};

export type AppointmentStatusDistributionDto = {
  /** Scheduled appointments */
  scheduled: number;
  
  /** Checked-in appointments */
  checkedIn: number;
  
  /** Completed appointments */
  completed: number;
  
  /** Missed appointments */
  missed: number;
  
  /** Cancelled appointments */
  cancelled: number;
};

export type UpcomingAppointmentDto = {
  /** Appointment identifier */
  id: string;
  
  /** Scheduled start time (UTC) */
  scheduledStartUtc: string;
  
  /** Scheduled end time (UTC) */
  scheduledEndUtc: string;
  
  /** Appointment status */
  status: string;
  
  /** Vehicle number */
  vehicleNumber?: string | null;
  
  /** Driver name */
  driverName?: string | null;
  
  /** Check-in gate */
  gateName?: string | null;
  
  /** Dock name */
  dockName?: string | null;
};

export type ActivityFeedItemDto = {
  /** Activity identifier */
  id: string;
  
  /** Activity timestamp (UTC) */
  occurredAtUtc: string;
  
  /** Activity title */
  title: string;
  
  /** Activity description */
  description: string;
  
  /** Activity type */
  type: string;
};

export type DashboardOverviewDto = {
  /** Dashboard KPIs */
  kpis: DashboardKpisDto;
  
  /** Yard capacity metrics */
  yardCapacity: YardCapacityDto;
  
  /** Vehicle status summary */
  vehicles: VehicleStatusRowDto[];
  
  /** Appointment status distribution */
  appointmentsDistribution: AppointmentStatusDistributionDto;
  
  /** Upcoming appointments */
  upcomingAppointments: UpcomingAppointmentDto[];
  
  /** Recent activity feed */
  recentActivity: ActivityFeedItemDto[];
};

/**
 * Get dashboard overview with KPIs and metrics.
 */
export async function getDashboardOverview(): Promise<DashboardOverviewDto> {
  return http<DashboardOverviewDto>('/api/dashboard/overview');
}
