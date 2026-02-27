using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Yms.Core.Dtos.Yards;
using Yms.Core.Dtos.YardTasks;
using Yms.Core.Entities;
using Yms.Core.Enums;
using Yms.Core.Interfaces;
using Yms.Infrastructure.Data;

namespace Yms.Api.Controllers;

/// Controller for yard task operations (vehicle movement & overview)
[ApiController]
[Route("api/yard-tasks")]
[Authorize]
public sealed class YardTasksController : ControllerBase
{
    private readonly YmsDbContext _db;
    public YardTasksController(YmsDbContext db) => _db = db ?? throw new ArgumentNullException(nameof(db));

    /// Returns yard overview (checked-in, slots, docks, etc.)
    [HttpGet("overview")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.Driver)}")]
    public async Task<ActionResult<YardTasksOverviewDto>> GetOverview(CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;

        // Fix invalid dock/yard assignments for departed vehicles
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $@"UPDATE ""Vehicles"" SET ""DockId""=NULL,""YardSectionId""=NULL,""UpdatedAt""={nowUtc}
               WHERE ""Status""={(int)VehicleStatus.Departed}
               AND (""DockId"" IS NOT NULL OR ""YardSectionId"" IS NOT NULL)",
            cancellationToken);

        // Fix dock status if no vehicle exists
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $@"UPDATE ""Docks"" d SET ""Status""={(int)DockStatus.Available},""UpdatedAt""={nowUtc}
               WHERE d.""Status""={(int)DockStatus.Occupied}
               AND NOT EXISTS (SELECT 1 FROM ""Vehicles"" v WHERE v.""DockId""=d.""Id"")",
            cancellationToken);

        // Get main yard (default yard)
        var yard = await _db.Yards.AsNoTracking()
            .OrderByDescending(x => x.Name.ToLower() == "main yard")
            .ThenBy(x => x.Name)
            .FirstOrDefaultAsync(cancellationToken);
        if (yard is null) return NotFound(new { message = "No yard found. Ensure Main Yard is seeded." });

        // Get daily stats
        var todayStartUtc = nowUtc.Date;
        var exitedFromDockTodayCount = await _db.VehicleAuditLogs
            .AsNoTracking()
            .Where(x => x.EventType == "Yard:DockToExit" && x.OccurredAtUtc >= todayStartUtc)
            .CountAsync(cancellationToken);

        // Load yard slots & docks
        var yardSlots = await _db.YardSections.AsNoTracking()
            .Where(x => x.YardId == yard.Id && x.Capacity == 1)
            .OrderBy(x => x.Name).Take(30)
            .Select(x => new { x.Id, x.Name }).ToListAsync(cancellationToken);

        var docks = await _db.Docks.AsNoTracking()
            .Where(x => x.YardId == yard.Id)
            .OrderBy(x => x.Name).Take(10)
            .Select(x => new { x.Id, x.Name, x.Status }).ToListAsync(cancellationToken);

        // Vehicles occupying slots/docks (excluding departed) - include driver info
        var vehicles = await _db.Vehicles.AsNoTracking()
            .Include(v => v.Driver)
            .Where(v => (v.YardSectionId != null || v.DockId != null) && v.Status != VehicleStatus.Departed)
            .Select(v => new { v.Id, v.VehicleNumber, v.YardSectionId, v.DockId, v.Driver, v.UpdatedAt, v.CreatedAtUtc })
            .ToListAsync(cancellationToken);

        var occupiedBySlot = vehicles.Where(v => v.YardSectionId.HasValue)
            .GroupBy(v => v.YardSectionId!.Value)
            .ToDictionary(g => g.Key, g => g.First());

        var occupiedByDock = vehicles.Where(v => v.DockId.HasValue)
            .GroupBy(v => v.DockId!.Value)
            .ToDictionary(g => g.Key, g => g.First());

        // Load checked-in appointments only (not departed)
        var checkedIn = await _db.Appointments.AsNoTracking()
            .Include(a => a.Vehicle).ThenInclude(v => v!.Driver)
            .Include(a => a.Vehicle).ThenInclude(v => v!.Dock)
            .Include(a => a.Vehicle).ThenInclude(v => v!.YardSection)
            .Where(a => a.Status == AppointmentStatus.CheckedIn && (a.Vehicle == null || a.Vehicle.Status != VehicleStatus.Departed))
            .OrderByDescending(a => a.ScheduledStartUtc)
            .ToListAsync(cancellationToken);

        var checkedInIds = checkedIn.Select(a => a.Id).ToList();

        // Fetch exceptions related to checked-in
        var exceptionSnapshotByAppt = await _db.ExceptionEntries.AsNoTracking()
            .Where(x => checkedInIds.Contains(x.AppointmentId))
            .Select(x => new { x.AppointmentId, x.VehicleNumber, x.DriverName })
            .ToListAsync(cancellationToken);
        var exceptionMap = exceptionSnapshotByAppt
            .GroupBy(x => x.AppointmentId)
            .ToDictionary(g => g.Key, g => g.First());

        // Keep only valid appointments (must have vehicle or valid exception)
        checkedIn = checkedIn.Where(a =>
            a.VehicleId.HasValue ||
            (exceptionMap.TryGetValue(a.Id, out var exc) && !string.IsNullOrWhiteSpace(exc.VehicleNumber))
        ).ToList();

        // Avoid duplicates (same vehicle with multiple checked-ins)
        checkedIn = checkedIn.GroupBy(a => a.VehicleId.HasValue ? a.VehicleId.Value.ToString() : a.Id.ToString())
            .Select(g => g.OrderByDescending(x => x.ScheduledStartUtc).ThenByDescending(x => x.ScheduledEndUtc).First())
            .ToList();

        // Get vehicle IDs for dock session lookup
        var vehicleIds = checkedIn.Where(a => a.VehicleId.HasValue).Select(a => a.VehicleId!.Value).ToList();
        
        // Fetch dock work sessions for ready-for-exit status
        var dockSessions = await _db.DockWorkSessions.AsNoTracking()
            .Where(s => vehicleIds.Contains(s.VehicleId) && s.Status == DockWorkStatus.Completed && s.IsReadyForExit)
            .Select(s => new { s.VehicleId, s.DockId, s.IsReadyForExit })
            .ToListAsync(cancellationToken);
        
        var readyForExitMap = dockSessions
            .GroupBy(s => s.VehicleId)
            .ToDictionary(g => g.Key, g => g.First());

        // Build DTOs for frontend
        var checkedInDtos = checkedIn.Select(a =>
        {
            var exc = exceptionMap.ContainsKey(a.Id) ? exceptionMap[a.Id] : null;
            var truckId = a.Vehicle != null ? a.Vehicle.VehicleNumber :
                (!string.IsNullOrWhiteSpace(exc?.VehicleNumber) ? exc!.VehicleNumber! : "Unassigned");
            var driverName = a.Vehicle?.Driver?.FullName ?? exc?.DriverName ?? "Unassigned";
            var isReadyForExit = a.VehicleId.HasValue && readyForExitMap.ContainsKey(a.VehicleId.Value);

            return new YardTaskTruckDto(
                a.Id.ToString(), a.Code, truckId, driverName,
                a.ScheduledStartUtc, a.ScheduledEndUtc, a.Status,
                a.VehicleId, a.Vehicle?.Status.ToString(),
                a.Vehicle?.YardSectionId, a.Vehicle?.YardSection?.Name,
                a.Vehicle?.DockId, a.Vehicle?.Dock?.Name,
                isReadyForExit);
        }).ToList();

        // Map yard slots and docks to display occupied/free with driver info
        var yardSlotDtos = yardSlots.Select(s =>
        {
            var occupied = occupiedBySlot.TryGetValue(s.Id, out var v) ? v : null;
            return new YardSlotDto(
                s.Id, s.Name, occupied != null, occupied?.Id, occupied?.VehicleNumber,
                occupied?.Driver?.FullName, occupied?.UpdatedAt, occupied?.UpdatedAt);
        }).ToList();

        var dockDtos = docks.Select(d =>
        {
            var occupied = occupiedByDock.TryGetValue(d.Id, out var v) ? v : null;
            var effectiveStatus = (d.Status == DockStatus.Occupied && occupied == null)
                ? DockStatus.Available : d.Status;
            return new DockSlotDto(
                d.Id, d.Name, effectiveStatus, occupied != null, occupied?.Id, occupied?.VehicleNumber,
                occupied?.Driver?.FullName, occupied?.UpdatedAt, occupied?.UpdatedAt);
        }).ToList();

        // Return final overview data
        return Ok(new YardTasksOverviewDto(
            yard.Id, yard.Name, checkedInDtos, yardSlotDtos, dockDtos,
            exitedFromDockTodayCount, DateTime.UtcNow));
    }

    /// Move appointment from gate to yard slot
    [HttpPost("appointments/{appointmentId:guid}/move-to-yard-slot")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> MoveGateToYardSlot(Guid appointmentId, [FromBody] AssignYardSlotRequestDto request, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var (actorUserId, actorRole) = (GetActorUserId(), User.FindFirstValue(ClaimTypes.Role) ?? string.Empty);

        // Load appointment with vehicle
        var appt = await _db.Appointments.Include(a => a.Vehicle)
            .FirstOrDefaultAsync(a => a.Id == appointmentId, cancellationToken);
        if (appt is null) return NotFound();
        if (appt.Status != AppointmentStatus.CheckedIn)
            return BadRequest(new { message = "Only CheckedIn appointments can be moved to a yard slot." });

        // Check duplicate checked-ins for same vehicle
        if (appt.VehicleId.HasValue)
        {
            var duplicate = await _db.Appointments.AsNoTracking()
                .AnyAsync(a => a.VehicleId == appt.VehicleId.Value && a.Id != appt.Id && a.Status == AppointmentStatus.CheckedIn, cancellationToken);
            if (duplicate)
                return Conflict(new { message = "Duplicate active CheckedIn appointments found for this vehicle." });
        }

        // Create vehicle if missing via exception entry
        if (!appt.VehicleId.HasValue)
        {
            var exc = await _db.ExceptionEntries.FirstOrDefaultAsync(x => x.AppointmentId == appt.Id, cancellationToken);
            var excNum = exc?.VehicleNumber?.Trim().ToLowerInvariant();
            if (!string.IsNullOrWhiteSpace(excNum))
            {
                var vehicle = await _db.Vehicles.FirstOrDefaultAsync(v => v.VehicleNumber.ToLower() == excNum, cancellationToken);
                if (vehicle == null)
                {
                    Guid? driverId = null;
                    if (!string.IsNullOrWhiteSpace(exc?.DriverName))
                    {
                        var parts = exc.DriverName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                        var driver = new Driver
                        {
                            Id = Guid.NewGuid(),
                            FirstName = parts.First(),
                            LastName = string.Join(' ', parts.Skip(1)),
                            Phone = exc?.DriverMobile,
                            CreatedAtUtc = nowUtc
                        };
                        _db.Drivers.Add(driver);
                        driverId = driver.Id;
                    }

                    vehicle = new Vehicle
                    {
                        Id = Guid.NewGuid(),
                        VehicleNumber = exc!.VehicleNumber!.Trim(),
                        Type = exc?.VehicleType ?? VehicleType.ContainerTruck,
                        IsTemporary = true,
                        Status = VehicleStatus.GateCheckIn,
                        DriverId = driverId,
                        CreatedAtUtc = nowUtc
                    };
                    _db.Vehicles.Add(vehicle);
                }
                appt.VehicleId = vehicle.Id;
                appt.UpdatedAt = nowUtc;
                await _db.SaveChangesAsync(cancellationToken);
            }
            if (!appt.VehicleId.HasValue)
                return BadRequest(new { message = "Appointment has no vehicle assigned." });
        }

        // Validate vehicle and slot
        var vehicleEntity = await _db.Vehicles.FirstOrDefaultAsync(v => v.Id == appt.VehicleId.Value, cancellationToken);
        if (vehicleEntity is null) return BadRequest(new { message = "Vehicle not found." });
        if (vehicleEntity.IsOnHold) return BadRequest(new { message = "Vehicle is on hold." });

        // Yard Tasks rule: once a location is assigned, it cannot be changed from this page.
        // Yard Inspection can override by sending AllowReassign = true.
        if (!request.AllowReassign && (vehicleEntity.YardSectionId.HasValue || vehicleEntity.DockId.HasValue))
            return Conflict(new { message = "Location already assigned. Use Yard Inspection to update location." });

        var slot = await _db.YardSections.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.YardSlotId, cancellationToken);
        if (slot is null || slot.Capacity != 1)
            return BadRequest(new { message = "Invalid yard slot." });

        var occupied = await _db.Vehicles.AsNoTracking().AnyAsync(v => v.YardSectionId == slot.Id, cancellationToken);
        if (occupied) return Conflict(new { message = "Yard slot already occupied." });

        // Release dock if vehicle came from one
        if (vehicleEntity.DockId.HasValue)
        {
            var prevDock = await _db.Docks.FirstOrDefaultAsync(d => d.Id == vehicleEntity.DockId.Value, cancellationToken);
            if (prevDock != null)
            {
                prevDock.Status = DockStatus.Available;
                prevDock.UpdatedAt = nowUtc;
            }
        }

        // Move vehicle to yard slot
        vehicleEntity.YardSectionId = slot.Id;
        vehicleEntity.DockId = null;
        vehicleEntity.Status = VehicleStatus.InYard;
        vehicleEntity.UpdatedAt = nowUtc;

        // Log action
        _db.VehicleAuditLogs.Add(new VehicleAuditLog
        {
            Id = Guid.NewGuid(),
            VehicleId = vehicleEntity.Id,
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            EventType = "Yard:GateToYardSlot",
            ToYardSectionId = slot.Id,
            ToStatus = vehicleEntity.Status,
            OccurredAtUtc = nowUtc,
            CreatedAtUtc = nowUtc
        });

        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    /// Move vehicle from yard slot to dock
    [HttpPost("vehicles/{vehicleId:guid}/move-to-dock")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> MoveYardSlotToDock(Guid vehicleId, [FromBody] AssignDockRequestDto request, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var (actorUserId, actorRole) = (GetActorUserId(), User.FindFirstValue(ClaimTypes.Role) ?? string.Empty);

        var vehicle = await _db.Vehicles.FirstOrDefaultAsync(v => v.Id == vehicleId, cancellationToken);
        if (vehicle is null) return NotFound();
        if (vehicle.IsOnHold) return BadRequest(new { message = "Vehicle is on hold." });

        // Yard Tasks rule: if dock is already assigned, it cannot be changed from Yard Tasks.
        // Yard Inspection can override by sending AllowReassign = true.
        if (!request.AllowReassign && vehicle.DockId.HasValue)
            return Conflict(new { message = "Dock already assigned. Use Yard Inspection to update location." });
        // Allow dock assignment if vehicle is in yard slot OR already at a dock (for Yard Inspection updates)
        if (!vehicle.YardSectionId.HasValue && !vehicle.DockId.HasValue)
            return BadRequest(new { message = "Vehicle must be in a yard slot or at a dock to update location." });

        var dock = await _db.Docks.FirstOrDefaultAsync(d => d.Id == request.DockId, cancellationToken);
        if (dock is null) return BadRequest(new { message = "Dock not found." });
        if (dock.Status != DockStatus.Available) return Conflict(new { message = "Dock not available." });

        // Move to dock and update statuses
        vehicle.DockId = dock.Id;
        vehicle.Status = VehicleStatus.AtDock;
        vehicle.YardSectionId = null;
        vehicle.UpdatedAt = nowUtc;
        dock.Status = DockStatus.Occupied;
        dock.UpdatedAt = nowUtc;

        // Ensure active dock work session exists
        var activeSession = await _db.DockWorkSessions.AsNoTracking()
            .AnyAsync(s => s.DockId == dock.Id && s.VehicleId == vehicle.Id && s.Status != DockWorkStatus.Completed, cancellationToken);
        if (!activeSession)
        {
            _db.DockWorkSessions.Add(new DockWorkSession
            {
                Id = Guid.NewGuid(),
                DockId = dock.Id,
                VehicleId = vehicle.Id,
                Status = DockWorkStatus.NotStarted,
                CreatedAtUtc = nowUtc,
                UpdatedAt = nowUtc
            });
        }

        // Log event
        _db.VehicleAuditLogs.Add(new VehicleAuditLog
        {
            Id = Guid.NewGuid(),
            VehicleId = vehicle.Id,
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            EventType = "Yard:YardSlotToDock",
            ToDockId = dock.Id,
            ToStatus = vehicle.Status,
            OccurredAtUtc = nowUtc,
            CreatedAtUtc = nowUtc
        });

        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    /// Move vehicle from dock to exit (complete appointment)
    [HttpPost("vehicles/{vehicleId:guid}/move-to-exit")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult> MoveDockToExit(Guid vehicleId, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var (actorUserId, actorRole) = (GetActorUserId(), User.FindFirstValue(ClaimTypes.Role) ?? string.Empty);

        var vehicle = await _db.Vehicles.FirstOrDefaultAsync(v => v.Id == vehicleId, cancellationToken);
        if (vehicle is null) return NotFound();
        if (vehicle.IsOnHold) return BadRequest(new { message = "Vehicle is on hold." });

        // Release dock if assigned
        if (vehicle.DockId.HasValue)
        {
            var dock = await _db.Docks.FirstOrDefaultAsync(d => d.Id == vehicle.DockId.Value, cancellationToken);
            if (dock != null)
            {
                dock.Status = DockStatus.Available;
                dock.UpdatedAt = nowUtc;
            }
        }

        // Mark vehicle departed
        vehicle.DockId = null;
        vehicle.YardSectionId = null;
        vehicle.Status = VehicleStatus.Departed;
        vehicle.UpdatedAt = nowUtc;

        // Mark appointment completed if exists
        var appt = await _db.Appointments.FirstOrDefaultAsync(a => a.VehicleId == vehicle.Id && a.Status == AppointmentStatus.CheckedIn, cancellationToken);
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

        // Log move to exit
        _db.VehicleAuditLogs.Add(new VehicleAuditLog
        {
            Id = Guid.NewGuid(),
            VehicleId = vehicle.Id,
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            EventType = "Yard:DockToExit",
            ToStatus = vehicle.Status,
            OccurredAtUtc = nowUtc,
            CreatedAtUtc = nowUtc
        });

        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    /// Extracts user ID from claims
    private Guid GetActorUserId()
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        _ = Guid.TryParse(sub, out var id);
        return id;
    }
}

/// Controller for yard CRUD
[ApiController]
[Route("api/yards")]
[Authorize]
public sealed class YardsController : ControllerBase
{
    private readonly IYardService _yards;
    public YardsController(IYardService yards) => _yards = yards ?? throw new ArgumentNullException(nameof(yards));

    [HttpGet]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.ViewOnly)}")]
    public async Task<ActionResult<List<YardDto>>> GetAll(CancellationToken cancellationToken)
        => Ok(await _yards.GetAllAsync(cancellationToken));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<YardDto>> GetById(Guid id, CancellationToken cancellationToken)
        => (await _yards.GetByIdAsync(id, cancellationToken)) is { } yard ? Ok(yard) : NotFound();

    [HttpPost]
    [Authorize(Roles = nameof(UserRole.Admin))]
    public async Task<ActionResult<YardDto>> Create([FromBody] CreateYardRequestDto request, CancellationToken cancellationToken)
    {
        var yard = await _yards.CreateAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = yard.Id }, yard);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = nameof(UserRole.Admin))]
    public async Task<ActionResult<YardDto>> Update(Guid id, [FromBody] UpdateYardRequestDto request, CancellationToken cancellationToken)
        => (await _yards.UpdateAsync(id, request, cancellationToken)) is { } yard ? Ok(yard) : NotFound();

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = nameof(UserRole.Admin))]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
        => await _yards.DeleteAsync(id, cancellationToken) ? NoContent() : NotFound();
}

/// Controller for yard sections (slots)
[ApiController]
[Route("api/yard-sections")]
[Authorize]
public sealed class YardSectionsController : ControllerBase
{
    private readonly YmsDbContext _db;
    public YardSectionsController(YmsDbContext db) => _db = db ?? throw new ArgumentNullException(nameof(db));

    [HttpGet]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.YardJockey)},{nameof(UserRole.ViewOnly)}")]
    public async Task<ActionResult<List<YardSectionListItemDto>>> List([FromQuery] Guid? yardId, CancellationToken cancellationToken)
    {
        // Fetch yard sections (optionally by yard)
        var q = _db.YardSections.AsNoTracking().Include(x => x.Yard).AsQueryable();
        if (yardId.HasValue) q = q.Where(x => x.YardId == yardId.Value);

        var items = await q.OrderBy(x => x.Yard!.Name).ThenBy(x => x.Name)
            .Select(x => new YardSectionListItemDto(x.Id, x.YardId, x.Yard!.Name, x.Name, x.Capacity))
            .ToListAsync(cancellationToken);

        return Ok(items);
    }
}
