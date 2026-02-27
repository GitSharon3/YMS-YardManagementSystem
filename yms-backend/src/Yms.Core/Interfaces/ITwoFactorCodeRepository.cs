using Yms.Core.Entities;

namespace Yms.Core.Interfaces;

public interface ITwoFactorCodeRepository
{
    Task<TwoFactorCode?> GetActiveCodeAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<TwoFactorCode?> GetByCodeHashAsync(Guid userId, byte[] codeHash, CancellationToken cancellationToken = default);
    Task CreateAsync(TwoFactorCode code, CancellationToken cancellationToken = default);
    Task UpdateAsync(TwoFactorCode code, CancellationToken cancellationToken = default);
    Task InvalidateAllCodesAsync(Guid userId, CancellationToken cancellationToken = default);
}
