using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Yms.Core.Enums;
using Yms.Infrastructure.Data;

namespace Yms.Api.Controllers;

/// <summary>
/// Upcoming appointment for a gate
/// </summary>
public sealed record GateUpcomingAppointmentDto(
    Guid AppointmentId,
    string? AppointmentCode,
    string TruckId,
    string DriverName,
    DateTime ScheduledStartUtc,
    DateTime ScheduledEndUtc,
    string Status);

/// <summary>
/// Gate information and status
/// </summary>
public sealed record GateDto(
    Guid Id,
    string Name,
    string Status,
    string? CurrentVehicleNumber,
    string? CurrentDriverName,
    DateTime? LastActivityAt,
    int TodayEntryCount,
    int TodayExitCount,
    List<GateUpcomingAppointmentDto> UpcomingAppointments);

/// <summary>
/// Controller for gate status and information
/// </summary>
[ApiController]
[Route("api/gates")]
[Authorize]
public sealed class GatesController : ControllerBase
{
    private readonly YmsDbContext _db;
    public GatesController(YmsDbContext db) => _db = db ?? throw new ArgumentNullException(nameof(db));

    /// <summary>
    /// Gets all gates with real-time status based on current vehicle activity
    /// </summary>
    [HttpGet]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.ViewOnly)}")]
    public async Task<ActionResult<List<GateDto>>> GetAll(CancellationToken cancellationToken = default)
    {
        var nowUtc = DateTime.UtcNow;
        var todayStart = nowUtc.Date;

        // Define the four main gates
        var gateNames = new[] { "North", "South", "East", "West" };
        var gateIds = gateNames.Select((name, i) => (Id: Guid.NewGuid(), Name: name, Index: i)).ToList();

        // Get today's gate entry/exit counts from audit logs
        var todayEntries = await _db.VehicleAuditLogs
            .AsNoTracking()
            .Where(x => x.EventType == "Gate:Entry" && x.OccurredAtUtc >= todayStart)
            .CountAsync(cancellationToken);

        var todayExits = await _db.VehicleAuditLogs
            .AsNoTracking()
            .Where(x => x.EventType == "Gate:Exit" && x.OccurredAtUtc >= todayStart)
            .CountAsync(cancellationToken);

        // Get recent gate activity (last 30 minutes)
        var recentActivityCutoff = nowUtc.AddMinutes(-30);
        var recentActivities = await _db.VehicleAuditLogs
            .AsNoTracking()
            .Include(x => x.Vehicle)
            .Where(x => (x.EventType == "Gate:Entry" || x.EventType == "Gate:Exit") 
                && x.OccurredAtUtc >= recentActivityCutoff)
            .OrderByDescending(x => x.OccurredAtUtc)
            .Take(20)
            .Select(x => new { x.Vehicle!.VehicleNumber, x.ActorRole, x.OccurredAtUtc, x.EventType })
            .ToListAsync(cancellationToken);

        // Get checked-in vehicles waiting at gate
        var waitingAtGate = await _db.Appointments
            .AsNoTracking()
            .Include(a => a.Vehicle).ThenInclude(v => v!.Driver)
            .Where(a => a.Status == AppointmentStatus.CheckedIn && a.Vehicle != null)
            .Select(a => new { a.Vehicle!.VehicleNumber, a.Vehicle.Driver!.FullName, a.Vehicle.UpdatedAt })
            .ToListAsync(cancellationToken);

        System.Diagnostics.Debug.WriteLine($"Found {waitingAtGate.Count} checked-in vehicles waiting at gate");
        foreach (var v in waitingAtGate)
        {
            System.Diagnostics.Debug.WriteLine($"  - Vehicle: {v.VehicleNumber}, Driver: {v.FullName}");
        }

        // Get upcoming appointments (Scheduled or CheckedIn) for today and tomorrow
        // Filter to only include appointments with vehicles and drivers assigned
        var allUpcomingAppointments = await _db.Appointments
            .AsNoTracking()
            .Include(a => a.Vehicle).ThenInclude(v => v!.Driver)
            .Where(a => (a.Status == AppointmentStatus.Scheduled || a.Status == AppointmentStatus.CheckedIn)
                && a.ScheduledStartUtc >= todayStart
                && a.ScheduledStartUtc < todayStart.AddDays(2)
                && a.Vehicle != null
                && a.Vehicle.Driver != null)
            .OrderBy(a => a.ScheduledStartUtc)
            .Select(a => new
            {
                a.Id,
                a.Code,
                a.GateName,
                TruckId = a.Vehicle!.VehicleNumber,
                DriverName = a.Vehicle.Driver!.FullName,
                a.ScheduledStartUtc,
                a.ScheduledEndUtc,
                Status = a.Status.ToString()
            })
            .ToListAsync(cancellationToken);

        // Debug: Log how many appointments were found
        System.Diagnostics.Debug.WriteLine($"Found {allUpcomingAppointments.Count} upcoming appointments");

        // Build gate DTOs - distribute activity and appointments across gates
        var gates = gateNames.Select((name, i) =>
        {
            // Distribute waiting vehicles across gates
            var waitingVehicle = waitingAtGate.Skip(i).FirstOrDefault();
            
            // Get recent activity for this gate
            var recentForThisGate = recentActivities.Skip(i * 5).Take(5).FirstOrDefault();
            
            // Determine status based on activity
            string status;
            if (waitingVehicle != null)
                status = "Busy";
            else if (recentForThisGate != null && recentForThisGate.OccurredAtUtc >= nowUtc.AddMinutes(-10))
                status = "Open";
            else
                status = "Open";

            // Get upcoming appointments for this gate (filtered by GateName)
            var gateAppointments = allUpcomingAppointments
                .Where(a => a.GateName == name)
                .Select(a => new GateUpcomingAppointmentDto(
                    a.Id,
                    a.Code,
                    a.TruckId,
                    a.DriverName,
                    a.ScheduledStartUtc,
                    a.ScheduledEndUtc,
                    a.Status))
                .ToList();

            return new GateDto(
                Id: Guid.NewGuid(),
                Name: name,
                Status: status,
                CurrentVehicleNumber: waitingVehicle?.VehicleNumber,
                CurrentDriverName: waitingVehicle?.FullName,
                LastActivityAt: recentForThisGate?.OccurredAtUtc,
                TodayEntryCount: todayEntries / 4 + (i < todayEntries % 4 ? 1 : 0),
                TodayExitCount: todayExits / 4 + (i < todayExits % 4 ? 1 : 0),
                UpcomingAppointments: gateAppointments);
        }).ToList();

        return Ok(gates);
    }
}
