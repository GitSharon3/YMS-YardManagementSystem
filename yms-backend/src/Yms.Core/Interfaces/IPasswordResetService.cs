namespace Yms.Core.Interfaces;

public interface IPasswordResetService
{
    Task RequestOtpAsync(string email, CancellationToken cancellationToken);
    Task VerifyOtpAsync(string email, string otp, CancellationToken cancellationToken);
    Task ResetPasswordAsync(string email, string otp, string newPassword, CancellationToken cancellationToken);
}
