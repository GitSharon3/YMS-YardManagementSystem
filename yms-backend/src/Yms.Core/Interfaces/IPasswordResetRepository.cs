using Yms.Core.Entities;

namespace Yms.Core.Interfaces;

public interface IPasswordResetRepository
{
    Task InvalidateActiveOtpsAsync(string email, CancellationToken cancellationToken);
    Task<PasswordResetOtp> CreateAsync(PasswordResetOtp otp, CancellationToken cancellationToken);
    Task<PasswordResetOtp?> GetLatestActiveAsync(string email, CancellationToken cancellationToken);
    Task SaveChangesAsync(CancellationToken cancellationToken);
}
