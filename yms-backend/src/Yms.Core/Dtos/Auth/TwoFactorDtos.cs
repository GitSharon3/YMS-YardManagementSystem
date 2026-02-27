namespace Yms.Core.Dtos.Auth;

public sealed record TwoFactorSetupResponseDto(
    bool IsEnabled,
    string? Secret,
    string QrCodeUri);

public sealed record TwoFactorVerifyRequestDto(
    string UserId,
    string Code);

public sealed record TwoFactorEnableRequestDto(
    string Code);

public sealed record TwoFactorLoginRequestDto(
    string UserId,
    string Code);
