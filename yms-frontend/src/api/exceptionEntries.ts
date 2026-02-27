import { http } from './http';
import type { AppointmentDto } from './appointments';

// Exception entries API calls (manual gate exceptions linked to appointments)

export type VehicleType = 'ContainerTruck' | 'FlatbedTruck' | 'ReeferTruck' | 'TankerTruck' | 'BoxTruck';

export type CreateExceptionEntryRequestDto = {
  gateName?: string | null;
  vehicleRegistered?: boolean | null;
  vehicleNumber?: string | null;
  vehicleType?: VehicleType | null;
  driverVerified?: boolean | null;
  driverName?: string | null;
  driverMobile?: string | null;
  driverIdProof?: string | null;
  reason: string;
  notes: string;
  scheduledStartUtc?: string | null;
  scheduledEndUtc?: string | null;
  cargoType?: string | null;
};

export type ExceptionEntryDto = {
  id: string;
  appointmentId: string;
  appointmentCode: string;
  createdAtUtc: string;
  createdByUserId: string;
  createdByRole: string;
  gateNameSnapshot?: string | null;
  vehicleRegistered?: boolean | null;
  vehicleNumber?: string | null;
  vehicleType?: VehicleType | null;
  driverVerified?: boolean | null;
  driverName?: string | null;
  driverMobile?: string | null;
  driverIdProof?: string | null;
  reason: string;
  notes: string;
  isClosed: boolean;
  closedAtUtc?: string | null;
  closedByUserId?: string | null;
  closedByRole?: string | null;
  closureOutcome?: string | null;
  convertToPermanent?: boolean | null;
  closureRemarks?: string | null;
};

export type CreateExceptionEntryResponseDto = {
  exceptionEntry: ExceptionEntryDto;
  appointment: AppointmentDto;
};

export async function createExceptionEntry(payload: CreateExceptionEntryRequestDto): Promise<CreateExceptionEntryResponseDto> {
  return http<CreateExceptionEntryResponseDto>('/api/exception-entries', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getExceptionEntryByAppointmentId(appointmentId: string): Promise<ExceptionEntryDto> {
  return http<ExceptionEntryDto>('/api/exception-entries/by-appointment/' + encodeURIComponent(appointmentId));
}
