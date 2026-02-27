using Yms.Core.Enums;

namespace Yms.Core.Dtos.ExceptionEntries;

public sealed record ExceptionEntryDto(
    Guid Id,
    Guid AppointmentId,
    string AppointmentCode,
    DateTime CreatedAtUtc,
    Guid CreatedByUserId,
    string CreatedByRole,
    string? GateNameSnapshot,
    bool? VehicleRegistered,
    string? VehicleNumber,
    VehicleType? VehicleType,
    bool? DriverVerified,
    string? DriverName,
    string? DriverMobile,
    string? DriverIdProof,
    string Reason,
    string Notes,
    bool IsClosed,
    DateTime? ClosedAtUtc,
    Guid? ClosedByUserId,
    string? ClosedByRole,
    string? ClosureOutcome,
    bool? ConvertToPermanent,
    string? ClosureRemarks);
