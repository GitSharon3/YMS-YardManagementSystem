using System.Security.Cryptography;
using Microsoft.Extensions.Logging;
using Yms.Core.Dtos.Auth;
using Yms.Core.Entities;
using Yms.Core.Interfaces;

namespace Yms.Application.Services;

public sealed class TwoFactorAuthService : ITwoFactorAuthService
{
    private readonly ITwoFactorCodeRepository _codeRepository;
    private readonly IUserRepository _userRepository;
    private readonly IEmailSender _emailSender;
    private readonly ILogger<TwoFactorAuthService> _logger;

    public TwoFactorAuthService(
        ITwoFactorCodeRepository codeRepository,
        IUserRepository userRepository,
        IEmailSender emailSender,
        ILogger<TwoFactorAuthService> logger)
    {
        _codeRepository = codeRepository ?? throw new ArgumentNullException(nameof(codeRepository));
        _userRepository = userRepository ?? throw new ArgumentNullException(nameof(userRepository));
        _emailSender = emailSender ?? throw new ArgumentNullException(nameof(emailSender));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task<TwoFactorSetupResponseDto> GetSetupStatusAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var user = await _userRepository.GetByIdAsync(userId, cancellationToken);
        if (user == null)
        {
            throw new ArgumentException("User not found");
        }

        return new TwoFactorSetupResponseDto(
            user.IsTwoFactorEnabled,
            user.TwoFactorSecret,
            string.Empty);
    }

    public async Task<bool> EnableTwoFactorAsync(Guid userId, string code, CancellationToken cancellationToken = default)
    {
        var user = await _userRepository.GetByIdAsync(userId, cancellationToken);
        if (user == null)
        {
            throw new ArgumentException("User not found");
        }

        // Verify the code first
        var isValid = await VerifyTwoFactorCodeAsync(userId, code, cancellationToken);
        if (!isValid)
        {
            return false;
        }

        user.IsTwoFactorEnabled = true;
        await _userRepository.UpdateUserAsync(user, cancellationToken);

        _logger.LogInformation("2FA enabled for user {UserId}", userId);
        return true;
    }

    public async Task<bool> DisableTwoFactorAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var user = await _userRepository.GetByIdAsync(userId, cancellationToken);
        if (user == null)
        {
            throw new ArgumentException("User not found");
        }

        user.IsTwoFactorEnabled = false;
        user.TwoFactorSecret = null;
        await _userRepository.UpdateUserAsync(user, cancellationToken);

        // Invalidate all existing codes
        await _codeRepository.InvalidateAllCodesAsync(userId, cancellationToken);

        _logger.LogInformation("2FA disabled for user {UserId}", userId);
        return true;
    }

    public async Task<bool> SendTwoFactorCodeAsync(Guid userId, string email, CancellationToken cancellationToken = default)
    {
        try
        {
            // Generate a 6-digit code
            var code = GenerateCode();

            // Hash the code for storage
            var salt = GenerateSalt();
            var codeHash = HashCode(code, salt);

            // Create the code entity
            var twoFactorCode = new TwoFactorCode
            {
                UserId = userId,
                Code = code, // Store plaintext temporarily for email
                CodeHash = codeHash,
                CodeSalt = salt,
                ExpiresAtUtc = DateTime.UtcNow.AddMinutes(10),
                CreatedAtUtc = DateTime.UtcNow
            };

            // Invalidate old codes first
            await _codeRepository.InvalidateAllCodesAsync(userId, cancellationToken);

            // Save the new code
            await _codeRepository.CreateAsync(twoFactorCode, cancellationToken);

            // Send email
            var subject = "Your Two-Factor Authentication Code - YMS";
            var body = $@"Hello,

Your two-factor authentication code is: {code}

This code will expire in 10 minutes.

If you did not request this code, please secure your account immediately.

Best regards,
Yard Management System Team";

            await _emailSender.SendAsync(email, subject, body, cancellationToken);

            _logger.LogInformation("2FA code sent to user {UserId}", userId);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send 2FA code to user {UserId}", userId);
            return false;
        }
    }

    public async Task<bool> VerifyTwoFactorCodeAsync(Guid userId, string code, CancellationToken cancellationToken = default)
    {
        // Get the active code
        var activeCode = await _codeRepository.GetActiveCodeAsync(userId, cancellationToken);
        if (activeCode == null)
        {
            return false;
        }

        // Check if code is expired
        if (activeCode.IsExpired)
        {
            return false;
        }

        // Check if code is consumed
        if (activeCode.IsConsumed)
        {
            return false;
        }

        // Hash the provided code and compare
        var providedCodeHash = HashCode(code, activeCode.CodeSalt);
        if (!providedCodeHash.SequenceEqual(activeCode.CodeHash))
        {
            activeCode.AttemptCount++;
            await _codeRepository.UpdateAsync(activeCode, cancellationToken);
            return false;
        }

        // Mark code as verified and consumed
        activeCode.VerifiedAtUtc = DateTime.UtcNow;
        activeCode.ConsumedAtUtc = DateTime.UtcNow;
        await _codeRepository.UpdateAsync(activeCode, cancellationToken);

        return true;
    }

    private static string GenerateCode()
    {
        using var rng = RandomNumberGenerator.Create();
        var bytes = new byte[4];
        rng.GetBytes(bytes);
        var number = BitConverter.ToUInt32(bytes, 0) % 1000000;
        return number.ToString("D6");
    }

    private static byte[] GenerateSalt()
    {
        using var rng = RandomNumberGenerator.Create();
        var salt = new byte[16];
        rng.GetBytes(salt);
        return salt;
    }

    private static byte[] HashCode(string code, byte[] salt)
    {
        using var sha256 = SHA256.Create();
        var codeBytes = System.Text.Encoding.UTF8.GetBytes(code);
        var combined = new byte[codeBytes.Length + salt.Length];
        Buffer.BlockCopy(codeBytes, 0, combined, 0, codeBytes.Length);
        Buffer.BlockCopy(salt, 0, combined, codeBytes.Length, salt.Length);
        return sha256.ComputeHash(combined);
    }
}
