using System.Security.Claims;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Yms.Core.Dtos.Auth;
using Yms.Core.Entities;
using Yms.Core.Interfaces;

namespace Yms.Api.Controllers;

/// <summary>
/// Controller for authentication operations including login, user profile, and password reset.
/// </summary>
[ApiController]
[Route("api/auth")]
public sealed class AuthController : ControllerBase
{
    private readonly IAuthService _auth;
    private readonly IUserRepository _users;
    private readonly IPasswordResetService _passwordReset;
    private readonly ITwoFactorAuthService _twoFactorAuth;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IValidator<LoginRequestDto> _validator;

    public AuthController(IAuthService auth, IUserRepository users, IPasswordResetService passwordReset, ITwoFactorAuthService twoFactorAuth, IPasswordHasher passwordHasher, IValidator<LoginRequestDto> validator)
    {
        _auth = auth ?? throw new ArgumentNullException(nameof(auth));
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _passwordReset = passwordReset ?? throw new ArgumentNullException(nameof(passwordReset));
        _twoFactorAuth = twoFactorAuth ?? throw new ArgumentNullException(nameof(twoFactorAuth));
        _passwordHasher = passwordHasher ?? throw new ArgumentNullException(nameof(passwordHasher));
        _validator = validator ?? throw new ArgumentNullException(nameof(validator));
    }

    /// <summary>
    /// Authenticates a user and returns a JWT token, or initiates 2FA if enabled.
    /// </summary>
    /// <param name="request">Login credentials</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>Login response with token, or 2FA pending status</returns>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto request, CancellationToken cancellationToken)
    {
        var validationResult = await _validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            return BadRequest(new { message = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage)) });
        }

        try
        {
            // First validate credentials without generating token
            var user = await ValidateCredentialsAsync(request, cancellationToken);
            if (user == null)
            {
                return Unauthorized(new { message = "Invalid email/username or password." });
            }

            // Check if 2FA is enabled for this user
            if (user.IsTwoFactorEnabled)
            {
                // Send 2FA code to user's email
                var sent = await _twoFactorAuth.SendTwoFactorCodeAsync(user.Id, user.Email, cancellationToken);
                if (!sent)
                {
                    return StatusCode(500, new { message = "Failed to send 2FA verification code." });
                }

                // Return pending response
                return Ok(new TwoFactorPendingResponseDto(
                    true,
                    user.Id.ToString(),
                    "Two-factor authentication required. Please check your email for the verification code."));
            }

            // No 2FA required - generate and return token
            var dto = await _auth.LoginWithUserAsync(user, cancellationToken);
            return Ok(dto);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }
    }

    private async Task<User?> ValidateCredentialsAsync(LoginRequestDto request, CancellationToken cancellationToken)
    {
        // Get user by identifier
        var user = await _users.GetByIdentifierAsync(request.Identifier.Trim(), cancellationToken);
        if (user == null) return null;

        // Verify password
        var password = request.Password ?? string.Empty;
        var isValid = _passwordHasher.Verify(password, user.PasswordHash, user.PasswordSalt, user.PasswordIterations);
        if (!isValid) return null;

        return user;
    }

    /// <summary>
    /// Gets the current authenticated user's profile.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>User profile</returns>
    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserDto>> Me(CancellationToken cancellationToken)
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(sub, out var id) || id == Guid.Empty)
        {
            return Unauthorized(new { message = "Invalid user identity" });
        }

        var user = await _users.GetByIdAsync(id, cancellationToken);
        if (user == null)
        {
            return Unauthorized(new { message = "User not found" });
        }

        return Ok(new UserDto(user.Id, user.Email, user.Username, user.Role));
    }

    /// <summary>
    /// Requests a password reset OTP for the specified email.
    /// </summary>
    /// <param name="request">Forgot password request</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>Success message</returns>
    [AllowAnonymous]
    [HttpPost("forgot-password/request-otp")]
    public async Task<IActionResult> RequestPasswordResetOtp([FromBody] ForgotPasswordRequestDto request, CancellationToken cancellationToken)
    {
        try
        {
            await _passwordReset.RequestOtpAsync(request.Email, cancellationToken);
            return Ok(new { message = "If the email exists, an OTP has been sent." });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Verifies the OTP for password reset.
    /// </summary>
    /// <param name="request">OTP verification request</param>
    /// <param name="cancellationToken">Cancellation token</param>
    /// <returns>Success message</returns>
    [AllowAnonymous]
    [HttpPost("forgot-password/verify-otp")]
    public async Task<IActionResult> VerifyPasswordResetOtp([FromBody] VerifyOtpRequestDto request, CancellationToken cancellationToken)
    {
        try
        {
            await _passwordReset.VerifyOtpAsync(request.Email, request.Otp, cancellationToken);
            return Ok(new { message = "OTP verified." });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Gets the current authenticated user's 2FA status.
    /// </summary>
    [Authorize]
    [HttpGet("2fa/status")]
    public async Task<ActionResult<TwoFactorSetupResponseDto>> GetTwoFactorStatus(CancellationToken cancellationToken)
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(sub, out var id) || id == Guid.Empty)
        {
            return Unauthorized(new { message = "Invalid user identity" });
        }

        try
        {
            var status = await _twoFactorAuth.GetSetupStatusAsync(id, cancellationToken);
            return Ok(status);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Enables 2FA for the current user.
    /// </summary>
    [Authorize]
    [HttpPost("2fa/enable")]
    public async Task<IActionResult> EnableTwoFactor([FromBody] TwoFactorEnableRequestDto request, CancellationToken cancellationToken)
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(sub, out var id) || id == Guid.Empty)
        {
            return Unauthorized(new { message = "Invalid user identity" });
        }

        try
        {
            var result = await _twoFactorAuth.EnableTwoFactorAsync(id, request.Code, cancellationToken);
            if (result)
            {
                return Ok(new { message = "Two-factor authentication enabled successfully." });
            }
            return BadRequest(new { message = "Invalid verification code." });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Disables 2FA for the current user.
    /// </summary>
    [Authorize]
    [HttpPost("2fa/disable")]
    public async Task<IActionResult> DisableTwoFactor(CancellationToken cancellationToken)
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(sub, out var id) || id == Guid.Empty)
        {
            return Unauthorized(new { message = "Invalid user identity" });
        }

        try
        {
            await _twoFactorAuth.DisableTwoFactorAsync(id, cancellationToken);
            return Ok(new { message = "Two-factor authentication disabled successfully." });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Sends a 2FA verification code to the user's email.
    /// </summary>
    [Authorize]
    [HttpPost("2fa/send-code")]
    public async Task<IActionResult> SendTwoFactorCode(CancellationToken cancellationToken)
    {
        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(sub, out var id) || id == Guid.Empty)
        {
            return Unauthorized(new { message = "Invalid user identity" });
        }

        var user = await _users.GetByIdAsync(id, cancellationToken);
        if (user == null)
        {
            return NotFound(new { message = "User not found" });
        }

        var result = await _twoFactorAuth.SendTwoFactorCodeAsync(id, user.Email, cancellationToken);
        if (result)
        {
            return Ok(new { message = "Verification code sent to your email." });
        }
        return StatusCode(500, new { message = "Failed to send verification code." });
    }

    /// <summary>
    /// Verifies a 2FA code and completes login.
    /// </summary>
    [AllowAnonymous]
    [HttpPost("2fa/verify")]
    public async Task<ActionResult<LoginResponseDto>> VerifyTwoFactorCode([FromBody] TwoFactorLoginRequestDto request, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(request.UserId, out var userId) || userId == Guid.Empty)
        {
            return BadRequest(new { message = "Invalid user ID" });
        }

        try
        {
            var isValid = await _twoFactorAuth.VerifyTwoFactorCodeAsync(userId, request.Code, cancellationToken);
            if (!isValid)
            {
                return BadRequest(new { message = "Invalid or expired verification code." });
            }

            // Generate token after 2FA verification
            var user = await _users.GetByIdAsync(userId, cancellationToken);
            if (user == null)
            {
                return NotFound(new { message = "User not found" });
            }

            var dto = await _auth.LoginWithUserAsync(user, cancellationToken);
            return Ok(dto);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
}
