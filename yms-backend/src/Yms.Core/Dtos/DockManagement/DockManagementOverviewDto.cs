using Yms.Core.Enums;

namespace Yms.Core.Dtos.DockManagement;

public sealed record DockManagementKpisDto(
    int TotalDocks,
    int AvailableDocks,
    int OccupiedDocks,
    int ReadyForDockExitCount,
    double DockUtilizationPercent);

public sealed record DockWorkSessionDto(
    Guid Id,
    Guid DockId,
    Guid VehicleId,
    DockWorkStatus Status,
    bool IsReadyForExit,
    int? AllocatedMinutes,
    DateTime? StartedAtUtc,
    DateTime? CompletedAtUtc,
    DateTime? PlannedEndUtc,
    int? RemainingMinutes);

public sealed record DockBoardDockDto(
    Guid DockId,
    string DockName,
    DockStatus DockStatus,
    bool IsOccupied,
    Guid? VehicleId,
    string? VehicleNumber,
    string? DriverName,
    DockWorkSessionDto? Session);

public sealed record DockManagementOverviewDto(
    DockManagementKpisDto Kpis,
    List<DockBoardDockDto> Docks,
    DateTime GeneratedAtUtc);
