using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;

using Yms.Core.Entities;
using Yms.Core.Enums;
using Yms.Infrastructure.Data;

namespace Yms.Infrastructure.Jobs;

public sealed class AutoMissedAppointmentsService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<AutoMissedAppointmentsService> _logger;

    public AutoMissedAppointmentsService(IServiceScopeFactory scopeFactory, ILogger<AutoMissedAppointmentsService> logger)
    {
        _scopeFactory = scopeFactory ?? throw new ArgumentNullException(nameof(scopeFactory));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Auto-miss appointments service started");
        var delay = TimeSpan.FromMinutes(1);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await MarkMissedAsync(stoppingToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Auto-miss job failed");
            }

            try
            {
                await Task.Delay(delay, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }

        _logger.LogInformation("Auto-miss appointments service stopped");
    }

    private async Task MarkMissedAsync(CancellationToken cancellationToken)
    {
        await using var scope = _scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<YmsDbContext>();

        var nowUtc = DateTime.UtcNow;

        List<Appointment> candidates;
        try
        {
            candidates = await db.Appointments
                .Include(a => a.History)
                .Where(a => a.ScheduledEndUtc < nowUtc)
                .Where(a => a.Status == AppointmentStatus.Scheduled || a.Status == AppointmentStatus.Rescheduled)
                .OrderBy(a => a.ScheduledEndUtc)
                .Take(250)
                .ToListAsync(cancellationToken);
        }
        catch (PostgresException ex) when (ex.SqlState == "42P01")
        {
            // Missing schema/table; keep the job from crashing in demo environments.
            return;
        }
        catch (Exception ex) when (ex.InnerException is PostgresException { SqlState: "42P01" })
        {
            return;
        }

        if (candidates.Count == 0)
        {
            _logger.LogDebug("Auto-miss job: no appointments to mark as Missed");
            return;
        }

        foreach (var appt in candidates)
        {
            appt.Status = AppointmentStatus.Missed;
            appt.UpdatedAt = nowUtc;

            appt.History.Add(new AppointmentHistoryItem
            {
                Id = Guid.NewGuid(),
                AppointmentId = appt.Id,
                Status = AppointmentStatus.Missed,
                AtUtc = nowUtc,
                Note = "Auto-marked as Missed: scheduled window elapsed",
                CreatedAtUtc = nowUtc
            });
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("Auto-miss job marked {CandidateCount} appointment(s) as Missed", candidates.Count);
        }
        catch (DbUpdateConcurrencyException duce)
        {
            _logger.LogWarning(duce, "Auto-miss job encountered concurrency while marking {CandidateCount} appointments as Missed", candidates.Count);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Auto-miss job failed to save {CandidateCount} appointments as Missed", candidates.Count);
        }
    }
}
