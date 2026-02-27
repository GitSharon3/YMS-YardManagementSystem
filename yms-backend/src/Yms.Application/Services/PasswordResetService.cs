using System.Net.Mail;
using System.Security.Cryptography;
using Microsoft.Extensions.Logging;
using Yms.Core.Entities;
using Yms.Core.Interfaces;

namespace Yms.Application.Services;

/// <summary>
/// Service for handling password reset operations including OTP generation and verification.
/// </summary>
public sealed class PasswordResetService : IPasswordResetService
{
    private readonly IUserRepository _users;
    private readonly IPasswordResetRepository _otps;
    private readonly IPasswordHasher _passwords;
    private readonly IEmailSender _email;
    private readonly ILogger<PasswordResetService> _logger;

    private const int OtpLength = 6;
    private static readonly TimeSpan OtpExpiry = TimeSpan.FromMinutes(5);

    public PasswordResetService(
        IUserRepository users,
        IPasswordResetRepository otps,
        IPasswordHasher passwords,
        IEmailSender email,
        ILogger<PasswordResetService> logger)
    {
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _otps = otps ?? throw new ArgumentNullException(nameof(otps));
        _passwords = passwords ?? throw new ArgumentNullException(nameof(passwords));
        _email = email ?? throw new ArgumentNullException(nameof(email));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    /// <summary>
    /// Requests a password reset OTP to be sent to the user's email.
    /// </summary>
    /// <param name="email">User's email address</param>
    /// <param name="cancellationToken">Cancellation token</param>
    public async Task RequestOtpAsync(string email, CancellationToken cancellationToken)
    {
        var normalized = NormalizeEmail(email);

        var user = await _users.GetByIdentifierAsync(normalized, cancellationToken);
        if (user is null)
        {
            // Do not reveal if email exists.
            _logger.LogInformation("Password reset requested for non-existing email: {Email}", normalized);
            return;
        }

        await _otps.InvalidateActiveOtpsAsync(normalized, cancellationToken);

        var otp = GenerateOtp();
        var (hash, salt) = HashOtp(otp);

        var now = DateTime.UtcNow;
        var entity = new PasswordResetOtp
        {
            Id = Guid.NewGuid(),
            Email = normalized,
            OtpHash = hash,
            OtpSalt = salt,
            ExpiresAtUtc = now.Add(OtpExpiry),
            AttemptCount = 0,
            CreatedAtUtc = now,
            UpdatedAt = null
        };

        await _otps.CreateAsync(entity, cancellationToken);

        var subject = "Your YMS password reset code";
        var body = $"Your OTP code is: {otp}\n\nThis code expires in 5 minutes. If you didn't request this, you can ignore this email.";
        try
        {
            await _email.SendAsync(normalized, subject, body, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send password reset OTP email to {Email}", normalized);
            throw new InvalidOperationException(
                "Failed to send OTP email. Please verify SMTP configuration (Gmail App Password, FromEmail) and try again.");
        }
    }

    /// <summary>
    /// Verifies the OTP entered by the user.
    /// </summary>
    /// <param name="email">User's email address</param>
    /// <param name="otp">The OTP code</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <exception cref="InvalidOperationException">Thrown when OTP is invalid or expired</exception>
    public async Task VerifyOtpAsync(string email, string otp, CancellationToken cancellationToken)
    {
        var normalized = NormalizeEmail(email);
        var code = NormalizeOtp(otp);

        var item = await _otps.GetLatestActiveAsync(normalized, cancellationToken);
        if (item is null)
        {
            throw new InvalidOperationException("OTP is invalid or expired.");
        }

        item.AttemptCount += 1;
        item.UpdatedAt = DateTime.UtcNow;

        if (!VerifyOtpHash(code, item.OtpHash, item.OtpSalt))
        {
            await _otps.SaveChangesAsync(cancellationToken);
            throw new InvalidOperationException("OTP is invalid or expired.");
        }

        item.VerifiedAtUtc = DateTime.UtcNow;
        await _otps.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// Resets the user's password after successful OTP verification.
    /// </summary>
    /// <param name="email">User's email address</param>
    /// <param name="otp">The OTP code</param>
    /// <param name="newPassword">The new password</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <exception cref="ArgumentException">Thrown when password requirements are not met</exception>
    /// <exception cref="InvalidOperationException">Thrown when OTP is invalid or expired</exception>
    public async Task ResetPasswordAsync(string email, string otp, string newPassword, CancellationToken cancellationToken)
    {
        var normalized = NormalizeEmail(email);
        var code = NormalizeOtp(otp);

        if (string.IsNullOrWhiteSpace(newPassword)) throw new ArgumentException("Password is required.", nameof(newPassword));
        if (newPassword.Length < 6) throw new ArgumentException("Password must be at least 6 characters long.", nameof(newPassword));
        if (newPassword.Length > 200) throw new ArgumentException("Password cannot exceed 200 characters.", nameof(newPassword));

        var item = await _otps.GetLatestActiveAsync(normalized, cancellationToken);
        if (item is null)
        {
            throw new InvalidOperationException("OTP is invalid or expired.");
        }

        item.AttemptCount += 1;
        item.UpdatedAt = DateTime.UtcNow;

        if (!VerifyOtpHash(code, item.OtpHash, item.OtpSalt))
        {
            await _otps.SaveChangesAsync(cancellationToken);
            throw new InvalidOperationException("OTP is invalid or expired.");
        }

        if (item.VerifiedAtUtc is null)
        {
            item.VerifiedAtUtc = DateTime.UtcNow;
        }

        var user = await _users.GetByIdentifierAsync(normalized, cancellationToken);
        if (user is null)
        {
            throw new InvalidOperationException("Unable to reset password.");
        }

        var (hash, salt, iterations) = _passwords.HashPassword(newPassword);
        user.PasswordHash = hash;
        user.PasswordSalt = salt;
        user.PasswordIterations = iterations;
        user.UpdatedAt = DateTime.UtcNow;

        await _users.UpdateUserAsync(user, cancellationToken);

        item.ConsumedAtUtc = DateTime.UtcNow;
        item.UpdatedAt = DateTime.UtcNow;
        await _otps.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// Normalizes and validates an email address.
    /// </summary>
    /// <param name="email">The email to normalize</param>
    /// <returns>Normalized email address</returns>
    /// <exception cref="ArgumentException">Thrown when email is invalid</exception>
    private static string NormalizeEmail(string email)
    {
        if (string.IsNullOrWhiteSpace(email)) throw new ArgumentException("Email is required.", nameof(email));
        var trimmed = email.Trim().ToLowerInvariant();
        _ = new MailAddress(trimmed);
        return trimmed;
    }

    /// <summary>
    /// Normalizes and validates an OTP code.
    /// </summary>
    /// <param name="otp">The OTP to normalize</param>
    /// <returns>Normalized 6-digit OTP code</returns>
    /// <exception cref="ArgumentException">Thrown when OTP format is invalid</exception>
    private static string NormalizeOtp(string otp)
    {
        var trimmed = (otp ?? string.Empty).Trim();
        if (trimmed.Length != OtpLength || !trimmed.All(char.IsDigit))
        {
            throw new ArgumentException("OTP must be a 6-digit code.", nameof(otp));
        }
        return trimmed;
    }

    /// <summary>
    /// Generates a random 6-digit OTP code.
    /// </summary>
    /// <returns>A 6-digit OTP string</returns>
    private static string GenerateOtp()
    {
        var value = RandomNumberGenerator.GetInt32(0, 1_000_000);
        return value.ToString("D6");
    }

    /// <summary>
    /// Hashes an OTP using PBKDF2 for secure storage.
    /// </summary>
    /// <param name="otp">The OTP to hash</param>
    /// <returns>Tuple containing the hash and salt</returns>
    private static (byte[] hash, byte[] salt) HashOtp(string otp)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        using var pbkdf2 = new Rfc2898DeriveBytes(otp, salt, 25_000, HashAlgorithmName.SHA256);
        var hash = pbkdf2.GetBytes(32);
        return (hash, salt);
    }

    /// <summary>
    /// Verifies an OTP against a stored hash using constant-time comparison.
    /// </summary>
    /// <param name="otp">The OTP to verify</param>
    /// <param name="hash">The stored hash</param>
    /// <param name="salt">The stored salt</param>
    /// <returns>True if OTP matches</returns>
    private static bool VerifyOtpHash(string otp, byte[] hash, byte[] salt)
    {
        using var pbkdf2 = new Rfc2898DeriveBytes(otp, salt, 25_000, HashAlgorithmName.SHA256);
        var computed = pbkdf2.GetBytes(32);
        return CryptographicOperations.FixedTimeEquals(computed, hash);
    }
}
