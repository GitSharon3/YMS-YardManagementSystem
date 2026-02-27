using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Yms.Core.Dtos.Dashboard;
using Yms.Core.Enums;
using Yms.Core.Interfaces;

namespace Yms.Api.Controllers;

/// <summary>
/// Controller for dashboard overview and statistics.
/// </summary>
[ApiController]
[Route("api/dashboard")]
[Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.YardJockey)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.Driver)}")]
public sealed class DashboardController : ControllerBase
{
    private readonly IDashboardService _dashboard;

    public DashboardController(IDashboardService dashboard)
    {
        _dashboard = dashboard ?? throw new ArgumentNullException(nameof(dashboard));
    }

    /// <summary>
    /// Gets dashboard overview statistics.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>Dashboard overview data</returns>
    [HttpGet("overview")]
    [Authorize(Roles = $"{nameof(UserRole.Admin)},{nameof(UserRole.YardManager)},{nameof(UserRole.Operator)},{nameof(UserRole.YardJockey)},{nameof(UserRole.ViewOnly)},{nameof(UserRole.GateSecurity)},{nameof(UserRole.Driver)}")]
    public async Task<ActionResult<DashboardOverviewDto>> GetOverview(CancellationToken cancellationToken = default)
    {
        var dto = await _dashboard.GetOverviewAsync(cancellationToken);
        return Ok(dto);
    }
}
