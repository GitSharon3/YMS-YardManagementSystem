import { http } from './http';

// Dock management API calls (dock board actions and sessions)

export type DockWorkStatus = 'NotStarted' | 'InProgress' | 'Completed' | string;

export type DockStatus = 'Available' | 'Occupied' | string;

export type DockWorkSessionDto = {
  id: string;
  dockId: string;
  vehicleId: string;
  status: DockWorkStatus;
  isReadyForExit: boolean;
  allocatedMinutes?: number | null;
  startedAtUtc?: string | null;
  completedAtUtc?: string | null;
  plannedEndUtc?: string | null;
  remainingMinutes?: number | null;
};

export type DockBoardDockDto = {
  dockId: string;
  dockName: string;
  dockStatus: DockStatus;
  isOccupied: boolean;
  vehicleId?: string | null;
  vehicleNumber?: string | null;
  driverName?: string | null;
  session?: DockWorkSessionDto | null;
};

export type DockManagementKpisDto = {
  totalDocks: number;
  availableDocks: number;
  occupiedDocks: number;
  readyForDockExitCount: number;
  dockUtilizationPercent: number;
};

export type DockManagementOverviewDto = {
  kpis: DockManagementKpisDto;
  docks: DockBoardDockDto[];
  generatedAtUtc: string;
};

export async function getDockManagementOverview(params?: { yardId?: string }): Promise<DockManagementOverviewDto> {
  const qs = new URLSearchParams();
  if (params?.yardId) qs.set('yardId', params.yardId);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http<DockManagementOverviewDto>(`/api/dock-management/overview${suffix}`);
}

export async function allocateDockTime(dockId: string, vehicleId: string, minutes: number): Promise<DockWorkSessionDto> {
  return http<DockWorkSessionDto>(
    `/api/dock-management/docks/${encodeURIComponent(dockId)}/vehicles/${encodeURIComponent(vehicleId)}/allocate`,
    {
      method: 'POST',
      body: JSON.stringify({ minutes }),
    },
  );
}

export async function deallocateDockTime(sessionId: string): Promise<void> {
  return http<void>(`/api/dock-management/sessions/${encodeURIComponent(sessionId)}/deallocate`, {
    method: 'POST',
  });
}

export async function startDockSession(sessionId: string): Promise<void> {
  return http<void>(`/api/dock-management/sessions/${encodeURIComponent(sessionId)}/start`, {
    method: 'POST',
  });
}

export async function completeDockSession(sessionId: string): Promise<void> {
  return http<void>(`/api/dock-management/sessions/${encodeURIComponent(sessionId)}/complete`, {
    method: 'POST',
  });
}

export async function setReadyForDockExit(sessionId: string, isReady: boolean): Promise<void> {
  return http<void>(`/api/dock-management/sessions/${encodeURIComponent(sessionId)}/ready-for-exit`, {
    method: 'POST',
    body: JSON.stringify({ isReady }),
  });
}

export async function dockExit(vehicleId: string): Promise<void> {
  return http<void>(`/api/dock-management/vehicles/${encodeURIComponent(vehicleId)}/dock-exit`, {
    method: 'POST',
  });
}
