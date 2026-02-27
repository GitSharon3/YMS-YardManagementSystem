using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Yms.Core.Dtos.Appointments;
using Yms.Core.Entities;
using Yms.Core.Enums;
using Yms.Infrastructure.Data;

namespace Yms.Api.Controllers;

/// <summary>
/// Controller for appointment management including scheduling, status updates, and filtering.
/// </summary>
[ApiController]
[Route("api/appointments")]
[Authorize]
public sealed class AppointmentsController : ControllerBase
{
    private readonly YmsDbContext _db;

    public AppointmentsController(YmsDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    /// <summary>
    /// Gets appointments with optional filtering by status, priority, driver, vehicle, and date range.
    /// </summary>
    /// <param name="status">Optional status filter</param>
    /// <param name="priority">Optional priority filter</param>
    /// <param name="driverUserId">Optional driver user ID filter</param>
    /// <param name="vehicleId">Optional vehicle ID filter</param>
    /// <param name="fromUtc">Optional start date filter</param>
    /// <param name="toUtc">Optional end date filter</param>
    /// <param name="page">Optional page number (1-based). When provided with pageSize, enables paging.</param>
    /// <param name="pageSize">Optional page size (1-500). When provided with page, enables paging.</param>
    /// <param name="take">Number of records to return (1-500)</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>List of appointments</returns>
    [HttpGet]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.Driver)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult<List<AppointmentDto>>> GetAll(
        [FromQuery] string? status = null,
        [FromQuery] string? priority = null,
        [FromQuery] Guid? driverUserId = null,
        [FromQuery] Guid? vehicleId = null,
        [FromQuery] DateTime? fromUtc = null,
        [FromQuery] DateTime? toUtc = null,
        [FromQuery] int? page = null,
        [FromQuery] int? pageSize = null,
        [FromQuery] int take = 250,
        CancellationToken cancellationToken = default)
    {
        take = Math.Clamp(take, 1, 500);
        var nowUtc = DateTime.UtcNow;
        var role = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
        var userId = GetActorUserId();

        var usePaging = page.HasValue || pageSize.HasValue;
        var effectivePage = Math.Max(1, page ?? 1);
        var effectivePageSize = Math.Clamp(pageSize ?? take, 1, 500);

        try
        {
            var q = _db.Appointments
                .AsNoTracking()
                .Include(a => a.History)
                .Include(a => a.Vehicle)
                .ThenInclude(v => v!.Driver)
                .AsQueryable();

            if (role == nameof(UserRole.Driver))
            {
                q = q.Where(a => a.Vehicle != null && a.Vehicle.Driver != null && a.Vehicle.Driver.UserId == userId);
            }

            if (driverUserId.HasValue)
            {
                q = q.Where(a => a.Vehicle != null && a.Vehicle.Driver != null && a.Vehicle.Driver.UserId == driverUserId.Value);
            }

            if (vehicleId.HasValue)
            {
                q = q.Where(a => a.VehicleId.HasValue && a.VehicleId.Value == vehicleId.Value);
            }

            // Missed appointments rule (authoritative at read time):
            // If an appointment window has fully elapsed and it is still Scheduled/Rescheduled,
            // we treat it as Missed even if the background job hasn't persisted the status yet.
            // This guarantees the UI immediately reflects already-missed appointments.
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<AppointmentStatus>(status.Trim(), true, out var parsedStatus))
            {
                if (parsedStatus == AppointmentStatus.Missed)
                {
                    q = q.Where(a =>
                        a.Status == AppointmentStatus.Missed ||
                        (a.ScheduledEndUtc < nowUtc && (a.Status == AppointmentStatus.Scheduled || a.Status == AppointmentStatus.Rescheduled)));
                }
                else if (parsedStatus == AppointmentStatus.Scheduled || parsedStatus == AppointmentStatus.Rescheduled)
                {
                    // Do not return overdue Scheduled/Rescheduled as "Scheduled"/"Rescheduled".
                    // Those are effectively Missed.
                    q = q.Where(a => a.Status == parsedStatus && a.ScheduledEndUtc >= nowUtc);
                }
                else
                {
                    q = q.Where(a => a.Status == parsedStatus);
                }
            }

            if (!string.IsNullOrWhiteSpace(priority) && Enum.TryParse<AppointmentPriority>(priority.Trim(), true, out var parsedPriority))
            {
                q = q.Where(a => a.Priority == parsedPriority);
            }

            if (fromUtc.HasValue) q = q.Where(a => a.ScheduledEndUtc >= fromUtc.Value);
            if (toUtc.HasValue) q = q.Where(a => a.ScheduledStartUtc <= toUtc.Value);

            if (usePaging)
            {
                var totalCount = await q.CountAsync(cancellationToken);
                var totalPages = (int)Math.Ceiling(totalCount / (double)effectivePageSize);
                var skip = (effectivePage - 1) * effectivePageSize;

                Response.Headers["X-Total-Count"] = totalCount.ToString();
                Response.Headers["X-Page"] = effectivePage.ToString();
                Response.Headers["X-Page-Size"] = effectivePageSize.ToString();
                Response.Headers["X-Total-Pages"] = totalPages.ToString();
            }

            var items = await q
                .OrderByDescending(a => a.ScheduledStartUtc)
                .Skip(usePaging ? (effectivePage - 1) * effectivePageSize : 0)
                .Take(usePaging ? effectivePageSize : take)
                .Select(a => new AppointmentDto(
                    a.Id.ToString(),
                    a.Code,
                    a.VehicleId.HasValue ? a.VehicleId.Value.ToString() : null,
                    string.IsNullOrWhiteSpace(a.GateName) ? null : a.GateName,
                    a.ScheduledEndUtc < nowUtc && (a.Status == AppointmentStatus.Scheduled || a.Status == AppointmentStatus.Rescheduled)
                        ? AppointmentStatus.Missed
                        : a.Status,
                    a.ScheduledStartUtc,
                    a.ScheduledEndUtc,
                    a.Vehicle != null
                        ? a.Vehicle.VehicleNumber
                        : (_db.ExceptionEntries
                               .Where(x => x.AppointmentId == a.Id)
                               .Select(x => x.VehicleNumber)
                               .FirstOrDefault() ?? (a.VehicleId.HasValue ? a.VehicleId.Value.ToString() : "Unassigned")),
                    a.Vehicle != null && a.Vehicle.Driver != null
                        ? a.Vehicle.Driver.FullName
                        : (_db.ExceptionEntries
                               .Where(x => x.AppointmentId == a.Id)
                               .Select(x => x.DriverName)
                               .FirstOrDefault() ?? "Unassigned"),
                    a.CargoType,
                    a.Notes,
                    a.History
                        .OrderByDescending(h => h.AtUtc)
                        .Select(h => new AppointmentHistoryItemDto(h.Status, h.AtUtc, h.Note))
                        .ToList()
                ))
                .ToListAsync(cancellationToken);

            return Ok(items);
        }
        catch (PostgresException ex) when (ex.SqlState == "42P01")
        {
            // relation does not exist (e.g. missing table). Keep API stable; frontend will fallback to demo data.
            return Ok(new List<AppointmentDto>());
        }
        catch (Exception ex) when (
            ex is PostgresException { SqlState: "42P01" } ||
            ex.InnerException is PostgresException { SqlState: "42P01" })
        {
            // Some EF execution paths wrap the underlying PostgresException.
            return Ok(new List<AppointmentDto>());
        }
    }

    [HttpGet("{id:guid}")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.Driver)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult<AppointmentDto>> GetById(Guid id, CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var role = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
        var userId = GetActorUserId();

        var q = _db.Appointments
            .AsNoTracking()
            .Include(a => a.History)
            .Include(a => a.Vehicle)
            .ThenInclude(v => v!.Driver)
            .Where(a => a.Id == id)
            .AsQueryable();

        if (role == nameof(UserRole.Driver))
        {
            q = q.Where(a => a.Vehicle != null && a.Vehicle.Driver != null && a.Vehicle.Driver.UserId == userId);
        }

        var appt = await q.FirstOrDefaultAsync(cancellationToken);
        if (appt is null) return NotFound();

        var effectiveStatus = appt.ScheduledEndUtc < nowUtc && (appt.Status == AppointmentStatus.Scheduled || appt.Status == AppointmentStatus.Rescheduled)
            ? AppointmentStatus.Missed
            : appt.Status;

        var exceptionSnapshot = await _db.ExceptionEntries
            .AsNoTracking()
            .Where(x => x.AppointmentId == id)
            .Select(x => new { x.VehicleNumber, x.DriverName })
            .FirstOrDefaultAsync(cancellationToken);

        var truckId = appt.Vehicle != null
            ? appt.Vehicle.VehicleNumber
            : (!string.IsNullOrWhiteSpace(exceptionSnapshot?.VehicleNumber)
                ? exceptionSnapshot!.VehicleNumber!
                : (appt.VehicleId.HasValue ? appt.VehicleId.Value.ToString() : "Unassigned"));

        var driverName = appt.Vehicle != null && appt.Vehicle.Driver != null
            ? appt.Vehicle.Driver.FullName
            : (!string.IsNullOrWhiteSpace(exceptionSnapshot?.DriverName)
                ? exceptionSnapshot!.DriverName!
                : "Unassigned");

        return Ok(new AppointmentDto(
            appt.Id.ToString(),
            appt.Code,
            appt.VehicleId.HasValue ? appt.VehicleId.Value.ToString() : null,
            string.IsNullOrWhiteSpace(appt.GateName) ? null : appt.GateName,
            effectiveStatus,
            appt.ScheduledStartUtc,
            appt.ScheduledEndUtc,
            truckId,
            driverName,
            appt.CargoType,
            appt.Notes,
            appt.History
                .OrderByDescending(h => h.AtUtc)
                .Select(h => new AppointmentHistoryItemDto(h.Status, h.AtUtc, h.Note))
                .ToList()
        ));
    }

    public sealed record AppointmentActivityTimelineItemDto(
        string Source,
        string Type,
        DateTime OccurredAtUtc,
        Guid? ActorUserId,
        string? ActorRole,
        string? Notes);

    public sealed record AppointmentActivityTimelineDto(
        Guid AppointmentId,
        string AppointmentCode,
        Guid? VehicleId,
        string VehicleNumber,
        string DriverName,
        DateTime ScheduledStartUtc,
        DateTime ScheduledEndUtc,
        DateTime? CheckedInAtUtc,
        DateTime? CheckedOutAtUtc,
        List<AppointmentActivityTimelineItemDto> Items);

    [HttpGet("{id:guid}/activity")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.Driver)},{nameof(UserRole.YardJockey)}")]
    public async Task<ActionResult<AppointmentActivityTimelineDto>> GetActivity(Guid id, CancellationToken cancellationToken = default)
    {
        var role = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
        var userId = GetActorUserId();

        var appt = await _db.Appointments
            .AsNoTracking()
            .Include(a => a.History)
            .Include(a => a.Vehicle)
            .ThenInclude(v => v!.Driver)
            .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

        if (appt is null) return NotFound();

        if (role == nameof(UserRole.Driver))
        {
            if (appt.Vehicle == null || appt.Vehicle.Driver == null || appt.Vehicle.Driver.UserId != userId) return Forbid();
        }

        var history = (appt.History ?? new List<AppointmentHistoryItem>())
            .OrderBy(x => x.AtUtc)
            .ToList();

        DateTime? checkedInAtUtc = history
            .Where(x => x.Status == AppointmentStatus.CheckedIn)
            .OrderBy(x => x.AtUtc)
            .Select(x => (DateTime?)x.AtUtc)
            .FirstOrDefault();

        DateTime? checkedOutAtUtc = history
            .Where(x => x.Status == AppointmentStatus.CheckedOut || x.Status == AppointmentStatus.Completed)
            .OrderByDescending(x => x.AtUtc)
            .Select(x => (DateTime?)x.AtUtc)
            .FirstOrDefault();

        var windowStartUtc = checkedInAtUtc ?? appt.ScheduledStartUtc;
        var windowEndUtc = checkedOutAtUtc
            ?? (checkedInAtUtc.HasValue ? DateTime.UtcNow : appt.ScheduledEndUtc);
        if (windowEndUtc < windowStartUtc)
        {
            (windowStartUtc, windowEndUtc) = (windowEndUtc, windowStartUtc);
        }

        var vehicleId = appt.VehicleId;

        var gateEvents = await _db.GateOperationEvents
            .AsNoTracking()
            .Where(x => x.AppointmentId == id)
            .OrderBy(x => x.OccurredAtUtc)
            .ToListAsync(cancellationToken);

        List<VehicleAuditLog> auditLogs = new();
        List<DockWorkSession> sessions = new();

        if (vehicleId.HasValue)
        {
            auditLogs = await _db.VehicleAuditLogs
                .AsNoTracking()
                .Where(x => x.VehicleId == vehicleId.Value && x.OccurredAtUtc >= windowStartUtc && x.OccurredAtUtc <= windowEndUtc)
                .OrderBy(x => x.OccurredAtUtc)
                .ToListAsync(cancellationToken);

            sessions = await _db.DockWorkSessions
                .AsNoTracking()
                .Where(x => x.VehicleId == vehicleId.Value
                    && ((x.StartedAtUtc.HasValue && x.StartedAtUtc.Value >= windowStartUtc && x.StartedAtUtc.Value <= windowEndUtc)
                        || (x.CompletedAtUtc.HasValue && x.CompletedAtUtc.Value >= windowStartUtc && x.CompletedAtUtc.Value <= windowEndUtc)
                        || (x.CreatedAtUtc >= windowStartUtc && x.CreatedAtUtc <= windowEndUtc)))
                .OrderBy(x => x.CreatedAtUtc)
                .ToListAsync(cancellationToken);
        }

        var items = new List<AppointmentActivityTimelineItemDto>();

        foreach (var h in history)
        {
            items.Add(new AppointmentActivityTimelineItemDto(
                "Appointment",
                h.Status.ToString(),
                h.AtUtc,
                null,
                null,
                h.Note));
        }

        foreach (var g in gateEvents)
        {
            // Appointment status history already includes CheckedIn/CheckedOut at the same moment.
            // Skip the gate event in that case to avoid duplicate lines (CheckIn vs CheckedIn, CheckOut vs CheckedOut).
            if (g.Decision == GateOperationDecision.Approved)
            {
                if (g.ActionType == GateOperationActionType.CheckIn
                    && history.Any(x => x.Status == AppointmentStatus.CheckedIn && x.AtUtc == g.OccurredAtUtc))
                {
                    continue;
                }

                if (g.ActionType == GateOperationActionType.CheckOut
                    && history.Any(x => x.Status == AppointmentStatus.CheckedOut && x.AtUtc == g.OccurredAtUtc))
                {
                    continue;
                }
            }

            items.Add(new AppointmentActivityTimelineItemDto(
                "Gate",
                g.ActionType.ToString(),
                g.OccurredAtUtc,
                g.ActorUserId,
                g.ActorRole,
                string.IsNullOrWhiteSpace(g.Reason) ? g.Notes : $"{g.Reason}{(string.IsNullOrWhiteSpace(g.Notes) ? string.Empty : $" • {g.Notes}")}"));
        }

        foreach (var l in auditLogs)
        {
            items.Add(new AppointmentActivityTimelineItemDto(
                "Yard",
                l.EventType,
                l.OccurredAtUtc,
                l.ActorUserId,
                l.ActorRole,
                l.DetailsJson));
        }

        foreach (var s in sessions)
        {
            if (s.StartedAtUtc.HasValue)
            {
                items.Add(new AppointmentActivityTimelineItemDto(
                    "Dock",
                    "DockWorkStarted",
                    s.StartedAtUtc.Value,
                    null,
                    null,
                    null));
            }

            if (s.CompletedAtUtc.HasValue)
            {
                items.Add(new AppointmentActivityTimelineItemDto(
                    "Dock",
                    "DockWorkCompleted",
                    s.CompletedAtUtc.Value,
                    null,
                    null,
                    null));
            }
        }

        items = items
            .OrderBy(x => x.OccurredAtUtc)
            .ToList();

        var exceptionSnapshot = await _db.ExceptionEntries
            .AsNoTracking()
            .Where(x => x.AppointmentId == id)
            .Select(x => new { x.VehicleNumber, x.DriverName })
            .FirstOrDefaultAsync(cancellationToken);

        var vehicleNumber = appt.Vehicle != null
            ? (appt.Vehicle.VehicleNumber ?? string.Empty)
            : (exceptionSnapshot?.VehicleNumber ?? (appt.VehicleId.HasValue ? appt.VehicleId.Value.ToString() : "Unassigned"));

        var driverName = appt.Vehicle != null && appt.Vehicle.Driver != null
            ? appt.Vehicle.Driver.FullName
            : (exceptionSnapshot?.DriverName ?? "Unassigned");

        return Ok(new AppointmentActivityTimelineDto(
            appt.Id,
            appt.Code,
            appt.VehicleId,
            vehicleNumber,
            driverName,
            appt.ScheduledStartUtc,
            appt.ScheduledEndUtc,
            checkedInAtUtc,
            checkedOutAtUtc,
            items));
    }

    [HttpPost]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Driver)}")]
    public async Task<ActionResult<AppointmentDto>> Create([FromBody] CreateAppointmentRequestDto request, CancellationToken cancellationToken)
    {
        // Diagnostic logging for gateName issue
        Console.WriteLine($"[DEBUG] CreateAppointment received - GateName: '{request.GateName}', VehicleId: {request.VehicleId}");
        
        if (request.ScheduledEndUtc <= request.ScheduledStartUtc) return BadRequest(new { message = "ScheduledTimeWindow is invalid" });
        if (string.IsNullOrWhiteSpace(request.CargoType)) return BadRequest(new { message = "CargoType is required" });

        var nowUtc = DateTime.UtcNow;

        if (request.VehicleId.HasValue)
        {
            var vehicleExists = await _db.Vehicles.AsNoTracking().AnyAsync(v => v.Id == request.VehicleId.Value, cancellationToken);
            if (!vehicleExists) return BadRequest(new { message = "Vehicle not found" });
        }

        // Appointments are no longer tied to yard/dock, so conflict checks are vehicle-based when a vehicle is assigned.
        if (request.VehicleId.HasValue)
        {
            var conflict = await HasVehicleSchedulingConflictAsync(
                request.VehicleId.Value,
                request.ScheduledStartUtc,
                request.ScheduledEndUtc,
                excludeAppointmentId: null,
                cancellationToken);

            if (conflict)
            {
                return BadRequest(new { message = "Scheduling conflict: another appointment already exists for this vehicle in this time window." });
            }
        }

        var code = await GenerateNextAppointmentCodeAsync(cancellationToken);

        var gateNameToSave = string.IsNullOrWhiteSpace(request.GateName) ? null : request.GateName.Trim();
        Console.WriteLine($"[DEBUG] Saving appointment - GateName to save: '{gateNameToSave}'");

        var created = new Appointment
        {
            Id = Guid.NewGuid(),
            Code = code,
            VehicleId = request.VehicleId,
            GateName = gateNameToSave,
            ScheduledStartUtc = request.ScheduledStartUtc,
            ScheduledEndUtc = request.ScheduledEndUtc,
            CargoType = request.CargoType.Trim(),
            Priority = request.Priority,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
            Status = AppointmentStatus.Scheduled,
            CreatedAtUtc = nowUtc
        };

        created.History.Add(new AppointmentHistoryItem
        {
            Id = Guid.NewGuid(),
            AppointmentId = created.Id,
            Status = AppointmentStatus.Scheduled,
            AtUtc = nowUtc,
            Note = string.IsNullOrWhiteSpace(request.Notes) ? "Created" : $"Created: {request.Notes.Trim()}",
            CreatedAtUtc = nowUtc
        });

        _db.Appointments.Add(created);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new AppointmentDto(
            created.Id.ToString(),
            created.Code,
            created.VehicleId.HasValue ? created.VehicleId.Value.ToString() : null,
            created.GateName,
            created.Status,
            created.ScheduledStartUtc,
            created.ScheduledEndUtc,
            created.VehicleId.HasValue ? created.VehicleId.Value.ToString() : "Unassigned",
            "Unassigned",
            created.CargoType,
            created.Notes,
            created.History
                .OrderByDescending(h => h.AtUtc)
                .Select(h => new AppointmentHistoryItemDto(h.Status, h.AtUtc, h.Note))
                .ToList()));
    }

    [HttpPatch("{id:guid}")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Driver)}")]
    public async Task<ActionResult<AppointmentDto>> Update(Guid id, [FromBody] UpdateAppointmentRequestDto request, CancellationToken cancellationToken)
    {
        var nowUtc = DateTime.UtcNow;

        var appt = await _db.Appointments
            .Include(a => a.History)
            .Include(a => a.Vehicle)
            .ThenInclude(v => v!.Driver)
            .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

        if (appt is null) return NotFound();

        if (appt.Status is AppointmentStatus.Completed or AppointmentStatus.Cancelled)
        {
            return BadRequest(new { message = "Completed or cancelled appointments cannot be modified." });
        }

        var prevStart = appt.ScheduledStartUtc;
        var prevEnd = appt.ScheduledEndUtc;
        var prevStatus = appt.Status;

        if (request.ScheduledStartUtc.HasValue) appt.ScheduledStartUtc = request.ScheduledStartUtc.Value;
        if (request.ScheduledEndUtc.HasValue) appt.ScheduledEndUtc = request.ScheduledEndUtc.Value;
        if (appt.ScheduledEndUtc <= appt.ScheduledStartUtc) return BadRequest(new { message = "ScheduledTimeWindow is invalid" });

        if (request.VehicleId.HasValue)
        {
            var vehicleExists = await _db.Vehicles.AsNoTracking().AnyAsync(v => v.Id == request.VehicleId.Value, cancellationToken);
            if (!vehicleExists) return BadRequest(new { message = "Vehicle not found" });
            appt.VehicleId = request.VehicleId.Value;
        }

        if (request.GateName != null)
        {
            appt.GateName = string.IsNullOrWhiteSpace(request.GateName) ? null : request.GateName.Trim();
        }

        if (request.CargoType != null)
        {
            if (string.IsNullOrWhiteSpace(request.CargoType)) return BadRequest(new { message = "CargoType is required" });
            appt.CargoType = request.CargoType.Trim();
        }

        if (request.Priority.HasValue) appt.Priority = request.Priority.Value;

        var requestedStatus = request.Status;
        var requestedNote = request.ActionNote;
        var noteTrimmed = requestedNote is null ? null : (string.IsNullOrWhiteSpace(requestedNote) ? null : requestedNote.Trim());

        if (requestedStatus.HasValue && requestedStatus.Value == AppointmentStatus.Cancelled && string.IsNullOrWhiteSpace(noteTrimmed))
        {
            return BadRequest(new { message = "Cancellation requires a note/reason." });
        }

        var scheduleChanged = prevStart != appt.ScheduledStartUtc || prevEnd != appt.ScheduledEndUtc;
        if (scheduleChanged && appt.VehicleId.HasValue)
        {
            var conflict = await HasVehicleSchedulingConflictAsync(
                appt.VehicleId.Value,
                appt.ScheduledStartUtc,
                appt.ScheduledEndUtc,
                excludeAppointmentId: appt.Id,
                cancellationToken);

            if (conflict)
            {
                return BadRequest(new { message = "Scheduling conflict: another appointment already exists for this vehicle in this time window." });
            }
        }

        if (request.Notes != null) appt.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();

        if (requestedStatus.HasValue)
        {
            appt.Status = requestedStatus.Value;
        }
        else if (scheduleChanged)
        {
            appt.Status = AppointmentStatus.Rescheduled;
        }

        var historyNote = string.Empty;
        if (appt.Status == AppointmentStatus.Cancelled)
        {
            historyNote = noteTrimmed is null ? "Cancelled" : $"Cancelled: {noteTrimmed}";
        }
        else if (appt.Status == AppointmentStatus.Rescheduled)
        {
            historyNote = noteTrimmed is null ? "Rescheduled" : $"Rescheduled: {noteTrimmed}";
        }
        else if (appt.Status != prevStatus)
        {
            historyNote = noteTrimmed is null ? $"Status changed: {prevStatus} → {appt.Status}" : $"Status changed: {prevStatus} → {appt.Status}. {noteTrimmed}";
        }
        else if (scheduleChanged)
        {
            historyNote = noteTrimmed is null
                ? $"Rescheduled: {prevStart:o}-{prevEnd:o} → {appt.ScheduledStartUtc:o}-{appt.ScheduledEndUtc:o}"
                : $"Rescheduled: {prevStart:o}-{prevEnd:o} → {appt.ScheduledStartUtc:o}-{appt.ScheduledEndUtc:o}. {noteTrimmed}";
        }
        else if (noteTrimmed is not null)
        {
            historyNote = $"Updated: {noteTrimmed}";
        }

        if (!string.IsNullOrWhiteSpace(historyNote))
        {
            appt.History.Add(new AppointmentHistoryItem
            {
                Id = Guid.NewGuid(),
                AppointmentId = appt.Id,
                Status = appt.Status,
                AtUtc = nowUtc,
                Note = historyNote,
                CreatedAtUtc = nowUtc
            });
        }

        appt.UpdatedAt = nowUtc;
        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Retry once by reloading the latest state and re-applying the same request.
            _db.ChangeTracker.Clear();

            var retry = await _db.Appointments
                .Include(a => a.History)
                .Include(a => a.Vehicle)
                .ThenInclude(v => v!.Driver)
                .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

            if (retry is null) return NotFound();

            if (retry.Status is AppointmentStatus.Completed or AppointmentStatus.Cancelled)
            {
                return BadRequest(new { message = "Completed or cancelled appointments cannot be modified." });
            }

            var retryPrevStart = retry.ScheduledStartUtc;
            var retryPrevEnd = retry.ScheduledEndUtc;
            var retryPrevStatus = retry.Status;

            if (request.ScheduledStartUtc.HasValue) retry.ScheduledStartUtc = request.ScheduledStartUtc.Value;
            if (request.ScheduledEndUtc.HasValue) retry.ScheduledEndUtc = request.ScheduledEndUtc.Value;
            if (retry.ScheduledEndUtc <= retry.ScheduledStartUtc) return BadRequest(new { message = "ScheduledTimeWindow is invalid" });

            if (request.VehicleId.HasValue)
            {
                var vehicleExists = await _db.Vehicles.AsNoTracking().AnyAsync(v => v.Id == request.VehicleId.Value, cancellationToken);
                if (!vehicleExists) return BadRequest(new { message = "Vehicle not found" });
                retry.VehicleId = request.VehicleId.Value;
            }

            if (request.CargoType != null)
            {
                if (string.IsNullOrWhiteSpace(request.CargoType)) return BadRequest(new { message = "CargoType is required" });
                retry.CargoType = request.CargoType.Trim();
            }

            if (request.Priority.HasValue) retry.Priority = request.Priority.Value;

            var retryRequestedStatus = request.Status;
            var retryRequestedNote = request.ActionNote;
            var retryNoteTrimmed = retryRequestedNote is null ? null : (string.IsNullOrWhiteSpace(retryRequestedNote) ? null : retryRequestedNote.Trim());

            if (retryRequestedStatus.HasValue && retryRequestedStatus.Value == AppointmentStatus.Cancelled && string.IsNullOrWhiteSpace(retryNoteTrimmed))
            {
                return BadRequest(new { message = "Cancellation requires a note/reason." });
            }

            var retryScheduleChanged = retryPrevStart != retry.ScheduledStartUtc || retryPrevEnd != retry.ScheduledEndUtc;
            if (retryScheduleChanged && retry.VehicleId.HasValue)
            {
                var conflict = await HasVehicleSchedulingConflictAsync(
                    retry.VehicleId.Value,
                    retry.ScheduledStartUtc,
                    retry.ScheduledEndUtc,
                    excludeAppointmentId: retry.Id,
                    cancellationToken);

                if (conflict)
                {
                    return BadRequest(new { message = "Scheduling conflict: another appointment already exists for this vehicle in this time window." });
                }
            }

            if (request.Notes != null) retry.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();

            if (retryRequestedStatus.HasValue)
            {
                retry.Status = retryRequestedStatus.Value;
            }
            else if (retryScheduleChanged)
            {
                retry.Status = AppointmentStatus.Rescheduled;
            }

            var retryHistoryNote = string.Empty;
            if (retry.Status == AppointmentStatus.Cancelled)
            {
                retryHistoryNote = retryNoteTrimmed is null ? "Cancelled" : $"Cancelled: {retryNoteTrimmed}";
            }
            else if (retry.Status == AppointmentStatus.Rescheduled)
            {
                retryHistoryNote = retryNoteTrimmed is null ? "Rescheduled" : $"Rescheduled: {retryNoteTrimmed}";
            }
            else if (retry.Status != retryPrevStatus)
            {
                retryHistoryNote = retryNoteTrimmed is null
                    ? $"Status changed: {retryPrevStatus} → {retry.Status}"
                    : $"Status changed: {retryPrevStatus} → {retry.Status}. {retryNoteTrimmed}";
            }
            else if (retryScheduleChanged)
            {
                retryHistoryNote = retryNoteTrimmed is null
                    ? $"Rescheduled: {retryPrevStart:o}-{retryPrevEnd:o} → {retry.ScheduledStartUtc:o}-{retry.ScheduledEndUtc:o}"
                    : $"Rescheduled: {retryPrevStart:o}-{retryPrevEnd:o} → {retry.ScheduledStartUtc:o}-{retry.ScheduledEndUtc:o}. {retryNoteTrimmed}";
            }
            else if (retryNoteTrimmed is not null)
            {
                retryHistoryNote = $"Updated: {retryNoteTrimmed}";
            }

            if (!string.IsNullOrWhiteSpace(retryHistoryNote))
            {
                retry.History.Add(new AppointmentHistoryItem
                {
                    Id = Guid.NewGuid(),
                    AppointmentId = retry.Id,
                    Status = retry.Status,
                    AtUtc = nowUtc,
                    Note = retryHistoryNote,
                    CreatedAtUtc = nowUtc
                });
            }

            retry.UpdatedAt = nowUtc;

            try
            {
                await _db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                // Fallback: apply the update via SQL (no optimistic concurrency check), then persist history.
                var rows = await _db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE ""Appointments""
SET
    ""VehicleId"" = {retry.VehicleId},
    ""ScheduledStartUtc"" = {retry.ScheduledStartUtc},
    ""ScheduledEndUtc"" = {retry.ScheduledEndUtc},
    ""Status"" = {(int)retry.Status},
    ""CargoType"" = {retry.CargoType},
    ""Priority"" = {(int)retry.Priority},
    ""Notes"" = {retry.Notes},
    ""UpdatedAt"" = {retry.UpdatedAt}
WHERE ""Id"" = {retry.Id};
", cancellationToken);

                if (rows != 1) return NotFound();

                // Important: clear tracking so we don't try to update the Appointment entity again.
                _db.ChangeTracker.Clear();

                // Persist history entry (best-effort, but should succeed if schema is aligned).
                if (!string.IsNullOrWhiteSpace(retryHistoryNote))
                {
                    _db.AppointmentHistoryItems.Add(new AppointmentHistoryItem
                    {
                        Id = Guid.NewGuid(),
                        AppointmentId = retry.Id,
                        Status = retry.Status,
                        AtUtc = nowUtc,
                        Note = retryHistoryNote,
                        CreatedAtUtc = nowUtc
                    });
                    await _db.SaveChangesAsync(cancellationToken);
                }

                appt = await _db.Appointments
                    .AsNoTracking()
                    .Include(a => a.History)
                    .Include(a => a.Vehicle)
                    .ThenInclude(v => v!.Driver)
                    .FirstOrDefaultAsync(a => a.Id == retry.Id, cancellationToken) ?? retry;

                return Ok(new AppointmentDto(
                    appt.Id.ToString(),
                    appt.Code,
                    appt.VehicleId.HasValue ? appt.VehicleId.Value.ToString() : null,
                    appt.GateName,
                    appt.Status,
                    appt.ScheduledStartUtc,
                    appt.ScheduledEndUtc,
                    appt.Vehicle != null ? appt.Vehicle.VehicleNumber : (appt.VehicleId.HasValue ? appt.VehicleId.Value.ToString() : "Unassigned"),
                    appt.Vehicle != null && appt.Vehicle.Driver != null ? appt.Vehicle.Driver.FullName : "Unassigned",
                    appt.CargoType,
                    appt.Notes,
                    appt.History
                        .OrderByDescending(h => h.AtUtc)
                        .Select(h => new AppointmentHistoryItemDto(h.Status, h.AtUtc, h.Note))
                        .ToList()));
            }

            appt = retry;
        }

        return Ok(new AppointmentDto(
            appt.Id.ToString(),
            appt.Code,
            appt.VehicleId.HasValue ? appt.VehicleId.Value.ToString() : null,
            appt.GateName,
            appt.Status,
            appt.ScheduledStartUtc,
            appt.ScheduledEndUtc,
            appt.Vehicle != null ? appt.Vehicle.VehicleNumber : (appt.VehicleId.HasValue ? appt.VehicleId.Value.ToString() : "Unassigned"),
            appt.Vehicle != null && appt.Vehicle.Driver != null ? appt.Vehicle.Driver.FullName : "Unassigned",
            appt.CargoType,
            appt.Notes,
            appt.History
                .OrderByDescending(h => h.AtUtc)
                .Select(h => new AppointmentHistoryItemDto(h.Status, h.AtUtc, h.Note))
                .ToList()));
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Driver)}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var appt = await _db.Appointments.FirstOrDefaultAsync(a => a.Id == id, cancellationToken);
        if (appt is null) return NotFound();

        _db.Appointments.Remove(appt);
        await _db.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private async Task<bool> HasVehicleSchedulingConflictAsync(
        Guid vehicleId,
        DateTime startUtc,
        DateTime endUtc,
        Guid? excludeAppointmentId,
        CancellationToken cancellationToken)
    {
        var q = _db.Appointments.AsNoTracking().Where(a => a.Status != AppointmentStatus.Cancelled);
        if (excludeAppointmentId.HasValue) q = q.Where(a => a.Id != excludeAppointmentId.Value);

        q = q.Where(a => a.VehicleId.HasValue && a.VehicleId.Value == vehicleId);

        // Overlap check: existing.Start < newEnd && existing.End > newStart
        q = q.Where(a => a.ScheduledStartUtc < endUtc && a.ScheduledEndUtc > startUtc);
        return await q.AnyAsync(cancellationToken);
    }

    private async Task<string> GenerateNextAppointmentCodeAsync(CancellationToken cancellationToken)
    {
        // Generates short readable codes like APT-1032.
        // Note: relies on DB unique constraint for safety; this is best-effort.
        var prefix = "APT-";

        var last = await _db.Appointments
            .AsNoTracking()
            .Where(a => a.Code.StartsWith(prefix))
            .OrderByDescending(a => a.CreatedAtUtc)
            .Select(a => a.Code)
            .FirstOrDefaultAsync(cancellationToken);

        var nextNumber = 1000;
        if (!string.IsNullOrWhiteSpace(last))
        {
            var suffix = last.Substring(prefix.Length);
            if (int.TryParse(suffix, out var parsed)) nextNumber = Math.Max(1000, parsed + 1);
        }

        // Try a few times in case of concurrent creation.
        for (var i = 0; i < 10; i++)
        {
            var candidate = $"{prefix}{nextNumber + i}";
            var exists = await _db.Appointments.AsNoTracking().AnyAsync(a => a.Code == candidate, cancellationToken);
            if (!exists) return candidate;
        }

        return $"{prefix}{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}";
    }

    private Guid GetActorUserId()
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        _ = Guid.TryParse(sub, out var id);
        return id;
    }
}
