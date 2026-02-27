namespace Yms.Core.Dtos.ExceptionEntries;

public sealed record CloseExceptionEntryRequestDto(
    string ClosureOutcome,
    bool? ConvertToPermanent,
    string? ClosureRemarks);
