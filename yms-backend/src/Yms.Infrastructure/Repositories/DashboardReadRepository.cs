using Microsoft.EntityFrameworkCore;

using Yms.Core.Dtos.Dashboard;
using Yms.Core.Enums;
using Yms.Core.Interfaces;
using Yms.Infrastructure.Data;

namespace Yms.Infrastructure.Repositories;

public sealed class DashboardReadRepository : IDashboardReadRepository
{
    private readonly YmsDbContext _db;

    public DashboardReadRepository(YmsDbContext db)
    {
        _db = db;
    }

    public async Task<DashboardOverviewDto> GetOverviewAsync(DateTime nowUtc, TimeSpan upcomingWindow, CancellationToken cancellationToken)
    {
        var upcomingUntilUtc = nowUtc.Add(upcomingWindow);
        var recentFromUtc = nowUtc.AddHours(-24);

        // Self-heal: only clear yard/dock assignments for vehicles that are actually departed
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $@"UPDATE ""Vehicles"" v
                   SET ""DockId"" = NULL,
                       ""YardSectionId"" = NULL,
                       ""UpdatedAt"" = {nowUtc}
                 WHERE (v.""DockId"" IS NOT NULL OR v.""YardSectionId"" IS NOT NULL)
                   AND v.""Status"" = {(int)VehicleStatus.Departed}",
            cancellationToken);

        var trucksInYard = await _db.Vehicles
            .CountAsync(x => x.YardSectionId != null || x.DockId != null, 
                cancellationToken);

        var gateQueue = await _db.Vehicles
            .CountAsync(x => !x.IsTemporary && x.Status == VehicleStatus.InQueue, cancellationToken);

        var gateCheckInsLast24h = await _db.GateOperationEvents
            .AsNoTracking()
            .CountAsync(
                x => x.OccurredAtUtc >= recentFromUtc
                    && x.ActionType == GateOperationActionType.CheckIn
                    && x.Decision == GateOperationDecision.Approved,
                cancellationToken);

        var gateCheckOutsLast24h = await _db.GateOperationEvents
            .AsNoTracking()
            .CountAsync(
                x => x.OccurredAtUtc >= recentFromUtc
                    && x.ActionType == GateOperationActionType.CheckOut
                    && x.Decision == GateOperationDecision.Approved,
                cancellationToken);

        var recentGateActivities = gateCheckInsLast24h + gateCheckOutsLast24h;

        var mainYardId = await _db.Yards
            .AsNoTracking()
            .Where(x => x.Name.ToLower() == "main yard")
            .Select(x => (Guid?)x.Id)
            .FirstOrDefaultAsync(cancellationToken);

        var occupiedDockIds = await _db.Vehicles
            .AsNoTracking()
            .Where(v => v.DockId.HasValue)
            .Select(v => v.DockId!.Value)
            .Distinct()
            .ToListAsync(cancellationToken);

        var availableDocks = mainYardId.HasValue
            ? await _db.Docks.CountAsync(x => x.YardId == mainYardId.Value && x.Status != DockStatus.Maintenance && !occupiedDockIds.Contains(x.Id), cancellationToken)
            : await _db.Docks.CountAsync(x => x.Status != DockStatus.Maintenance && !occupiedDockIds.Contains(x.Id), cancellationToken);

        var upcomingStatuses = new[] { AppointmentStatus.Scheduled, AppointmentStatus.Rescheduled };

        var upcomingAppointmentsCount = await _db.Appointments
            .CountAsync(
                x => x.ScheduledEndUtc >= nowUtc
                    && x.ScheduledStartUtc <= upcomingUntilUtc
                    && upcomingStatuses.Contains(x.Status),
                cancellationToken);

        // Only count capacity from Main Yard sections
        var totalCapacity = mainYardId.HasValue
            ? await _db.YardSections.Where(x => x.YardId == mainYardId.Value).SumAsync(x => (int?)x.Capacity, cancellationToken) ?? 0
            : await _db.YardSections.SumAsync(x => (int?)x.Capacity, cancellationToken) ?? 0;
        var allocated = await _db.Vehicles
            .CountAsync(x => x.YardSectionId != null, cancellationToken);

        var maintenance = await _db.Docks.CountAsync(x => x.Status == DockStatus.Maintenance, cancellationToken);
        var available = Math.Max(0, totalCapacity - allocated);

        var vehicles = await _db.Vehicles
            .AsNoTracking()
            .Where(x => !x.IsTemporary)
            .Include(x => x.Driver)
            .Include(x => x.Dock)
            .Include(x => x.YardSection)
            .OrderByDescending(x => x.CreatedAtUtc)
            .Take(50)
            .Select(x => new VehicleStatusRowDto(
                x.VehicleNumber,
                x.Type.ToString(),
                x.Status.ToString(),
                x.Dock != null ? x.Dock.Name : (x.YardSection != null ? x.YardSection.Name : "-"),
                x.Driver != null ? (x.Driver.FirstName + " " + x.Driver.LastName).Trim() : "-"))
            .ToListAsync(cancellationToken);

        // Missed appointments rule (authoritative at read time):
        // If an appointment window has fully elapsed and it is still Scheduled/Rescheduled,
        // we treat it as Missed even if the background job hasn't persisted the status yet.
        var missedLikeStatuses = new[] { AppointmentStatus.Scheduled, AppointmentStatus.Rescheduled };

        var scheduledCount = await _db.Appointments
            .AsNoTracking()
            .CountAsync(x => x.Status == AppointmentStatus.Scheduled && x.ScheduledEndUtc >= nowUtc, cancellationToken);

        var checkedInCount = await _db.Appointments
            .AsNoTracking()
            .CountAsync(x => x.Status == AppointmentStatus.CheckedIn, cancellationToken);

        var completedCount = await _db.Appointments
            .AsNoTracking()
            .CountAsync(x => x.Status == AppointmentStatus.Completed, cancellationToken);

        var cancelledCount = await _db.Appointments
            .AsNoTracking()
            .CountAsync(x => x.Status == AppointmentStatus.Cancelled, cancellationToken);

        var missedCount = await _db.Appointments
            .AsNoTracking()
            .CountAsync(
                x => x.Status == AppointmentStatus.Missed || (x.ScheduledEndUtc < nowUtc && missedLikeStatuses.Contains(x.Status)),
                cancellationToken);

        var distribution = new AppointmentStatusDistributionDto(
            Scheduled: scheduledCount,
            CheckedIn: checkedInCount,
            Completed: completedCount,
            Missed: missedCount,
            Cancelled: cancelledCount);

        var upcomingAppointments = await _db.Appointments
            .AsNoTracking()
            .Include(x => x.Vehicle)
            .ThenInclude(v => v!.Dock)
            .Include(x => x.Vehicle)
            .ThenInclude(v => v!.Driver)
            .Where(x => x.ScheduledEndUtc >= nowUtc && x.ScheduledStartUtc <= upcomingUntilUtc && upcomingStatuses.Contains(x.Status))
            .OrderBy(x => x.ScheduledStartUtc)
            .Take(6)
            .Select(x => new UpcomingAppointmentDto(
                x.Id,
                x.ScheduledStartUtc,
                x.ScheduledEndUtc,
                x.Status.ToString(),
                x.Vehicle != null ? x.Vehicle.VehicleNumber : null,
                x.Vehicle != null && x.Vehicle.Driver != null ? x.Vehicle.Driver.FullName : null,
                string.IsNullOrWhiteSpace(x.GateName) ? null : x.GateName,
                x.Vehicle != null && x.Vehicle.Dock != null ? x.Vehicle.Dock.Name : null))
            .ToListAsync(cancellationToken);

        var recentActivity = new List<ActivityFeedItemDto>();

        var kpis = new DashboardKpisDto(
            TrucksInYard: trucksInYard,
            GateQueue: gateQueue,
            RecentGateActivities: recentGateActivities,
            GateCheckInsLast24h: gateCheckInsLast24h,
            GateCheckOutsLast24h: gateCheckOutsLast24h,
            AvailableDocks: availableDocks,
            UpcomingAppointments: upcomingAppointmentsCount);

        return new DashboardOverviewDto(
            Kpis: kpis,
            YardCapacity: new YardCapacityDto(Allocated: allocated, Available: available, Maintenance: maintenance),
            Vehicles: vehicles,
            AppointmentsDistribution: distribution,
            UpcomingAppointments: upcomingAppointments,
            RecentActivity: recentActivity);
    }
}
