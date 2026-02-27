using Yms.Core.Enums;

namespace Yms.Core.Dtos.Appointments;

public sealed record CreateAppointmentRequestDto(
    Guid? VehicleId,
    string? GateName,
    DateTime ScheduledStartUtc,
    DateTime ScheduledEndUtc,
    string CargoType,
    AppointmentPriority Priority,
    string? Notes);
