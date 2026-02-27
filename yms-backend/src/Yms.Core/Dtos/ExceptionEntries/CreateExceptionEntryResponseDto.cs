using Yms.Core.Dtos.Appointments;

namespace Yms.Core.Dtos.ExceptionEntries;

public sealed record CreateExceptionEntryResponseDto(
    ExceptionEntryDto ExceptionEntry,
    AppointmentDto Appointment);
