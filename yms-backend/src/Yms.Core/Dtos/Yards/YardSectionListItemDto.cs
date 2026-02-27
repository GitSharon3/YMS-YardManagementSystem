namespace Yms.Core.Dtos.Yards;

public sealed record YardSectionListItemDto(
    Guid Id,
    Guid YardId,
    string YardName,
    string Name,
    int Capacity);
