using AutoMapper;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

using Yms.Core.Interfaces;
using Yms.Application.Services;
using Yms.Application.Validation;

namespace Yms.Application;

/// <summary>
/// Extension methods for registering Application layer services in the dependency injection container.
/// </summary>
public static class DependencyInjection
{
    /// <summary>
    /// Adds Application layer services to the dependency injection container.
    /// </summary>
    /// <param name="services">The service collection</param>
    /// <returns>The service collection for chaining</returns>
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddAutoMapper(typeof(DependencyInjection).Assembly);

        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);

        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IPasswordResetService, PasswordResetService>();
        services.AddScoped<ITwoFactorAuthService, TwoFactorAuthService>();
        services.AddScoped<IUserService, UserService>();
        services.AddScoped<IYardService, YardService>();
        services.AddScoped<IDashboardService, DashboardService>();

        return services;
    }
}
