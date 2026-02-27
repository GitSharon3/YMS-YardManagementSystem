namespace Yms.Core.Dtos.Auth;

public sealed record ResetPasswordRequestDto(string Email, string Otp, string NewPassword, string ConfirmPassword);
