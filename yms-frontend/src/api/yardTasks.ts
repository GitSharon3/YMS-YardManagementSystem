import { http } from './http';

// Yard tasks API calls (operational moves: gate -> yard slot -> dock -> exit)

export type YardTaskTruckDto = {
  appointmentId: string;
  appointmentCode?: string | null;
  truckId: string;
  driverName: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  appointmentStatus: string;
  vehicleId?: string | null;
  vehicleStatus?: string | null;
  yardSectionId?: string | null;
  yardSectionName?: string | null;
  dockId?: string | null;
  dockName?: string | null;
  isReadyForExit: boolean;
};

export type YardSlotDto = {
  id: string;
  name: string;
  isOccupied: boolean;
  occupiedVehicleId?: string | null;
  occupiedVehicleNumber?: string | null;
  driverName?: string | null;
  assignedAtUtc?: string | null;
  lastUpdated?: string | null;
};

export type DockSlotDto = {
  id: string;
  name: string;
  status: 'Available' | 'Occupied' | 'Maintenance' | string;
  isOccupied: boolean;
  occupiedVehicleId?: string | null;
  occupiedVehicleNumber?: string | null;
  driverName?: string | null;
  assignedAtUtc?: string | null;
  lastUpdated?: string | null;
};

export type YardTasksOverviewDto = {
  yardId: string;
  yardName: string;
  checkedInTrucks: YardTaskTruckDto[];
  yardSlots: YardSlotDto[];
  docks: DockSlotDto[];
  exitedFromDockTodayCount: number;
  generatedAtUtc: string;
};

export async function getYardTasksOverview(): Promise<YardTasksOverviewDto> {
  return http<YardTasksOverviewDto>('/api/yard-tasks/overview');
}

export async function moveGateToYardSlot(appointmentId: string, yardSlotId: string, allowReassign = false): Promise<void> {
  return http<void>(`/api/yard-tasks/appointments/${encodeURIComponent(appointmentId)}/move-to-yard-slot`, {
    method: 'POST',
    body: JSON.stringify({ yardSlotId, allowReassign }),
  });
}

export async function moveYardSlotToDock(vehicleId: string, dockId: string, allowReassign = false): Promise<void> {
  return http<void>(`/api/yard-tasks/vehicles/${encodeURIComponent(vehicleId)}/move-to-dock`, {
    method: 'POST',
    body: JSON.stringify({ dockId, allowReassign }),
  });
}

export async function moveDockToExit(vehicleId: string): Promise<void> {
  return http<void>(`/api/yard-tasks/vehicles/${encodeURIComponent(vehicleId)}/move-to-exit`, {
    method: 'POST',
  });
}
