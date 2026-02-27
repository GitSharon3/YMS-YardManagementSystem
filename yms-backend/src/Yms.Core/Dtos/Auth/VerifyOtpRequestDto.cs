namespace Yms.Core.Dtos.Auth;

public sealed record VerifyOtpRequestDto(string Email, string Otp);
