using Yms.Core.Dtos.Auth;

namespace Yms.Core.Interfaces;

public interface ITwoFactorAuthService
{
    Task<TwoFactorSetupResponseDto> GetSetupStatusAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<bool> EnableTwoFactorAsync(Guid userId, string code, CancellationToken cancellationToken = default);
    Task<bool> DisableTwoFactorAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<bool> SendTwoFactorCodeAsync(Guid userId, string email, CancellationToken cancellationToken = default);
    Task<bool> VerifyTwoFactorCodeAsync(Guid userId, string code, CancellationToken cancellationToken = default);
}
