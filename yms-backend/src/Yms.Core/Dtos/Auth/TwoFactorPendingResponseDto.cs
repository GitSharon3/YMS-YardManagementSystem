namespace Yms.Core.Dtos.Auth;

/// <summary>
/// Response when 2FA is required to complete login
/// </summary>
public sealed record TwoFactorPendingResponseDto(
    bool RequiresTwoFactor,
    string UserId,
    string Message);
