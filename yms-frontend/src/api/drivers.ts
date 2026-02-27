import { http } from './http';

// Drivers API calls (list/create drivers)

export type DriverDto = {
  /** Unique driver identifier */
  id: string;
  
  /** Driver first name */
  firstName: string;
  
  /** Driver last name */
  lastName: string;
  
  /** Driver license number */
  licenseNumber: string;
  
  /** Contact phone number */
  phone: string;
  
  /** Driver email address */
  email: string;
  
  /** Associated carrier ID */
  carrierId: string | null;
  
  /** Driver active status */
  isActive: boolean;
  
  /** Creation timestamp (UTC) */
  createdAtUtc: string;
  
  /** Last update timestamp (UTC) */
  updatedAtUtc: string | null;
};

export type CreateDriverDto = {
  /** Driver first name */
  firstName: string;
  
  /** Driver last name */
  lastName: string;
  
  /** Driver license number */
  licenseNumber: string;
  
  /** License expiration date */
  licenseExpiry: string;
  
  /** Contact phone number */
  phone: string;
  
  /** Driver email address */
  email: string;
  
  /** Associated carrier ID */
  carrierId: string;
  
  /** Emergency contact information */
  emergencyContact?: { name: string; phone: string; relationship: string };
};

/**
 * List drivers with optional search and status filters.
 * @example
 * const drivers = await getDrivers({ search: 'John', isActive: true, take: 50 });
 */
export async function getDrivers(params?: { search?: string; isActive?: boolean; take?: number }): Promise<DriverDto[]> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.isActive !== undefined) qs.set('isActive', String(params.isActive));
  if (params?.take) qs.set('take', String(params.take));

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http<DriverDto[]>(`/api/drivers${suffix}`);
}

/**
 * Create a new driver record.
 */
export async function createDriver(payload: CreateDriverDto): Promise<DriverDto> {
  return http<DriverDto>('/api/drivers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
