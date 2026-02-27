using Yms.Core.Enums;

namespace Yms.Core.Dtos.YardTasks;

public sealed record YardTaskTruckDto(
    string AppointmentId,
    string? AppointmentCode,
    string TruckId,
    string DriverName,
    DateTime ScheduledStartUtc,
    DateTime ScheduledEndUtc,
    AppointmentStatus AppointmentStatus,
    Guid? VehicleId,
    string? VehicleStatus,
    Guid? YardSectionId,
    string? YardSectionName,
    Guid? DockId,
    string? DockName,
    bool IsReadyForExit);

public sealed record YardSlotDto(
    Guid Id,
    string Name,
    bool IsOccupied,
    Guid? OccupiedVehicleId,
    string? OccupiedVehicleNumber,
    string? DriverName,
    DateTime? AssignedAtUtc,
    DateTime? LastUpdated);

public sealed record DockSlotDto(
    Guid Id,
    string Name,
    DockStatus Status,
    bool IsOccupied,
    Guid? OccupiedVehicleId,
    string? OccupiedVehicleNumber,
    string? DriverName,
    DateTime? AssignedAtUtc,
    DateTime? LastUpdated);

public sealed record YardTasksOverviewDto(
    Guid YardId,
    string YardName,
    List<YardTaskTruckDto> CheckedInTrucks,
    List<YardSlotDto> YardSlots,
    List<DockSlotDto> Docks,
    int ExitedFromDockTodayCount,
    DateTime GeneratedAtUtc);
