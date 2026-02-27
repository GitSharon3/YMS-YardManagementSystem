import { http } from './http';

// Docks API calls (list/status of docks)

export type DockStatus = 'Available' | 'Occupied' | 'Maintenance';

export type DockDto = {
  /** Unique dock identifier */
  id: string;
  
  /** Parent yard identifier */
  yardId: string;
  
  /** Dock display name */
  name: string;
  
  /** Current dock status */
  status: DockStatus;
  
  /** Creation timestamp (UTC) */
  createdAtUtc: string;
};

/**
 * List docks with optional yard filtering.
 * @example
 * const docks = await getDocks({ yardId: 'yard-123', take: 20 });
 */
export async function getDocks(params?: { yardId?: string; take?: number }): Promise<DockDto[]> {
  const qs = new URLSearchParams();
  if (params?.yardId) qs.set('yardId', params.yardId);
  if (params?.take) qs.set('take', String(params.take));

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http<DockDto[]>(`/api/docks${suffix}`);
}
