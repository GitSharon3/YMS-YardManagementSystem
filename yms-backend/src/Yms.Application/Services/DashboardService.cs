using Microsoft.Extensions.Configuration;

using Yms.Core.Dtos.Dashboard;
using Yms.Core.Interfaces;

namespace Yms.Application.Services;

/// <summary>
/// Service for retrieving dashboard overview data and statistics.
/// </summary>
public sealed class DashboardService : IDashboardService
{
    private readonly IDashboardReadRepository _dashboard;
    private readonly IConfiguration _configuration;

    public DashboardService(IDashboardReadRepository dashboard, IConfiguration configuration)
    {
        _dashboard = dashboard;
        _configuration = configuration;
    }

    /// <summary>
    /// Gets the dashboard overview with appointment statistics and upcoming arrivals.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>Dashboard overview data</returns>
    public async Task<DashboardOverviewDto> GetOverviewAsync(CancellationToken cancellationToken)
    {
        var nowUtc = DateTime.UtcNow;

        var minutes = _configuration.GetValue<int?>("Dashboard:UpcomingWindowMinutes") ?? (7 * 24 * 60);
        var window = TimeSpan.FromMinutes(minutes);

        return await _dashboard.GetOverviewAsync(nowUtc, window, cancellationToken);
    }
}
