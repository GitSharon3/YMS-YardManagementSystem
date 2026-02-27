using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Yms.Core.Dtos.Appointments;
using Yms.Core.Dtos.ExceptionEntries;
using Yms.Core.Entities;
using Yms.Core.Enums;
using Yms.Infrastructure.Data;

namespace Yms.Api.Controllers;

/// <summary>
/// Controller for managing exception entries for appointments with incomplete vehicle or driver information.
/// </summary>
[ApiController]
[Route("api/exception-entries")]
[Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.YardJockey)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.Driver)}")]
public sealed class ExceptionEntriesController : ControllerBase
{
    private readonly YmsDbContext _db;

    public ExceptionEntriesController(YmsDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    /// <summary>
    /// Gets an exception entry by ID.
    /// </summary>
    /// <param name="id">The exception entry ID</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>The exception entry</returns>
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ExceptionEntryDto>> GetById(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await _db.ExceptionEntries
            .AsNoTracking()
            .Include(x => x.Appointment)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

        if (item is null) return NotFound();
        if (item.Appointment is null) return NotFound();

        return Ok(ToDto(item, item.Appointment));
    }

    /// <summary>
    /// Gets an exception entry by appointment ID.
    /// </summary>
    /// <param name="appointmentId">The appointment ID</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>The exception entry</returns>
    [HttpGet("by-appointment/{appointmentId:guid}")]
    public async Task<ActionResult<ExceptionEntryDto>> GetByAppointmentId(Guid appointmentId, CancellationToken cancellationToken = default)
    {
        var item = await _db.ExceptionEntries
            .AsNoTracking()
            .Include(x => x.Appointment)
            .FirstOrDefaultAsync(x => x.AppointmentId == appointmentId, cancellationToken);

        if (item is null) return NotFound();
        if (item.Appointment is null) return NotFound();

        return Ok(ToDto(item, item.Appointment));
    }

    /// <summary>
    /// Creates a new exception entry for an appointment.
    /// </summary>
    /// <param name="request">The create request</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>The created exception entry</returns>
    [HttpPost]
    public async Task<ActionResult<CreateExceptionEntryResponseDto>> Create(
        [FromBody] CreateExceptionEntryRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Reason)) return BadRequest(new { message = "Reason is required." });
        if (request.Reason.Trim().Length > 80) return BadRequest(new { message = "Reason cannot exceed 80 characters." });

        if (string.IsNullOrWhiteSpace(request.Notes)) return BadRequest(new { message = "Notes is required." });
        if (request.Notes.Trim().Length > 2000) return BadRequest(new { message = "Notes cannot exceed 2000 characters." });

        if (!string.IsNullOrWhiteSpace(request.VehicleNumber) && request.VehicleNumber.Trim().Length > 40)
        {
            return BadRequest(new { message = "Vehicle number cannot exceed 40 characters." });
        }

        if (!string.IsNullOrWhiteSpace(request.DriverName) && request.DriverName.Trim().Length > 160)
        {
            return BadRequest(new { message = "Driver name cannot exceed 160 characters." });
        }

        if (!string.IsNullOrWhiteSpace(request.DriverMobile) && request.DriverMobile.Trim().Length > 30)
        {
            return BadRequest(new { message = "Driver mobile cannot exceed 30 characters." });
        }

        if (!string.IsNullOrWhiteSpace(request.DriverIdProof) && request.DriverIdProof.Trim().Length > 120)
        {
            return BadRequest(new { message = "Driver ID proof cannot exceed 120 characters." });
        }

        var nowUtc = DateTime.UtcNow;

        var startUtc = request.ScheduledStartUtc ?? nowUtc;
        var endUtc = request.ScheduledEndUtc ?? nowUtc.AddHours(2);
        if (endUtc <= startUtc) return BadRequest(new { message = "Scheduled time window is invalid." });

        var cargoType = string.IsNullOrWhiteSpace(request.CargoType) ? "Exception" : request.CargoType.Trim();
        if (cargoType.Length > 80) return BadRequest(new { message = "Cargo type cannot exceed 80 characters." });

        var actorUserId = GetActorUserId();
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;

        var gateName = string.IsNullOrWhiteSpace(request.GateName) ? null : request.GateName.Trim();
        if (gateName is not null && gateName.Length > 80) return BadRequest(new { message = "Gate name cannot exceed 80 characters." });

        await using var tx = await _db.Database.BeginTransactionAsync(cancellationToken);

        var appointmentCode = await GenerateNextExceptionAppointmentCodeAsync(cancellationToken);

        var createdAppt = new Appointment
        {
            Id = Guid.NewGuid(),
            Code = appointmentCode,
            VehicleId = null,
            GateName = gateName,
            ScheduledStartUtc = startUtc,
            ScheduledEndUtc = endUtc,
            CargoType = cargoType,
            Priority = AppointmentPriority.High,
            Notes = request.Notes.Trim(),
            Status = AppointmentStatus.Scheduled,
            CreatedAtUtc = nowUtc
        };

        var historyNote = $"Exception Entry Created: {request.Reason.Trim()}. {request.Notes.Trim()}";
        if (historyNote.Length > 1000) historyNote = historyNote[..1000];

        createdAppt.History.Add(new AppointmentHistoryItem
        {
            Id = Guid.NewGuid(),
            AppointmentId = createdAppt.Id,
            Status = AppointmentStatus.Scheduled,
            AtUtc = nowUtc,
            Note = historyNote,
            CreatedAtUtc = nowUtc
        });

        var entry = new ExceptionEntry
        {
            Id = Guid.NewGuid(),
            AppointmentId = createdAppt.Id,
            CreatedByUserId = actorUserId,
            CreatedByRole = actorRole,
            GateNameSnapshot = gateName,
            VehicleRegistered = request.VehicleRegistered,
            VehicleNumber = string.IsNullOrWhiteSpace(request.VehicleNumber) ? null : request.VehicleNumber.Trim(),
            VehicleType = request.VehicleType,
            DriverVerified = request.DriverVerified,
            DriverName = string.IsNullOrWhiteSpace(request.DriverName) ? null : request.DriverName.Trim(),
            DriverMobile = string.IsNullOrWhiteSpace(request.DriverMobile) ? null : request.DriverMobile.Trim(),
            DriverIdProof = string.IsNullOrWhiteSpace(request.DriverIdProof) ? null : request.DriverIdProof.Trim(),
            Reason = request.Reason.Trim(),
            Notes = request.Notes.Trim(),
            IsClosed = false,
            CreatedAtUtc = nowUtc
        };

        _db.Appointments.Add(createdAppt);
        _db.ExceptionEntries.Add(entry);

        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var apptDto = new AppointmentDto(
            createdAppt.Id.ToString(),
            createdAppt.Code,
            null,
            createdAppt.GateName,
            createdAppt.Status,
            createdAppt.ScheduledStartUtc,
            createdAppt.ScheduledEndUtc,
            string.IsNullOrWhiteSpace(entry.VehicleNumber) ? "Unassigned" : entry.VehicleNumber,
            string.IsNullOrWhiteSpace(entry.DriverName) ? "Unassigned" : entry.DriverName,
            createdAppt.CargoType,
            createdAppt.Notes,
            createdAppt.History
                .OrderByDescending(h => h.AtUtc)
                .Select(h => new AppointmentHistoryItemDto(h.Status, h.AtUtc, h.Note))
                .ToList());

        var entryDto = new ExceptionEntryDto(
            entry.Id,
            entry.AppointmentId,
            createdAppt.Code,
            entry.CreatedAtUtc,
            entry.CreatedByUserId,
            entry.CreatedByRole,
            entry.GateNameSnapshot,
            entry.VehicleRegistered,
            entry.VehicleNumber,
            entry.VehicleType,
            entry.DriverVerified,
            entry.DriverName,
            entry.DriverMobile,
            entry.DriverIdProof,
            entry.Reason,
            entry.Notes,
            entry.IsClosed,
            entry.ClosedAtUtc,
            entry.ClosedByUserId,
            entry.ClosedByRole,
            entry.ClosureOutcome,
            entry.ConvertToPermanent,
            entry.ClosureRemarks);

        return Ok(new CreateExceptionEntryResponseDto(entryDto, apptDto));
    }

    private static ExceptionEntryDto ToDto(ExceptionEntry entry, Appointment appt)
        => new(
            entry.Id,
            entry.AppointmentId,
            appt.Code,
            entry.CreatedAtUtc,
            entry.CreatedByUserId,
            entry.CreatedByRole,
            entry.GateNameSnapshot,
            entry.VehicleRegistered,
            entry.VehicleNumber,
            entry.VehicleType,
            entry.DriverVerified,
            entry.DriverName,
            entry.DriverMobile,
            entry.DriverIdProof,
            entry.Reason,
            entry.Notes,
            entry.IsClosed,
            entry.ClosedAtUtc,
            entry.ClosedByUserId,
            entry.ClosedByRole,
            entry.ClosureOutcome,
            entry.ConvertToPermanent,
            entry.ClosureRemarks);

    private async Task<string> GenerateNextExceptionAppointmentCodeAsync(CancellationToken cancellationToken)
    {
        var prefix = "EXC-";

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
