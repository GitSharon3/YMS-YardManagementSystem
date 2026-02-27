using Yms.Core.Common;

namespace Yms.Core.Entities;

public sealed class TwoFactorCode : EntityBase
{
    public Guid UserId { get; set; }
    public User? User { get; set; }

    public string Code { get; set; } = string.Empty;

    public byte[] CodeHash { get; set; } = Array.Empty<byte>();
    public byte[] CodeSalt { get; set; } = Array.Empty<byte>();

    public DateTime ExpiresAtUtc { get; set; }

    public DateTime? VerifiedAtUtc { get; set; }
    public DateTime? ConsumedAtUtc { get; set; }

    public int AttemptCount { get; set; }

    public bool IsConsumed => ConsumedAtUtc != null;
    public bool IsExpired => DateTime.UtcNow > ExpiresAtUtc;
    public bool IsVerified => VerifiedAtUtc != null;
}
