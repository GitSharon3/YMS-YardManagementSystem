using Yms.Core.Enums;

namespace Yms.Core.Dtos.Appointments;

public sealed record UpdateAppointmentRequestDto(
    Guid? VehicleId,
    string? GateName,
    DateTime? ScheduledStartUtc,
    DateTime? ScheduledEndUtc,
    string? CargoType,
    AppointmentPriority? Priority,
    AppointmentStatus? Status,
    string? Notes,
    string? ActionNote);
