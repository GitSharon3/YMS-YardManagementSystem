using Yms.Core.Common;

namespace Yms.Core.Entities;

public sealed class PasswordResetOtp : EntityBase
{
    public string Email { get; set; } = string.Empty;

    public byte[] OtpHash { get; set; } = Array.Empty<byte>();
    public byte[] OtpSalt { get; set; } = Array.Empty<byte>();

    public DateTime ExpiresAtUtc { get; set; }

    public DateTime? VerifiedAtUtc { get; set; }
    public DateTime? ConsumedAtUtc { get; set; }

    public int AttemptCount { get; set; }
}
