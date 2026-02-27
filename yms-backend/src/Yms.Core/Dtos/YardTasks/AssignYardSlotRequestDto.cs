namespace Yms.Core.Dtos.YardTasks;

public sealed record AssignYardSlotRequestDto(Guid YardSlotId, bool AllowReassign = false);
