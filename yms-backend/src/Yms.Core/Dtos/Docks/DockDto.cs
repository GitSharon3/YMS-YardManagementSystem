namespace Yms.Core.Dtos.Docks;

using Yms.Core.Enums;

public sealed record DockDto(
    Guid Id,
    Guid YardId,
    string Name,
    DockStatus Status,
    DateTime CreatedAtUtc);
