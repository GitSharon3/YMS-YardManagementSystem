using Microsoft.EntityFrameworkCore;
using Yms.Core.Entities;
using Yms.Core.Interfaces;
using Yms.Infrastructure.Data;

namespace Yms.Infrastructure.Repositories;

public sealed class PasswordResetRepository : IPasswordResetRepository
{
    private readonly YmsDbContext _db;

    public PasswordResetRepository(YmsDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    public async Task InvalidateActiveOtpsAsync(string email, CancellationToken cancellationToken)
    {
        var normalized = email.Trim().ToLowerInvariant();
        var now = DateTime.UtcNow;

        var active = await _db.PasswordResetOtps
            .Where(x => x.Email == normalized && x.ConsumedAtUtc == null && x.ExpiresAtUtc > now)
            .ToListAsync(cancellationToken);

        if (active.Count == 0) return;

        foreach (var item in active)
        {
            item.ConsumedAtUtc = now;
            item.UpdatedAt = now;
        }

        await _db.SaveChangesAsync(cancellationToken);
    }

    public async Task<PasswordResetOtp> CreateAsync(PasswordResetOtp otp, CancellationToken cancellationToken)
    {
        await _db.PasswordResetOtps.AddAsync(otp, cancellationToken);
        await _db.SaveChangesAsync(cancellationToken);
        return otp;
    }

    public async Task<PasswordResetOtp?> GetLatestActiveAsync(string email, CancellationToken cancellationToken)
    {
        var normalized = email.Trim().ToLowerInvariant();
        var now = DateTime.UtcNow;

        return await _db.PasswordResetOtps
            .OrderByDescending(x => x.CreatedAtUtc)
            .FirstOrDefaultAsync(x => x.Email == normalized && x.ConsumedAtUtc == null && x.ExpiresAtUtc > now, cancellationToken);
    }

    public Task SaveChangesAsync(CancellationToken cancellationToken)
    {
        return _db.SaveChangesAsync(cancellationToken);
    }
}
