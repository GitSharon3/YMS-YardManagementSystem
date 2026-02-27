namespace Yms.Core.Dtos.YardTasks;

public sealed record AssignDockRequestDto(Guid DockId, bool AllowReassign = false);
