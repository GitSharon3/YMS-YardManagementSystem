using Microsoft.EntityFrameworkCore;
using Yms.Core.Entities;
using Yms.Core.Interfaces;
using Yms.Infrastructure.Data;

namespace Yms.Infrastructure.Repositories;

public sealed class TwoFactorCodeRepository : ITwoFactorCodeRepository
{
    private readonly YmsDbContext _db;

    public TwoFactorCodeRepository(YmsDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    public async Task<TwoFactorCode?> GetActiveCodeAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        return await _db.TwoFactorCodes
            .AsNoTracking()
            .Where(c => c.UserId == userId && c.ConsumedAtUtc == null && c.ExpiresAtUtc > DateTime.UtcNow)
            .OrderByDescending(c => c.CreatedAtUtc)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<TwoFactorCode?> GetByCodeHashAsync(Guid userId, byte[] codeHash, CancellationToken cancellationToken = default)
    {
        return await _db.TwoFactorCodes
            .AsNoTracking()
            .Where(c => c.UserId == userId && c.CodeHash == codeHash && c.ConsumedAtUtc == null)
            .OrderByDescending(c => c.CreatedAtUtc)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task CreateAsync(TwoFactorCode code, CancellationToken cancellationToken = default)
    {
        _db.TwoFactorCodes.Add(code);
        await _db.SaveChangesAsync(cancellationToken);
    }

    public async Task UpdateAsync(TwoFactorCode code, CancellationToken cancellationToken = default)
    {
        _db.TwoFactorCodes.Update(code);
        await _db.SaveChangesAsync(cancellationToken);
    }

    public async Task InvalidateAllCodesAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var codes = await _db.TwoFactorCodes
            .Where(c => c.UserId == userId && c.ConsumedAtUtc == null)
            .ToListAsync(cancellationToken);

        foreach (var code in codes)
        {
            code.ConsumedAtUtc = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync(cancellationToken);
    }
}
