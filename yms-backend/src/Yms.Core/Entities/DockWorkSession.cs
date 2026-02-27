using Yms.Core.Common;
using Yms.Core.Enums;

namespace Yms.Core.Entities;

public sealed class DockWorkSession : EntityBase
{
    public Guid DockId { get; set; }
    public Dock? Dock { get; set; }

    public Guid VehicleId { get; set; }
    public Vehicle? Vehicle { get; set; }

    public int? AllocatedMinutes { get; set; }

    public DateTime? StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }

    public bool IsReadyForExit { get; set; }

    public DockWorkStatus Status { get; set; } = DockWorkStatus.NotStarted;
}
