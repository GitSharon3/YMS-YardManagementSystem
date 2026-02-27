using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Yms.Core.Entities;
using Yms.Infrastructure.Data;

namespace Yms.Api.Controllers;

/// <summary>
/// Controller for managing vehicle activity logs and manual activity creation.
/// </summary>
[ApiController]
[Route("api/activities")]
[Authorize]
public sealed class ActivitiesController : ControllerBase
{
    private readonly YmsDbContext _db;

    public ActivitiesController(YmsDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    public sealed record ActivityDto(
        Guid Id,
        Guid VehicleId,
        string VehicleNumber,
        string Type,
        string? Notes,
        Guid ActorUserId,
        string ActorRole,
        DateTime OccurredAtUtc);

    public sealed record CreateActivityRequestDto(
        string VehicleNumber,
        string Type,
        string? Notes);

    /// <summary>
    /// Gets recent vehicle activities from audit logs.
    /// </summary>
    /// <param name="take">Number of records to return (1-500)</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>List of recent activities</returns>
    [HttpGet]
    public async Task<ActionResult<List<ActivityDto>>> GetRecent([FromQuery] int take = 250, CancellationToken cancellationToken = default)
    {
        take = Math.Clamp(take, 1, 500);

        var items = await _db.VehicleAuditLogs
            .AsNoTracking()
            .OrderByDescending(x => x.OccurredAtUtc)
            .Take(take)
            .Join(
                _db.Vehicles.AsNoTracking(),
                log => log.VehicleId,
                vehicle => vehicle.Id,
                (log, vehicle) => new ActivityDto(
                    log.Id,
                    log.VehicleId,
                    vehicle.VehicleNumber ?? string.Empty,
                    MapEventTypeToActivityType(log.EventType),
                    BuildNotes(log),
                    log.ActorUserId,
                    log.ActorRole ?? string.Empty,
                    log.OccurredAtUtc))
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    /// <summary>
    /// Creates a manual activity entry for a vehicle.
    /// </summary>
    /// <param name="request">The activity creation request</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>The created activity</returns>
    [HttpPost]
    [Authorize(Roles = "Admin,YardManager")]
    public async Task<ActionResult<ActivityDto>> Create([FromBody] CreateActivityRequestDto request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.VehicleNumber)) return BadRequest(new { message = "VehicleNumber is required" });
        if (string.IsNullOrWhiteSpace(request.Type)) return BadRequest(new { message = "Type is required" });

        var vn = request.VehicleNumber.Trim();
        var vnLower = vn.ToLowerInvariant();

        var vehicle = await _db.Vehicles
            .FirstOrDefaultAsync(v => v.VehicleNumber != null && v.VehicleNumber.ToLower() == vnLower, cancellationToken);

        if (vehicle is null) return NotFound(new { message = "Vehicle not found" });

        var nowUtc = DateTime.UtcNow;
        var actorUserId = GetActorUserId();
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;

        var log = new VehicleAuditLog
        {
            Id = Guid.NewGuid(),
            VehicleId = vehicle.Id,
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            EventType = $"ManualActivity:{request.Type.Trim()}",
            DetailsJson = JsonSerializer.Serialize(new { request.Notes }),
            OccurredAtUtc = nowUtc,
            CreatedAtUtc = nowUtc
        };

        _db.VehicleAuditLogs.Add(log);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new ActivityDto(
            log.Id,
            log.VehicleId,
            vehicle.VehicleNumber ?? vn,
            request.Type.Trim(),
            request.Notes,
            log.ActorUserId,
            log.ActorRole ?? string.Empty,
            log.OccurredAtUtc));
    }

    /// <summary>
    /// Maps an event type to a user-friendly activity type.
    /// </summary>
    private static string MapEventTypeToActivityType(string? eventType)
    {
        var e = (eventType ?? string.Empty).Trim();
        var lower = e.ToLowerInvariant();

        if (lower.Contains("docktoexit") || lower.Contains("depart")) return "Departure";
        if (lower.Contains("gate") || lower.Contains("arrival") || lower.Contains("vehiclecreated")) return "Arrival";
        if (lower.Contains("inspect")) return "Inspection";
        if (lower.Contains("check")) return "Yard Check";

        return "Yard Move";
    }

    /// <summary>
    /// Builds activity notes from audit log entry.
    /// </summary>
    private static string? BuildNotes(VehicleAuditLog log)
    {
        if (!string.IsNullOrWhiteSpace(log.EventType)) return log.EventType;
        return null;
    }

    /// <summary>
    /// Gets the current user's ID from claims.
    /// </summary>
    private Guid GetActorUserId()
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        _ = Guid.TryParse(sub, out var id);
        return id;
    }
}
