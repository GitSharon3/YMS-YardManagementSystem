import { http } from './http';

// Gates API calls

export type GateUpcomingAppointmentDto = {
  appointmentId: string;
  appointmentCode?: string | null;
  truckId: string;
  driverName: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  status: string;
};

export type GateDto = {
  id: string;
  name: string;
  status: 'Open' | 'Closed' | 'Busy';
  currentVehicleNumber?: string | null;
  currentDriverName?: string | null;
  lastActivityAt?: string | null;
  todayEntryCount: number;
  todayExitCount: number;
  upcomingAppointments: GateUpcomingAppointmentDto[];
};

export async function getGates(): Promise<GateDto[]> {
  return http<GateDto[]>('/api/gates');
}
