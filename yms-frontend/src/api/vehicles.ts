import { http } from './http';

// Vehicles API calls (CRUD + status/location/workflow helpers)

export type VehicleDto = {
  /** Unique vehicle identifier (UUID) */
  id: string;
  
  /** System-wide unique vehicle identification */
  vehicleNumber: string;
  
  /** Trailer number for articulated vehicles */
  trailerNumber: string | null;
  
  /** Vehicle type classification */
  type: string;
  
  /** Current status in yard workflow */
  status: string;
  
  /** Administrative hold status */
  isOnHold: boolean;
  
  /** Reason for vehicle hold */
  holdReason: string | null;
  
  /** Operating carrier company */
  carrierName?: string | null;
  
  /** Official license plate */
  licensePlate?: string | null;
  
  /** Vehicle Identification Number */
  vin?: string | null;
  
  /** Weight in kilograms */
  vehicleWeight?: number | null;
  
  /** Dimensions in meters (L×W×H) */
  vehicleDimensions?: { length: number; width: number; height: number } | null;
  
  /** Hazardous materials flag */
  hazardousMaterials?: boolean | null;
  
  /** Temperature control requirement */
  temperatureControlled?: boolean | null;
  
  /** Additional vehicle notes */
  notes?: string | null;
  
  /** Next appointment ID */
  nextAppointmentId: string | null;
  
  /** Start time of next appointment (UTC, ISO 8601 format) */
  nextAppointmentStartUtc: string | null;
  
  /** End time of next appointment (UTC, ISO 8601 format) */
  nextAppointmentEndUtc: string | null;
  
  /** Priority level of next appointment (Low, Normal, High, Critical) */
  nextAppointmentPriority: string | null;
  
  /** Current status of next appointment */
  nextAppointmentStatus: string | null;
  
  /** Current yard section location */
  yardSectionId: string | null;
  
  /** Yard section display name */
  yardSectionName: string | null;
  
  /** Current dock location */
  dockId: string | null;
  
  /** Dock display name */
  dockName: string | null;
  
  /** Assigned driver ID */
  driverId: string | null;

  /** Assigned driver user account ID */
  driverUserId: string | null;
  
  /** Assigned driver name */
  driverName: string | null;
  
  /** Creation timestamp (UTC) */
  createdAtUtc: string;
  
  /** Last update timestamp (UTC) */
  updatedAt: string | null;
};

/**
 * Vehicle assignment data transfer object.
 * 
 * Represents the relationship between vehicles and users (operators, yard jockeys).
 * Tracks assignment history and current status for workforce management.
 * 
 * Assignment Types:
 * - Operator: Handles vehicle processing and documentation
 * - Jockey: Manages vehicle movement within yard
 * 
 * @interface VehicleAssignmentDto
 */
export type VehicleAssignmentDto = {
  /** Unique assignment identifier */
  id: string;
  
  /** Vehicle being assigned */
  vehicleId: string;
  
  /** Assigned user ID */
  userId: string;
  
  /** Assigned username */
  username: string;
  
  /** Assignment role (Operator, Jockey) */
  assignmentRole: string;
  
  /** Assignment active status */
  isActive: boolean;
  
  /** Assignment start timestamp (UTC) */
  assignedAtUtc: string;
  
  /** Assignment end timestamp (UTC) */
  unassignedAtUtc: string | null;
};

export type AssignVehicleRequest = {
  /** User to assign */
  userId: string;
  /** Assignment role */
  assignmentRole: 'Operator' | 'Jockey';
};

export type SetVehicleHoldRequest = {
  /** Hold status */
  isOnHold: boolean;
  /** Hold reason (required when setting hold) */
  holdReason?: string | null;
};

export type UpdateVehicleLocationRequest = {
  /** Target yard section */
  yardSectionId?: string | null;
  /** Target dock */
  dockId?: string | null;
};

export type UpdateVehicleStatusRequest = {
  /** New vehicle status */
  status: string;
};

export type AssignVehicleDriverRequest = {
  /** Driver entity ID */
  driverId: string | null;
};

export type AssignVehicleDriverUserRequest = {
  /** Driver user account ID */
  userId: string | null;
};

export type BulkUpdateVehicleStatusRequest = {
  /** Vehicle IDs to update */
  vehicleIds: string[];
  /** New status for all vehicles */
  status: string;
};

export type BulkUpdateVehicleHoldRequest = {
  /** Vehicle IDs to update */
  vehicleIds: string[];
  /** Hold status for all vehicles */
  isOnHold: boolean;
  /** Hold reason (required when setting hold) */
  holdReason?: string | null;
};

export type CreateVehicleDto = {
  /** Unique vehicle number */
  vehicleNumber: string;
  /** Optional trailer number */
  trailerNumber?: string | null;
  /** Vehicle type */
  type: string;
  /** Optional driver assignment */
  driverId?: string | null;
  /** Carrier company */
  carrierName?: string;
  /** License plate */
  licensePlate?: string;
  /** VIN */
  vin?: string;
  /** Weight in kg */
  vehicleWeight?: number;
  /** Dimensions in meters */
  vehicleDimensions?: { length: number; width: number; height: number };
  /** Hazardous materials flag */
  hazardousMaterials?: boolean;
  /** Temperature control requirement */
  temperatureControlled?: boolean;
  /** Additional notes */
  notes?: string;
};

export type UpdateVehicleDto = Partial<CreateVehicleDto>;

/**
 * List vehicles with optional query filters.
 * @example
 * const vehicles = await getVehicles({ status: 'InYard', take: 50 });
 */
export async function getVehicles(params?: {
  status?: string;
  yardSectionId?: string;
  dockId?: string;
  onHold?: boolean;
  appointmentPriority?: string;
  appointmentFromUtc?: string;
  appointmentToUtc?: string;
  take?: number;
}): Promise<VehicleDto[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.yardSectionId) qs.set('yardSectionId', params.yardSectionId);
  if (params?.dockId) qs.set('dockId', params.dockId);
  if (params?.onHold !== undefined) qs.set('onHold', String(params.onHold));
  if (params?.appointmentPriority) qs.set('appointmentPriority', params.appointmentPriority);
  if (params?.appointmentFromUtc) qs.set('appointmentFromUtc', params.appointmentFromUtc);
  if (params?.appointmentToUtc) qs.set('appointmentToUtc', params.appointmentToUtc);
  if (params?.take) qs.set('take', String(params.take));

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http<VehicleDto[]>(`/api/vehicles${suffix}`);
}

/**
 * Fetch a vehicle by id.
 */
export async function getVehicleById(id: string): Promise<VehicleDto> {
  return http<VehicleDto>(`/api/vehicles/${encodeURIComponent(id)}`);
}

/**
 * List assignments for a vehicle.
 */
export async function getVehicleAssignments(id: string): Promise<VehicleAssignmentDto[]> {
  return http<VehicleAssignmentDto[]>(`/api/vehicles/${encodeURIComponent(id)}/assignments`);
}

/**
 * Assign a user to a vehicle.
 */
export async function assignVehicle(id: string, payload: AssignVehicleRequest): Promise<void> {
  await http<void>(`/api/vehicles/${encodeURIComponent(id)}/assign`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Remove a vehicle assignment.
 */
export async function unassignVehicle(id: string, userId: string): Promise<void> {
  await http<void>(`/api/vehicles/${encodeURIComponent(id)}/unassign?userId=${encodeURIComponent(userId)}`, {
    method: 'POST',
  });
}

/**
 * Place or remove a hold on a vehicle.
 */
export async function setVehicleHold(id: string, payload: SetVehicleHoldRequest): Promise<VehicleDto> {
  return http<VehicleDto>(`/api/vehicles/${encodeURIComponent(id)}/hold`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/**
 * Update the vehicle's location (yard section and/or dock).
 */
export async function updateVehicleLocation(id: string, payload: UpdateVehicleLocationRequest): Promise<VehicleDto> {
  return http<VehicleDto>(`/api/vehicles/${encodeURIComponent(id)}/location`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/**
 * Create a new vehicle record.
 */
export async function createVehicle(payload: CreateVehicleDto): Promise<VehicleDto> {
  return http<VehicleDto>('/api/vehicles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Update a vehicle by id.
 */
export async function updateVehicle(id: string, payload: UpdateVehicleDto): Promise<VehicleDto> {
  return http<VehicleDto>(`/api/vehicles/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * Delete a vehicle by id.
 */
export async function deleteVehicle(id: string): Promise<void> {
  await http<void>(`/api/vehicles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/**
 * Update vehicle status.
 */
export async function updateVehicleStatus(id: string, payload: UpdateVehicleStatusRequest): Promise<VehicleDto> {
  return http<VehicleDto>(`/api/vehicles/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/**
 * Assign/unassign driver entity to vehicle.
 */
export async function updateVehicleDriver(id: string, payload: AssignVehicleDriverRequest): Promise<VehicleDto> {
  return http<VehicleDto>(`/api/vehicles/${encodeURIComponent(id)}/driver`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * Assign/unassign driver user account to vehicle.
 */
export async function updateVehicleDriverUser(id: string, payload: AssignVehicleDriverUserRequest): Promise<VehicleDto> {
  return http<VehicleDto>(`/api/vehicles/${encodeURIComponent(id)}/driver-user`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * Bulk update vehicle status.
 * @example
 * await bulkUpdateVehicleStatus({ vehicleIds: ['id1', 'id2'], status: 'InYard' });
 */
export async function bulkUpdateVehicleStatus(payload: BulkUpdateVehicleStatusRequest): Promise<VehicleDto[]> {
  return http<VehicleDto[]>('/api/vehicles/bulk-status', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Bulk update vehicle holds.
 */
export async function bulkUpdateVehicleHold(payload: BulkUpdateVehicleHoldRequest): Promise<VehicleDto[]> {
  return http<VehicleDto[]>('/api/vehicles/bulk-hold', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Fetch raw audit entries for a vehicle.
 */
export async function getVehicleAudit(id: string, take = 200): Promise<unknown[]> {
  return http<unknown[]>(`/api/vehicles/${encodeURIComponent(id)}/audit?take=${encodeURIComponent(String(take))}`);
}

export type VehicleAuditLogDto = {
  /** Unique audit log identifier */
  id: string;
  
  /** Associated vehicle ID */
  vehicleId: string;
  
  /** User who performed the action */
  actorUserId: string;
  
  /** Role of the performing user */
  actorRole: string;
  
  /** Type of audit event */
  eventType: string;
  
  /** Previous vehicle status */
  fromStatus: string | null;
  
  /** New vehicle status */
  toStatus: string | null;
  
  /** Previous hold status */
  fromIsOnHold: boolean | null;
  
  /** New hold status */
  toIsOnHold: boolean | null;
  
  /** Previous dock location */
  fromDockId: string | null;
  
  /** New dock location */
  toDockId: string | null;
  
  /** Previous yard section */
  fromYardSectionId: string | null;
  
  /** New yard section */
  toYardSectionId: string | null;
  
  /** Additional event details (JSON) */
  detailsJson: string | null;
  
  /** Event timestamp (UTC) */
  occurredAtUtc: string;
};

/**
 * Fetch normalized vehicle timeline for UI rendering.
 */
export async function getVehicleTimeline(id: string, take = 250): Promise<VehicleAuditLogDto[]> {
  return http<VehicleAuditLogDto[]>(`/api/vehicles/${encodeURIComponent(id)}/timeline?take=${encodeURIComponent(String(take))}`);
}
