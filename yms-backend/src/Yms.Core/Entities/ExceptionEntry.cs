using Yms.Core.Common;
using Yms.Core.Enums;

namespace Yms.Core.Entities;

public sealed class ExceptionEntry : EntityBase
{
    public Guid AppointmentId { get; set; }
    public Appointment? Appointment { get; set; }

    public Guid CreatedByUserId { get; set; }
    public string CreatedByRole { get; set; } = string.Empty;

    public string? GateNameSnapshot { get; set; }

    public bool? VehicleRegistered { get; set; }
    public string? VehicleNumber { get; set; }
    public VehicleType? VehicleType { get; set; }

    public bool? DriverVerified { get; set; }
    public string? DriverName { get; set; }
    public string? DriverMobile { get; set; }
    public string? DriverIdProof { get; set; }

    public string Reason { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;

    public bool IsClosed { get; set; }
    public DateTime? ClosedAtUtc { get; set; }
    public Guid? ClosedByUserId { get; set; }
    public string? ClosedByRole { get; set; }
    public string? ClosureOutcome { get; set; }
    public bool? ConvertToPermanent { get; set; }
    public string? ClosureRemarks { get; set; }
}
