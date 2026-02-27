using Yms.Core.Common;
using Yms.Core.Enums;

namespace Yms.Core.Entities;

public sealed class GateOperationEvent : EntityBase
{
    public Guid AppointmentId { get; set; }
    public Appointment? Appointment { get; set; }

    public GateOperationActionType ActionType { get; set; }
    public GateOperationDecision Decision { get; set; }

    public string? Reason { get; set; }
    public string? Notes { get; set; }

    public Guid ActorUserId { get; set; }
    public string ActorRole { get; set; } = string.Empty;

    public string GateNameSnapshot { get; set; } = string.Empty;

    public DateTime OccurredAtUtc { get; set; }
}
