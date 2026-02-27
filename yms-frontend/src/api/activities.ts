import { http } from './http';

// Activities API calls (activity feed / audit-style events)

export type ActivityDto = {
  /** Unique activity identifier */
  id: string;
  
  /** Associated vehicle ID */
  vehicleId: string;
  
  /** Vehicle number for display */
  vehicleNumber: string;
  
  /** Activity type classification */
  type: string;
  
  /** Activity notes or details */
  notes: string | null;
  
  /** User who performed the activity */
  actorUserId: string;
  
  /** Role of the performing user */
  actorRole: string;
  
  /** Activity timestamp (UTC) */
  occurredAtUtc: string;
};

export type CreateActivityRequest = {
  /** Vehicle number for activity */
  vehicleNumber: string;
  
  /** Type of activity to record */
  type: string;
  
  /** Optional activity details */
  notes?: string | null;
};

/**
 * Get recent activities with optional limit.
 * @example
 * const activities = await getActivities(100);
 */
export async function getActivities(take = 250): Promise<ActivityDto[]> {
  return http<ActivityDto[]>(`/api/activities?take=${encodeURIComponent(String(take))}`);
}

/**
 * Create a new yard activity record.
 */
export async function createActivity(payload: CreateActivityRequest): Promise<ActivityDto> {
  return http<ActivityDto>('/api/activities', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
