using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Yms.Core.Dtos.Appointments;
using Yms.Core.Dtos.GateOperations;
using Yms.Core.Entities;
using Yms.Core.Enums;
using Yms.Infrastructure.Data;

namespace Yms.Api.Controllers;

/// <summary>
/// Controller for gate operations including check-in, check-out, and gate queue management.
/// </summary>
[ApiController]
[Route("api/gate-operations")]
[Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)}")]
public sealed class GateOperationsController : ControllerBase
{
    private readonly YmsDbContext _db;

    public GateOperationsController(YmsDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    /// <summary>
    /// Gets appointments ready for check-out (completed dock work).
    /// </summary>
    /// <param name="take">Number of records to return (1-500)</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>List of appointments ready for checkout</returns>
    [HttpGet("ready-for-checkout")]
    public async Task<ActionResult<List<AppointmentDto>>> GetReadyForCheckOut([FromQuery] int take = 100, CancellationToken cancellationToken = default)
    {
        take = Math.Clamp(take, 1, 500);
        var nowUtc = DateTime.UtcNow;
        var recentFromUtc = nowUtc.AddHours(-24);

        // Vehicles that have dock-exited recently.
        var dockExitedVehicleIds = await _db.VehicleAuditLogs
            .AsNoTracking()
            .Where(x => x.EventType == "Yard:DockToExit" && x.OccurredAtUtc >= recentFromUtc)
            .OrderByDescending(x => x.OccurredAtUtc)
            .Select(x => x.VehicleId)
            .Distinct()
            .Take(1000)
            .ToListAsync(cancellationToken);

        if (!dockExitedVehicleIds.Any()) return Ok(new List<AppointmentDto>());

        var items = await _db.Appointments
            .AsNoTracking()
            .Include(a => a.History)
            .Include(a => a.Vehicle)
            .ThenInclude(v => v!.Driver)
            .Where(a => a.Status == AppointmentStatus.Completed && a.VehicleId.HasValue && dockExitedVehicleIds.Contains(a.VehicleId.Value))
            .OrderByDescending(a => a.ScheduledStartUtc)
            .Take(take)
            .Select(a => new AppointmentDto(
                a.Id.ToString(),
                a.Code,
                a.VehicleId.HasValue ? a.VehicleId.Value.ToString() : null,
                a.GateName,
                a.Status,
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
                    .ToList()))
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    [HttpGet("{appointmentId:guid}/events")]
    public async Task<ActionResult<List<GateOperationEventDto>>> GetEvents(Guid appointmentId, CancellationToken cancellationToken = default)
    {
        var exists = await _db.Appointments.AsNoTracking().AnyAsync(x => x.Id == appointmentId, cancellationToken);
        if (!exists) return NotFound();

        var items = await _db.GateOperationEvents
            .AsNoTracking()
            .Where(x => x.AppointmentId == appointmentId)
            .OrderByDescending(x => x.OccurredAtUtc)
            .Select(x => new GateOperationEventDto(
                x.Id,
                x.AppointmentId,
                x.ActionType,
                x.Decision,
                x.Reason,
                x.Notes,
                x.ActorUserId,
                x.ActorRole,
                x.GateNameSnapshot,
                x.OccurredAtUtc))
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    [HttpPost("{appointmentId:guid}/check-in")]
    public Task<ActionResult<AppointmentDto>> SubmitCheckIn(
        Guid appointmentId,
        [FromBody] SubmitGateDecisionRequestDto request,
        CancellationToken cancellationToken = default)
        => SubmitDecision(appointmentId, GateOperationActionType.CheckIn, request, cancellationToken);

    [HttpPost("{appointmentId:guid}/check-out")]
    public Task<ActionResult<AppointmentDto>> SubmitCheckOut(
        Guid appointmentId,
        [FromBody] SubmitGateDecisionRequestDto request,
        CancellationToken cancellationToken = default)
        => SubmitDecision(appointmentId, GateOperationActionType.CheckOut, request, cancellationToken);

    private async Task<ActionResult<AppointmentDto>> SubmitDecision(
        Guid appointmentId,
        GateOperationActionType actionType,
        SubmitGateDecisionRequestDto request,
        CancellationToken cancellationToken)
    {
        try
        {
            if (request.Decision == GateOperationDecision.Denied)
            {
                if (string.IsNullOrWhiteSpace(request.Reason))
                {
                    return BadRequest(new { message = "Reason is required when decision is Denied." });
                }

                if (request.Reason!.Trim().Length > 200)
                {
                    return BadRequest(new { message = "Reason cannot exceed 200 characters." });
                }

                if (!string.IsNullOrWhiteSpace(request.Notes) && request.Notes.Trim().Length > 2000)
                {
                    return BadRequest(new { message = "Notes cannot exceed 2000 characters." });
                }
            }

            await using var tx = await _db.Database.BeginTransactionAsync(cancellationToken);

            var appt = await _db.Appointments
                .AsNoTracking()
                .Include(x => x.Vehicle)
                .ThenInclude(v => v!.Driver)
                .FirstOrDefaultAsync(x => x.Id == appointmentId, cancellationToken);

            if (appt is null) return NotFound();

            if (actionType == GateOperationActionType.CheckIn && request.Decision == GateOperationDecision.Approved)
            {
                Guid? vehicleId = appt.VehicleId;

                if (!vehicleId.HasValue)
                {
                    var exceptionVehicleNumber = await _db.ExceptionEntries
                        .AsNoTracking()
                        .Where(x => x.AppointmentId == appt.Id)
                        .Select(x => x.VehicleNumber)
                        .FirstOrDefaultAsync(cancellationToken);

                    if (!string.IsNullOrWhiteSpace(exceptionVehicleNumber))
                    {
                        var trimmed = exceptionVehicleNumber.Trim();
                        vehicleId = await _db.Vehicles
                            .AsNoTracking()
                            .Where(v => v.VehicleNumber != null && v.VehicleNumber.ToLower() == trimmed.ToLower())
                            .Select(v => (Guid?)v.Id)
                            .FirstOrDefaultAsync(cancellationToken);
                    }
                }

                if (vehicleId.HasValue)
                {
                    var otherCheckedInExists = await _db.Appointments
                        .AsNoTracking()
                        .AnyAsync(
                            a => a.VehicleId == vehicleId.Value
                                && a.Id != appointmentId
                                && a.Status == AppointmentStatus.CheckedIn,
                            cancellationToken);

                    if (otherCheckedInExists)
                    {
                        return Conflict(new { message = "This vehicle already has an active CheckedIn appointment. Check-out/complete the other appointment before checking in again." });
                    }
                }
            }

            // Prevent duplicates: one decision per action per appointment.
            var alreadyDecided = await _db.GateOperationEvents
                .AsNoTracking()
                .AnyAsync(x => x.AppointmentId == appointmentId && x.ActionType == actionType, cancellationToken);

            if (alreadyDecided)
            {
                return Conflict(new { message = "A decision for this gate action has already been recorded." });
            }

            var nowUtc = DateTime.UtcNow;
            var actorUserId = GetActorUserId();
            var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
            var gateNameSnapshot = string.IsNullOrWhiteSpace(appt.GateName) ? "Main Gate" : appt.GateName.Trim();

            var newStatus = ResolveAppointmentStatus(actionType, request.Decision);
            var reason = request.Decision == GateOperationDecision.Denied ? request.Reason?.Trim() : null;
            var notes = request.Decision == GateOperationDecision.Denied ? request.Notes?.Trim() : null;

            // Atomic update guarded by expected current state.
            // This avoids EF optimistic concurrency issues and ensures we only advance valid state transitions.
            int updated;
            if (actionType == GateOperationActionType.CheckIn)
            {
                updated = await _db.Database.ExecuteSqlInterpolatedAsync(
                    $@"UPDATE ""Appointments"" SET ""Status"" = {(int)newStatus}, ""UpdatedAt"" = {nowUtc} WHERE ""Id"" = {appointmentId} AND ""Status"" IN ({(int)AppointmentStatus.Scheduled}, {(int)AppointmentStatus.Rescheduled})",
                    cancellationToken);
            }
            else
            {
                updated = await _db.Database.ExecuteSqlInterpolatedAsync(
                    $@"UPDATE ""Appointments"" SET ""Status"" = {(int)newStatus}, ""UpdatedAt"" = {nowUtc} WHERE ""Id"" = {appointmentId} AND ""Status"" IN ({(int)AppointmentStatus.CheckedIn}, {(int)AppointmentStatus.Completed})",
                    cancellationToken);
            }

            if (updated == 0)
            {
                var currentStatus = await _db.Appointments
                    .AsNoTracking()
                    .Where(x => x.Id == appointmentId)
                    .Select(x => x.Status)
                    .FirstOrDefaultAsync(cancellationToken);

                if (actionType == GateOperationActionType.CheckIn)
                {
                    if (currentStatus != AppointmentStatus.Scheduled && currentStatus != AppointmentStatus.Rescheduled)
                    {
                        return BadRequest(new { message = "Gate check-in is only allowed for Scheduled/Rescheduled appointments." });
                    }
                }
                else
                {
                    if (currentStatus != AppointmentStatus.CheckedIn && currentStatus != AppointmentStatus.Completed)
                    {
                        return BadRequest(new { message = "Gate check-out is only allowed after a successful check-in and dock completion." });
                    }
                }

                return Conflict(new { message = "The appointment was updated by another operation. Please refresh and try again." });
            }

            if (actionType == GateOperationActionType.CheckIn && request.Decision == GateOperationDecision.Approved)
            {
                Vehicle? vehicle = null;

                if (appt.VehicleId.HasValue)
                {
                    vehicle = await _db.Vehicles
                        .FirstOrDefaultAsync(v => v.Id == appt.VehicleId.Value, cancellationToken);
                }
                else
                {
                    var exceptionVehicleNumber = await _db.ExceptionEntries
                        .AsNoTracking()
                        .Where(x => x.AppointmentId == appt.Id)
                        .Select(x => x.VehicleNumber)
                        .FirstOrDefaultAsync(cancellationToken);

                    if (!string.IsNullOrWhiteSpace(exceptionVehicleNumber))
                    {
                        var trimmed = exceptionVehicleNumber.Trim();
                        vehicle = await _db.Vehicles
                            .FirstOrDefaultAsync(v => v.VehicleNumber != null && v.VehicleNumber.ToLower() == trimmed.ToLower(), cancellationToken);
                    }
                }

                if (vehicle != null)
                {
                    vehicle.DockId = null;
                    vehicle.YardSectionId = null;
                    if (vehicle.Status == VehicleStatus.Departed)
                    {
                        vehicle.Status = VehicleStatus.InQueue;
                    }
                    vehicle.UpdatedAt = nowUtc;
                }
            }

            if (actionType == GateOperationActionType.CheckOut && request.Decision == GateOperationDecision.Approved)
            {
                Vehicle? vehicle = null;

                if (appt.VehicleId.HasValue)
                {
                    vehicle = await _db.Vehicles
                        .FirstOrDefaultAsync(v => v.Id == appt.VehicleId.Value, cancellationToken);
                }
                else
                {
                    var exceptionVehicleNumber = await _db.ExceptionEntries
                        .AsNoTracking()
                        .Where(x => x.AppointmentId == appt.Id)
                        .Select(x => x.VehicleNumber)
                        .FirstOrDefaultAsync(cancellationToken);

                    if (!string.IsNullOrWhiteSpace(exceptionVehicleNumber))
                    {
                        var trimmed = exceptionVehicleNumber.Trim();
                        vehicle = await _db.Vehicles
                            .FirstOrDefaultAsync(v => v.VehicleNumber != null && v.VehicleNumber.ToLower() == trimmed.ToLower(), cancellationToken);
                    }
                }

                if (vehicle != null)
                {
                    var fromDockId = vehicle.DockId;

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
                }
            }

            _db.GateOperationEvents.Add(new GateOperationEvent
            {
                Id = Guid.NewGuid(),
                AppointmentId = appt.Id,
                ActionType = actionType,
                Decision = request.Decision,
                Reason = reason,
                Notes = string.IsNullOrWhiteSpace(notes) ? null : notes,
                ActorUserId = actorUserId,
                ActorRole = actorRole,
                GateNameSnapshot = gateNameSnapshot,
                OccurredAtUtc = nowUtc,
                CreatedAtUtc = nowUtc
            });

            _db.AppointmentHistoryItems.Add(new AppointmentHistoryItem
            {
                Id = Guid.NewGuid(),
                AppointmentId = appt.Id,
                Status = newStatus,
                AtUtc = nowUtc,
                Note = BuildHistoryNote(actionType, request.Decision, reason, notes),
                CreatedAtUtc = nowUtc
            });

            await _db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Another request updated/deleted the appointment between read and write.
            // Return a clean error so the frontend can refresh and show the latest state.
            return Conflict(new { message = "The appointment was updated by another operation. Please refresh and try again." });
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException pg && pg.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            // Race condition: unique constraint on (AppointmentId, ActionType).
            return Conflict(new { message = "A decision for this gate action has already been recorded." });
        }

        var apptForResponse = await _db.Appointments
            .Include(x => x.History)
            .Include(x => x.Vehicle)
            .ThenInclude(v => v!.Driver)
            .FirstAsync(x => x.Id == appointmentId, cancellationToken);

        var exceptionSnapshot = await _db.ExceptionEntries
            .AsNoTracking()
            .Where(x => x.AppointmentId == appointmentId)
            .Select(x => new { x.VehicleNumber, x.DriverName })
            .FirstOrDefaultAsync(cancellationToken);

        var truckId = apptForResponse.Vehicle != null
            ? apptForResponse.Vehicle.VehicleNumber
            : (!string.IsNullOrWhiteSpace(exceptionSnapshot?.VehicleNumber)
                ? exceptionSnapshot!.VehicleNumber!
                : (apptForResponse.VehicleId.HasValue ? apptForResponse.VehicleId.Value.ToString() : "Unassigned"));

        var driverName = apptForResponse.Vehicle != null && apptForResponse.Vehicle.Driver != null
            ? apptForResponse.Vehicle.Driver.FullName
            : (!string.IsNullOrWhiteSpace(exceptionSnapshot?.DriverName)
                ? exceptionSnapshot!.DriverName!
                : "Unassigned");

        return Ok(new AppointmentDto(
            apptForResponse.Id.ToString(),
            apptForResponse.Code,
            apptForResponse.VehicleId.HasValue ? apptForResponse.VehicleId.Value.ToString() : null,
            apptForResponse.GateName,
            apptForResponse.Status,
            apptForResponse.ScheduledStartUtc,
            apptForResponse.ScheduledEndUtc,
            truckId,
            driverName,
            apptForResponse.CargoType,
            apptForResponse.Notes,
            apptForResponse.History
                .OrderByDescending(h => h.AtUtc)
                .Select(h => new AppointmentHistoryItemDto(h.Status, h.AtUtc, h.Note))
                .ToList()));
    }

    private static AppointmentStatus ResolveAppointmentStatus(GateOperationActionType actionType, GateOperationDecision decision)
    {
        if (actionType == GateOperationActionType.CheckIn)
        {
            return decision == GateOperationDecision.Approved
                ? AppointmentStatus.CheckedIn
                : AppointmentStatus.CheckedInDenied;
        }

        return decision == GateOperationDecision.Approved
            ? AppointmentStatus.CheckedOut
            : AppointmentStatus.CheckedOutDenied;
    }

    private static string? BuildHistoryNote(GateOperationActionType actionType, GateOperationDecision decision, string? reason, string? notes)
    {
        var actionLabel = actionType == GateOperationActionType.CheckIn ? "Gate Check-In" : "Gate Check-Out";
        var decisionLabel = decision == GateOperationDecision.Approved ? "Approved" : "Denied";

        if (decision == GateOperationDecision.Approved)
        {
            return $"{actionLabel} {decisionLabel}";
        }

        var suffix = string.IsNullOrWhiteSpace(reason) ? string.Empty : $": {reason.Trim()}";
        if (!string.IsNullOrWhiteSpace(notes))
        {
            suffix = string.IsNullOrWhiteSpace(suffix) ? $": {notes.Trim()}" : $"{suffix}. {notes.Trim()}";
        }

        return $"{actionLabel} {decisionLabel}{suffix}";
    }

    private Guid GetActorUserId()
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        _ = Guid.TryParse(sub, out var id);
        return id;
    }
}
