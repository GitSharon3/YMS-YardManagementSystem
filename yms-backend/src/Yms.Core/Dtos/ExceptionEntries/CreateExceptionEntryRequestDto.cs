using Yms.Core.Enums;

namespace Yms.Core.Dtos.ExceptionEntries;

public sealed record CreateExceptionEntryRequestDto(
    string? GateName,
    bool? VehicleRegistered,
    string? VehicleNumber,
    VehicleType? VehicleType,
    bool? DriverVerified,
    string? DriverName,
    string? DriverMobile,
    string? DriverIdProof,
    string Reason,
    string Notes,
    DateTime? ScheduledStartUtc,
    DateTime? ScheduledEndUtc,
    string? CargoType);
