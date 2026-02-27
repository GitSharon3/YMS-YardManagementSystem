using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Yms.Core.Dtos.DockManagement;
using Yms.Core.Entities;
using Yms.Core.Enums;
using Yms.Infrastructure.Data;

namespace Yms.Api.Controllers;

/// <summary>
/// Controller for dock work session management including allocation, status updates, and completion.
/// </summary>
[ApiController]
[Route("api/dock-management")]
[Authorize]
public sealed class DockManagementController : ControllerBase
{
    private readonly YmsDbContext _db;

    public DockManagementController(YmsDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    /// <summary>
    /// Gets dock management overview including active sessions and dock status.
    /// </summary>
    /// <param name="yardId">Optional yard ID filter</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>Dock management overview</returns>
    [HttpGet("overview")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.GateSecurity)}")]
    public async Task<ActionResult<DockManagementOverviewDto>> GetOverview(
        [FromQuery] Guid? yardId = null,
        CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;

        // Auto-complete sessions whose planned end time has passed.
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $@"UPDATE ""DockWorkSessions"" s
                  SET ""CompletedAtUtc"" = COALESCE(s.""CompletedAtUtc"", {nowUtc}),
                      ""Status"" = {(int)DockWorkStatus.Completed},
                      ""IsReadyForExit"" = TRUE,
                      ""UpdatedAt"" = {nowUtc}
                WHERE s.""CompletedAtUtc"" IS NULL
                  AND s.""StartedAtUtc"" IS NOT NULL
                  AND s.""AllocatedMinutes"" IS NOT NULL
                  AND s.""AllocatedMinutes"" > 0
                  AND s.""Status"" <> {(int)DockWorkStatus.Completed}
                  AND (s.""StartedAtUtc"" + (s.""AllocatedMinutes""::text || ' minutes')::interval) <= {nowUtc}",
            cancellationToken);

        // Self-heal: release occupied docks with no vehicle.
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $@"UPDATE ""Docks"" d
               SET ""Status"" = {(int)DockStatus.Available},
                   ""UpdatedAt"" = {nowUtc}
             WHERE d.""Status"" = {(int)DockStatus.Occupied}
               AND NOT EXISTS (SELECT 1 FROM ""Vehicles"" v WHERE v.""DockId"" = d.""Id"")",
            cancellationToken);

        Guid? effectiveYardId = yardId;
        if (!effectiveYardId.HasValue)
        {
            effectiveYardId = await _db.Yards
                .AsNoTracking()
                .Where(y => y.Name.ToLower() == "main yard")
                .Select(y => (Guid?)y.Id)
                .FirstOrDefaultAsync(cancellationToken);

            effectiveYardId ??= await _db.Yards
                .AsNoTracking()
                .OrderBy(y => y.Name)
                .Select(y => (Guid?)y.Id)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var docksQuery = _db.Docks.AsNoTracking().AsQueryable();
        if (effectiveYardId.HasValue) docksQuery = docksQuery.Where(d => d.YardId == effectiveYardId.Value);

        var docks = await docksQuery
            .OrderBy(d => d.Name)
            .Take(10)
            .Select(d => new { d.Id, d.Name, d.Status })
            .ToListAsync(cancellationToken);

        var dockIds = docks.Select(d => d.Id).ToList();

        var vehiclesAtDock = await _db.Vehicles
            .AsNoTracking()
            .Include(v => v.Driver)
            .Where(v => v.DockId.HasValue && dockIds.Contains(v.DockId.Value))
            .Select(v => new
            {
                v.Id,
                v.VehicleNumber,
                v.DockId,
                DriverName = v.Driver != null ? (v.Driver.FirstName + " " + v.Driver.LastName).Trim() : null
            })
            .ToListAsync(cancellationToken);

        var vehicleByDockId = vehiclesAtDock
            .Where(v => v.DockId.HasValue)
            .GroupBy(v => v.DockId!.Value)
            .ToDictionary(g => g.Key, g => g.First());

        var vehicleIds = vehiclesAtDock.Select(v => v.Id).ToList();

        var sessions = await _db.DockWorkSessions
            .AsNoTracking()
            .Where(s => vehicleIds.Contains(s.VehicleId) && dockIds.Contains(s.DockId))
            .ToListAsync(cancellationToken);

        var sessionByDockVehicle = sessions
            .GroupBy(s => (s.DockId, s.VehicleId))
            .ToDictionary(
                g => g.Key,
                g => g
                    .OrderByDescending(x => x.Status != DockWorkStatus.Completed)
                    .ThenByDescending(x => x.CreatedAtUtc)
                    .First());

        DockWorkSessionDto MapSession(DockWorkSession s)
        {
            DateTime? plannedEndUtc = null;
            int? remaining = null;

            if (s.StartedAtUtc.HasValue && s.AllocatedMinutes.HasValue && s.AllocatedMinutes.Value > 0)
            {
                plannedEndUtc = s.StartedAtUtc.Value.AddMinutes(s.AllocatedMinutes.Value);
                var diff = plannedEndUtc.Value - nowUtc;
                remaining = (int)Math.Ceiling(diff.TotalMinutes);
                if (remaining < 0) remaining = 0;
            }

            return new DockWorkSessionDto(
                s.Id,
                s.DockId,
                s.VehicleId,
                s.Status,
                s.IsReadyForExit,
                s.AllocatedMinutes,
                s.StartedAtUtc,
                s.CompletedAtUtc,
                plannedEndUtc,
                remaining);
        }

        var dockDtos = docks.Select(d =>
        {
            var occupied = vehicleByDockId.TryGetValue(d.Id, out var v) ? v : null;
            var effectiveStatus = d.Status;
            if (effectiveStatus == DockStatus.Occupied && occupied is null)
            {
                effectiveStatus = DockStatus.Available;
            }

            DockWorkSessionDto? sessionDto = null;
            if (occupied != null)
            {
                if (sessionByDockVehicle.TryGetValue((d.Id, occupied.Id), out var s))
                {
                    sessionDto = MapSession(s);
                }
            }

            return new DockBoardDockDto(
                d.Id,
                d.Name,
                effectiveStatus,
                occupied != null,
                occupied?.Id,
                occupied?.VehicleNumber,
                occupied?.DriverName,
                sessionDto);
        }).ToList();

        var totalDocks = dockDtos.Count;
        var occupiedDocks = dockDtos.Count(x => x.IsOccupied);
        var availableDocks = dockDtos.Count(x => x.DockStatus == DockStatus.Available && !x.IsOccupied);
        var readyForDockExit = dockDtos.Count(x => x.Session != null && x.Session.IsReadyForExit && x.Session.Status == DockWorkStatus.Completed);

        var utilization = totalDocks <= 0
            ? 0
            : Math.Round((double)occupiedDocks / totalDocks * 100, 1);

        var kpis = new DockManagementKpisDto(
            totalDocks,
            availableDocks,
            occupiedDocks,
            readyForDockExit,
            utilization);

        return Ok(new DockManagementOverviewDto(kpis, dockDtos, nowUtc));
    }

    public sealed record AllocateDockTimeRequestDto(int Minutes);

    [HttpPost("docks/{dockId:guid}/vehicles/{vehicleId:guid}/allocate")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult<DockWorkSessionDto>> Allocate(
        Guid dockId,
        Guid vehicleId,
        [FromBody] AllocateDockTimeRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (request.Minutes <= 0 || request.Minutes > 24 * 60)
        {
            return BadRequest(new { message = "Minutes must be between 1 and 1440." });
        }

        var nowUtc = DateTime.UtcNow;

        var vehicle = await _db.Vehicles.FirstOrDefaultAsync(v => v.Id == vehicleId, cancellationToken);
        if (vehicle is null) return NotFound(new { message = "Vehicle not found." });
        if (vehicle.DockId != dockId) return BadRequest(new { message = "Vehicle is not currently assigned to this dock." });

        var dock = await _db.Docks.FirstOrDefaultAsync(d => d.Id == dockId, cancellationToken);
        if (dock is null) return NotFound(new { message = "Dock not found." });

        var session = await _db.DockWorkSessions
            .OrderByDescending(x => x.CreatedAtUtc)
            .FirstOrDefaultAsync(x => x.DockId == dockId && x.VehicleId == vehicleId && x.CompletedAtUtc == null, cancellationToken);

        if (session is null)
        {
            session = new DockWorkSession
            {
                Id = Guid.NewGuid(),
                DockId = dockId,
                VehicleId = vehicleId,
                AllocatedMinutes = request.Minutes,
                Status = DockWorkStatus.NotStarted,
                IsReadyForExit = false,
                CreatedAtUtc = nowUtc
            };
            _db.DockWorkSessions.Add(session);
        }
        else
        {
            session.AllocatedMinutes = request.Minutes;
            session.UpdatedAt = nowUtc;
        }

        await _db.SaveChangesAsync(cancellationToken);

        var plannedEnd = session.StartedAtUtc.HasValue && session.AllocatedMinutes.HasValue
            ? session.StartedAtUtc.Value.AddMinutes(session.AllocatedMinutes.Value)
            : (DateTime?)null;

        return Ok(new DockWorkSessionDto(
            session.Id,
            session.DockId,
            session.VehicleId,
            session.Status,
            session.IsReadyForExit,
            session.AllocatedMinutes,
            session.StartedAtUtc,
            session.CompletedAtUtc,
            plannedEnd,
            null));
    }

    [HttpPost("sessions/{sessionId:guid}/deallocate")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> Deallocate(Guid sessionId, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var session = await _db.DockWorkSessions.FirstOrDefaultAsync(x => x.Id == sessionId, cancellationToken);
        if (session is null) return NotFound();

        session.AllocatedMinutes = null;
        session.StartedAtUtc = null;
        session.CompletedAtUtc = null;
        session.Status = DockWorkStatus.NotStarted;
        session.IsReadyForExit = false;
        session.UpdatedAt = nowUtc;

        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("sessions/{sessionId:guid}/start")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> Start(Guid sessionId, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var session = await _db.DockWorkSessions.FirstOrDefaultAsync(x => x.Id == sessionId, cancellationToken);
        if (session is null) return NotFound();

        if (!session.AllocatedMinutes.HasValue || session.AllocatedMinutes.Value <= 0)
        {
            return BadRequest(new { message = "Allocate time before starting." });
        }

        if (session.Status == DockWorkStatus.Completed)
        {
            return BadRequest(new { message = "Session is already completed." });
        }

        session.StartedAtUtc ??= nowUtc;
        session.Status = DockWorkStatus.InProgress;
        session.UpdatedAt = nowUtc;

        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    [HttpPost("sessions/{sessionId:guid}/complete")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> Complete(Guid sessionId, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var session = await _db.DockWorkSessions.FirstOrDefaultAsync(x => x.Id == sessionId, cancellationToken);
        if (session is null) return NotFound();

        session.CompletedAtUtc ??= nowUtc;
        session.Status = DockWorkStatus.Completed;
        session.IsReadyForExit = true;
        session.UpdatedAt = nowUtc;

        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    public sealed record ReadyForExitRequestDto(bool IsReady);

    [HttpPost("sessions/{sessionId:guid}/ready-for-exit")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> SetReadyForExit(Guid sessionId, [FromBody] ReadyForExitRequestDto request, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var session = await _db.DockWorkSessions.FirstOrDefaultAsync(x => x.Id == sessionId, cancellationToken);
        if (session is null) return NotFound();

        if (session.Status != DockWorkStatus.Completed)
        {
            return BadRequest(new { message = "Only completed sessions can be marked Ready for Dock Exit." });
        }

        session.IsReadyForExit = request.IsReady;
        session.UpdatedAt = nowUtc;
        await _db.SaveChangesAsync(cancellationToken);

        return NoContent();
    }

    [HttpPost("vehicles/{vehicleId:guid}/dock-exit")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> DockExit(Guid vehicleId, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var (actorUserId, actorRole) = (GetActorUserId(), User.FindFirstValue(ClaimTypes.Role) ?? string.Empty);

        var vehicle = await _db.Vehicles.FirstOrDefaultAsync(v => v.Id == vehicleId, cancellationToken);
        if (vehicle is null) return NotFound();
        if (vehicle.IsOnHold) return BadRequest(new { message = "Vehicle is on hold. Release hold before moving." });
        if (!vehicle.DockId.HasValue) return BadRequest(new { message = "Vehicle is not currently at a dock." });

        var session = await _db.DockWorkSessions
            .OrderByDescending(x => x.CreatedAtUtc)
            .FirstOrDefaultAsync(x => x.VehicleId == vehicleId && x.DockId == vehicle.DockId.Value, cancellationToken);

        if (session is null || session.Status != DockWorkStatus.Completed || !session.IsReadyForExit)
        {
            return BadRequest(new { message = "This vehicle is not marked Ready for Dock Exit." });
        }

        var fromDockId = vehicle.DockId;
        var fromYardSectionId = vehicle.YardSectionId;
        var fromStatus = vehicle.Status;

        if (fromDockId.HasValue)
        {
            var dock = await _db.Docks.FirstOrDefaultAsync(d => d.Id == fromDockId.Value, cancellationToken);
            if (dock != null)
            {
                dock.Status = DockStatus.Available;
                dock.UpdatedAt = nowUtc;
            }
        }

        vehicle.DockId = null;
        vehicle.YardSectionId = null;
        vehicle.Status = VehicleStatus.Departed;
        vehicle.UpdatedAt = nowUtc;

        var appt = await _db.Appointments
            .FirstOrDefaultAsync(a => a.VehicleId == vehicle.Id && a.Status == AppointmentStatus.CheckedIn, cancellationToken);

        if (appt != null)
        {
            appt.Status = AppointmentStatus.Completed;
            appt.UpdatedAt = nowUtc;

            _db.AppointmentHistoryItems.Add(new AppointmentHistoryItem
            {
                Id = Guid.NewGuid(),
                AppointmentId = appt.Id,
                Status = AppointmentStatus.Completed,
                AtUtc = nowUtc,
                Note = "Dock Completed",
                CreatedAtUtc = nowUtc
            });
        }

        session.CompletedAtUtc ??= nowUtc;
        session.Status = DockWorkStatus.Completed;
        session.IsReadyForExit = false;
        session.UpdatedAt = nowUtc;

        _db.VehicleAuditLogs.Add(new VehicleAuditLog
        {
            Id = Guid.NewGuid(),
            VehicleId = vehicle.Id,
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            EventType = "Yard:DockToExit",
            FromDockId = fromDockId,
            ToDockId = vehicle.DockId,
            FromYardSectionId = fromYardSectionId,
            ToYardSectionId = vehicle.YardSectionId,
            FromStatus = fromStatus,
            ToStatus = vehicle.Status,
            OccurredAtUtc = nowUtc,
            CreatedAtUtc = nowUtc
        });

        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private Guid GetActorUserId()
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        _ = Guid.TryParse(sub, out var id);
        return id;
    }
}
