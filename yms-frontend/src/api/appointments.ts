import { http } from './http';

// Appointments API calls (schedule, fetch, update, delete)

export type AppointmentStatus =
  | 'Scheduled'
  | 'Rescheduled'
  | 'CheckedIn'
  | 'Completed'
  | 'CheckedOut'
  | 'CheckedInDenied'
  | 'CheckedOutDenied'
  | 'Missed'
  | 'Cancelled';
export type AppointmentPriority = 'Low' | 'Normal' | 'High' | 'Critical';

export type AppointmentHistoryItemDto = {
  /** Status change timestamp */
  atUtc: string;
  
  /** Updated appointment status */
  status: AppointmentStatus;
  
  /** Optional status change notes */
  note?: string;
};

export type AppointmentDto = {
  /** Unique appointment identifier */
  id: string;
  
  /** Appointment reference code */
  code: string;
  
  /** Associated vehicle ID */
  vehicleId: string | null;
  
  /** Gate for check-in */
  gateName?: string | null;
  
  /** Current appointment status */
  status: AppointmentStatus;
  
  /** Scheduled start time (UTC) */
  scheduledStartUtc: string;
  
  /** Scheduled end time (UTC) */
  scheduledEndUtc: string;
  
  /** Assigned truck ID */
  truckId: string;
  
  /** Driver name */
  driver: string;
  
  /** Cargo or load type */
  type: string;
  
  /** Optional appointment notes */
  notes?: string;
  
  /** Status change history */
  history: AppointmentHistoryItemDto[];
};

/**
 * List appointments with optional filters.
 * @example
 * const appointments = await getAppointments({ status: 'Scheduled', take: 50 });
 */
export async function getAppointments(params?: {
  status?: AppointmentStatus;
  priority?: AppointmentPriority;
  driverUserId?: string;
  vehicleId?: string;
  fromUtc?: string;
  toUtc?: string;
  page?: number;
  pageSize?: number;
  take?: number;
}): Promise<AppointmentDto[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.priority) qs.set('priority', params.priority);
  if (params?.driverUserId) qs.set('driverUserId', params.driverUserId);
  if (params?.vehicleId) qs.set('vehicleId', params.vehicleId);
  if (params?.fromUtc) qs.set('fromUtc', params.fromUtc);
  if (params?.toUtc) qs.set('toUtc', params.toUtc);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params?.take) qs.set('take', String(params.take));

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http<AppointmentDto[]>(`/api/appointments${suffix}`);
}

export async function getAppointment(id: string): Promise<AppointmentDto> {
  return http<AppointmentDto>(`/api/appointments/${encodeURIComponent(id)}`);
}

export type AppointmentActivityTimelineItemDto = {
  source: string;
  type: string;
  occurredAtUtc: string;
  actorUserId: string | null;
  actorRole: string | null;
  notes: string | null;
};

export type AppointmentActivityTimelineDto = {
  appointmentId: string;
  appointmentCode: string;
  vehicleId: string | null;
  vehicleNumber: string;
  driverName: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  checkedInAtUtc: string | null;
  checkedOutAtUtc: string | null;
  items: AppointmentActivityTimelineItemDto[];
};

export async function getAppointmentActivityTimeline(id: string): Promise<AppointmentActivityTimelineDto> {
  return http<AppointmentActivityTimelineDto>(`/api/appointments/${encodeURIComponent(id)}/activity`);
}

export type CreateAppointmentRequestDto = {
  /** Vehicle for appointment */
  vehicleId?: string | null;
  
  /** Check-in gate location */
  gateName?: string | null;
  
  /** Appointment start time (UTC) */
  scheduledStartUtc: string;
  
  /** Appointment end time (UTC) */
  scheduledEndUtc: string;
  
  /** Cargo type description */
  cargoType: string;
  
  /** Appointment priority level */
  priority: AppointmentPriority;
  
  /** Optional appointment notes */
  notes?: string | null;
};

/**
 * Create a new appointment.
 */
export async function createAppointment(payload: CreateAppointmentRequestDto): Promise<AppointmentDto> {
  return http<AppointmentDto>('/api/appointments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export type UpdateAppointmentRequestDto = {
  /** Vehicle for appointment */
  vehicleId?: string | null;
  
  /** Check-in gate location */
  gateName?: string | null;
  
  /** Updated start time (UTC) */
  scheduledStartUtc?: string;
  
  /** Updated end time (UTC) */
  scheduledEndUtc?: string;
  
  /** Cargo type description */
  cargoType?: string | null;
  
  /** Updated priority level */
  priority?: AppointmentPriority;
  
  /** New appointment status */
  status?: AppointmentStatus;
  
  /** Optional update notes */
  notes?: string | null;
  
  /** Action reason for status change */
  actionNote?: string | null;
};

/**
 * Update an appointment by id.
 */
export async function updateAppointment(id: string, payload: UpdateAppointmentRequestDto): Promise<AppointmentDto> {
  return http<AppointmentDto>(`/api/appointments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/**
 * Delete an appointment by id.
 */
export async function deleteAppointment(id: string): Promise<void> {
  await http<void>(`/api/appointments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
