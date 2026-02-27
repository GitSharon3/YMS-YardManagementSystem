using Yms.Core.Enums;

namespace Yms.Core.Dtos.GateOperations;

public sealed record GateOperationEventDto(
    Guid Id,
    Guid AppointmentId,
    GateOperationActionType ActionType,
    GateOperationDecision Decision,
    string? Reason,
    string? Notes,
    Guid ActorUserId,
    string ActorRole,
    string GateNameSnapshot,
    DateTime OccurredAtUtc);
