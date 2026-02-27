import { http } from './http';
import type { AppointmentDto } from './appointments';

// Gate operations API calls (check-in/check-out decisions and events)

export type GateOperationDecision = 'Approved' | 'Denied';

export type GateOperationActionType = 'CheckIn' | 'CheckOut';

export type GateOperationEventDto = {
  id: string;
  appointmentId: string;
  actionType: GateOperationActionType;
  decision: GateOperationDecision;
  reason?: string | null;
  notes?: string | null;
  actorUserId: string;
  actorRole: string;
  gateNameSnapshot: string;
  occurredAtUtc: string;
};

export type SubmitGateDecisionRequestDto = {
  decision: GateOperationDecision;
  reason?: string | null;
  notes?: string | null;
};

export async function submitGateCheckIn(appointmentId: string, payload: SubmitGateDecisionRequestDto): Promise<AppointmentDto> {
  return http<AppointmentDto>('/api/gate-operations/' + encodeURIComponent(appointmentId) + '/check-in', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitGateCheckOut(appointmentId: string, payload: SubmitGateDecisionRequestDto): Promise<AppointmentDto> {
  return http<AppointmentDto>('/api/gate-operations/' + encodeURIComponent(appointmentId) + '/check-out', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getGateOperationEvents(appointmentId: string): Promise<GateOperationEventDto[]> {
  return http<GateOperationEventDto[]>(
    '/api/gate-operations/' + encodeURIComponent(appointmentId) + '/events',
  );
}

export async function getReadyForGateCheckOut(take = 100): Promise<AppointmentDto[]> {
  return http<AppointmentDto[]>(`/api/gate-operations/ready-for-checkout?take=${encodeURIComponent(String(take))}`);
}
