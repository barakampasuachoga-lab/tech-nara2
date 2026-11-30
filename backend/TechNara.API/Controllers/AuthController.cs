using System.ComponentModel.DataAnnotations;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using TechNara.API.Services;
using TechNara.Domain;
using TechNara.Infrastructure;

namespace TechNara.API.Controllers;

/// <summary>Credentials and profile details used to create a customer account.</summary>
public sealed record RegisterRequest
{
    [Required, StringLength(120, MinimumLength = 2)]
    public string Name { get; init; } = "";

    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = "";

    [Phone, StringLength(32)]
    public string? Phone { get; init; }

    [Required, MinLength(8), MaxLength(128)]
    public string Password { get; init; } = "";

    [StringLength(64, MinimumLength = 36)]
    public string? GuestSessionId { get; init; }
}

/// <summary>Credentials and session preferences for account sign-in.</summary>
public sealed record LoginRequest
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = "";

    [Required, MinLength(8), MaxLength(128)]
    public string Password { get; init; } = "";

    public bool RememberMe { get; init; }

    [StringLength(64, MinimumLength = 36)]
    public string? GuestSessionId { get; init; }
}

/// <summary>Email address used to request password recovery.</summary>
public sealed record ForgotPasswordRequest
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = "";
}

/// <summary>One-time reset token and replacement password.</summary>
public sealed record ResetPasswordRequest
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = "";

    [Required, MinLength(32), StringLength(128)]
    public string Token { get; init; } = "";

    [Required, MinLength(8), MaxLength(128)]
    public string NewPassword { get; init; } = "";
}

[ApiController]
[Route("api/auth")]
[Route("api/v1/auth")]
public class AuthController : ControllerBase
{
    private readonly TechNaraDbContext _db;
    private readonly IPasswordHasher<Customer> _passwordHasher;
    private readonly IConfiguration _configuration;
    private readonly IEmailSender _emailSender;
    private readonly ILogger<AuthController> _logger;

    public AuthController(
        TechNaraDbContext db,
        IPasswordHasher<Customer> passwordHasher,
        IConfiguration configuration,
        IEmailSender emailSender,
        ILogger<AuthController> logger)
    {
        _db = db;
        _passwordHasher = passwordHasher;
        _configuration = configuration;
        _emailSender = emailSender;
        _logger = logger;
    }

    [HttpPost("register")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Register(RegisterRequest request)
    {
        var email = NormalizeEmail(request.Email);
        if (await _db.Customers.AnyAsync(customer => customer.Email == email))
            return Conflict(new { message = "An account with this email already exists." });

        var customer = new Customer
        {
            Name = request.Name.Trim(),
            Email = email,
            Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim(),
            Role = "Customer"
        };
        customer.PasswordHash = _passwordHasher.HashPassword(customer, request.Password);
        customer.LastActivityAtUtc = DateTime.UtcNow;
        _db.Customers.Add(customer);

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            if (await _db.Customers.AnyAsync(existing => existing.Email == email))
                return Conflict(new { message = "An account with this email already exists." });
            throw;
        }

        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = customer.Id,
            ActorRole = customer.Role,
            Action = "CustomerRegistered",
            EntityType = "Customer",
            EntityId = customer.Id.ToString(),
            Details = "Customer account created"
        });
        await _db.SaveChangesAsync();
        await MergeGuestCartAsync(customer.Id, request.GuestSessionId);
        return await SignInAsync(customer, rememberMe: false);
    }

    [HttpPost("login")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Login(LoginRequest request)
    {
        var email = NormalizeEmail(request.Email);
        var customer = await _db.Customers.SingleOrDefaultAsync(user => user.Email == email);
        if (customer is null)
            return Unauthorized(new { message = "Email or password is incorrect." });

        var now = DateTime.UtcNow;
        if (!customer.IsActive || customer.IsSuspended ||
            (customer.LockoutEndUtc.HasValue && customer.LockoutEndUtc > now))
            return Unauthorized(new { message = "Email or password is incorrect." });

        var verification = _passwordHasher.VerifyHashedPassword(customer, customer.PasswordHash, request.Password);
        if (verification == PasswordVerificationResult.Failed)
        {
            customer.AccessFailedCount++;
            if (customer.AccessFailedCount >= 5)
            {
                customer.AccessFailedCount = 0;
                customer.LockoutEndUtc = now.AddMinutes(15);
            }
            await _db.SaveChangesAsync();
            return Unauthorized(new { message = "Email or password is incorrect." });
        }

        if (verification == PasswordVerificationResult.SuccessRehashNeeded)
            customer.PasswordHash = _passwordHasher.HashPassword(customer, request.Password);
        customer.AccessFailedCount = 0;
        customer.LockoutEndUtc = null;
        customer.LastLoginAtUtc = now;
        customer.LastActivityAtUtc = now;
        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = customer.Id,
            ActorRole = customer.Role,
            Action = "CustomerLogin",
            EntityType = "Customer",
            EntityId = customer.Id.ToString(),
            Details = "Successful login"
        });
        await _db.SaveChangesAsync();

        await MergeGuestCartAsync(customer.Id, request.GuestSessionId);
        return await SignInAsync(customer, rememberMe: request.RememberMe);
    }

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest request)
    {
        if (!_emailSender.IsConfigured)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                message = "Password recovery is not configured. Please contact customer support."
            });

        var customer = await _db.Customers.SingleOrDefaultAsync(user =>
            user.Email == NormalizeEmail(request.Email) && user.IsActive);
        if (customer is not null)
        {
            var rawToken = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
            _db.PasswordResetTokens.Add(new PasswordResetToken
            {
                CustomerId = customer.Id,
                TokenHash = HashRefreshToken(rawToken),
                ExpiresAtUtc = DateTime.UtcNow.AddHours(1)
            });
            await _db.SaveChangesAsync();

            var frontendUrl = _configuration["Frontend:BaseUrl"] ?? "http://127.0.0.1:5173";
            var resetUrl = $"{frontendUrl.TrimEnd('/')}/reset-password?email={Uri.EscapeDataString(customer.Email)}&token={Uri.EscapeDataString(rawToken)}";
            try
            {
                await _emailSender.SendAsync(
                    customer.Email,
                    "Reset your Tech-Nara password",
                    $"<p>Use this link within one hour to reset your Tech-Nara password:</p><p><a href=\"{WebUtility.HtmlEncode(resetUrl)}\">Reset password</a></p>");
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "Unable to deliver a password reset email.");
                return StatusCode(StatusCodes.Status503ServiceUnavailable, new
                {
                    message = "Password recovery is temporarily unavailable. Please try again later."
                });
            }
        }

        return Accepted(new
        {
            message = "If an active account matches that email, password reset instructions will be sent."
        });
    }

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request)
    {
        var email = NormalizeEmail(request.Email);
        var tokenHash = HashRefreshToken(request.Token);
        var resetToken = await _db.PasswordResetTokens
            .Include(token => token.Customer)
            .SingleOrDefaultAsync(token => token.TokenHash == tokenHash);
        if (resetToken is null || resetToken.UsedAtUtc.HasValue ||
            resetToken.ExpiresAtUtc <= DateTime.UtcNow ||
            resetToken.Customer is null || resetToken.Customer.Email != email ||
            !resetToken.Customer.IsActive)
            return BadRequest(new { message = "This password reset link is invalid or has expired." });

        resetToken.Customer.PasswordHash = _passwordHasher.HashPassword(
            resetToken.Customer,
            request.NewPassword);
        resetToken.Customer.AccessFailedCount = 0;
        resetToken.Customer.LockoutEndUtc = null;
        resetToken.UsedAtUtc = DateTime.UtcNow;

        var customerTokens = await _db.PasswordResetTokens
            .Where(token => token.CustomerId == resetToken.CustomerId &&
                            token.Id != resetToken.Id &&
                            !token.UsedAtUtc.HasValue)
            .ToListAsync();
        foreach (var token in customerTokens)
            token.UsedAtUtc = DateTime.UtcNow;

        var activeRefreshTokens = await _db.RefreshTokens
            .Where(token => token.CustomerId == resetToken.CustomerId && token.RevokedAtUtc == null)
            .ToListAsync();
        foreach (var token in activeRefreshTokens)
            token.RevokedAtUtc = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        return Ok(new { message = "Your password has been updated. Please sign in again." });
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var customerId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(customerId, out var id))
            return Unauthorized();

        var customer = await _db.Customers.AsNoTracking().SingleOrDefaultAsync(user => user.Id == id);
        return customer is null
            ? Unauthorized()
            : !customer.IsActive
                ? Unauthorized()
                : Ok(new
                {
                    id = customer.Id,
                    name = customer.Name,
                    email = customer.Email,
                    role = customer.Role,
                    isActive = customer.IsActive
                });
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Refresh()
    {
        if (!Request.Cookies.TryGetValue("TechNara.Refresh", out var refreshToken) ||
            string.IsNullOrWhiteSpace(refreshToken))
            return Unauthorized(new { message = "Your session has expired. Please sign in again." });

        var tokenHash = HashRefreshToken(refreshToken);
        var existing = await _db.RefreshTokens
            .Include(x => x.Customer)
            .SingleOrDefaultAsync(x => x.TokenHash == tokenHash);

        if (existing is null || existing.RevokedAtUtc.HasValue ||
            existing.ExpiresAtUtc <= DateTime.UtcNow || existing.Customer is null)
        {
            DeleteRefreshCookie();
            return Unauthorized(new { message = "Your session has expired. Please sign in again." });
        }

        if (!existing.Customer.IsActive || existing.Customer.IsSuspended)
        {
            existing.RevokedAtUtc = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            DeleteRefreshCookie();
            return Unauthorized(new { message = "Your session has expired. Please sign in again." });
        }

        existing.Customer.LastActivityAtUtc = DateTime.UtcNow;
        return await SignInAsync(existing.Customer, existing, existing.RememberMe);
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var customerIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (int.TryParse(customerIdValue, out var customerId))
        {
            var activeTokens = await _db.RefreshTokens
                .Where(x => x.CustomerId == customerId && x.RevokedAtUtc == null)
                .ToListAsync();
            foreach (var token in activeTokens)
                token.RevokedAtUtc = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }

        DeleteRefreshCookie();
        return Ok(new { message = "Signed out." });
    }

    private async Task<IActionResult> SignInAsync(
        Customer customer,
        RefreshToken? replacedToken = null,
        bool rememberMe = true)
    {
        var expiresAt = DateTime.UtcNow.AddMinutes(15);
        var token = new JwtSecurityToken(
            issuer: "TechNara",
            audience: "TechNara.Web",
            claims:
            [
                new Claim(ClaimTypes.NameIdentifier, customer.Id.ToString()),
                new Claim(ClaimTypes.Name, customer.Name),
                new Claim(ClaimTypes.Email, customer.Email),
                new Claim(ClaimTypes.Role, customer.Role)
            ],
            expires: expiresAt,
            signingCredentials: new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_configuration["Jwt:Secret"]!)),
                SecurityAlgorithms.HmacSha256));

        var refreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var refreshTokenHash = HashRefreshToken(refreshToken);
        var refreshExpiresAt = DateTime.UtcNow.Add(rememberMe ? TimeSpan.FromDays(7) : TimeSpan.FromHours(12));

        if (replacedToken is not null)
        {
            replacedToken.RevokedAtUtc = DateTime.UtcNow;
            replacedToken.ReplacedByTokenHash = refreshTokenHash;
        }

        _db.RefreshTokens.Add(new RefreshToken
        {
            CustomerId = customer.Id,
            TokenHash = refreshTokenHash,
            ExpiresAtUtc = refreshExpiresAt,
            RememberMe = rememberMe
        });
        await _db.SaveChangesAsync();

        var cookieOptions = new CookieOptions
        {
            HttpOnly = true,
            Secure = true,
            SameSite = SameSiteMode.Strict,
            Path = "/api"
        };
        if (rememberMe)
            cookieOptions.Expires = refreshExpiresAt;
        Response.Cookies.Append("TechNara.Refresh", refreshToken, cookieOptions);

        return Ok(new
        {
            accessToken = new JwtSecurityTokenHandler().WriteToken(token),
            expiresAt,
            user = new
            {
                id = customer.Id,
                name = customer.Name,
                email = customer.Email,
                role = customer.Role,
                isActive = customer.IsActive
            }
        });
    }

    private async Task MergeGuestCartAsync(int customerId, string? guestSessionId)
    {
        if (string.IsNullOrWhiteSpace(guestSessionId) || !Guid.TryParse(guestSessionId, out _))
            return;

        var customerSessionId = GetCustomerCartId(customerId);
        if (guestSessionId == customerSessionId)
            return;

        var guestItems = await _db.CartItems
            .Include(item => item.Product)
            .Where(item => item.SessionId == guestSessionId)
            .ToListAsync();
        foreach (var guestItem in guestItems)
        {
            var product = guestItem.Product;
            if (product is null || product.StockQuantity < 1)
            {
                _db.CartItems.Remove(guestItem);
                continue;
            }

            var customerItem = await _db.CartItems.FirstOrDefaultAsync(item =>
                item.SessionId == customerSessionId && item.ProductId == guestItem.ProductId);
            var quantity = Math.Min(guestItem.Quantity, product.StockQuantity);
            if (customerItem is null)
            {
                guestItem.SessionId = customerSessionId;
                guestItem.Quantity = quantity;
            }
            else
            {
                customerItem.Quantity = Math.Min(customerItem.Quantity + quantity, product.StockQuantity);
                _db.CartItems.Remove(guestItem);
            }
        }

        await _db.SaveChangesAsync();
    }

    internal static string GetCustomerCartId(int customerId) => $"customer-{customerId}";

    private void DeleteRefreshCookie()
    {
        Response.Cookies.Delete("TechNara.Refresh", new CookieOptions
        {
            HttpOnly = true,
            Secure = true,
            SameSite = SameSiteMode.Strict,
            Path = "/api"
        });
    }

    private static string NormalizeEmail(string email) => email.Trim().ToUpperInvariant();
    private static string HashRefreshToken(string token)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return Convert.ToHexString(bytes);
    }
}
