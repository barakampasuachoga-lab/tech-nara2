using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using TechNara.Infrastructure;
using TechNara.Domain;
using Microsoft.AspNetCore.Identity;
using TechNara.API.Services;

var builder = WebApplication.CreateBuilder(args);

var jwtSecret = builder.Configuration["Jwt:Secret"];
if (string.IsNullOrWhiteSpace(jwtSecret) || Encoding.UTF8.GetByteCount(jwtSecret) < 32)
{
    if (!builder.Environment.IsDevelopment())
        throw new InvalidOperationException("Set Jwt:Secret to a private key of at least 32 bytes.");

    jwtSecret = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
}

var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret));
builder.Configuration["Jwt:Secret"] = jwtSecret;

builder.Services.AddDbContext<TechNaraDbContext>(options =>
{
    var connectionString = builder.Configuration.GetConnectionString("Default");
    if (string.IsNullOrWhiteSpace(connectionString))
        throw new InvalidOperationException(
            "Set ConnectionStrings:Default to a PostgreSQL connection string. " +
            "An in-memory database is not supported because it loses customer accounts and data on restart.");

    options.UseNpgsql(connectionString);
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy("auth", context =>
    {
        var path = context.Request.Path.Value?.ToLowerInvariant() ?? "";
        var permitLimit = path.EndsWith("/refresh", StringComparison.Ordinal) ? 30
            : path.EndsWith("/login", StringComparison.Ordinal) ? 10
            : path.EndsWith("/register", StringComparison.Ordinal) ? 5
            : path.EndsWith("/forgot-password", StringComparison.Ordinal) ? 3
            : 5;

        return RateLimitPartition.GetFixedWindowLimiter(
            $"{context.Connection.RemoteIpAddress?.ToString() ?? "unknown"}:{path}",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { message = "Too many sign-in attempts. Please wait and try again." },
            cancellationToken);
    };
});
builder.Services.AddScoped<Microsoft.AspNetCore.Identity.IPasswordHasher<TechNara.Domain.Customer>,
    Microsoft.AspNetCore.Identity.PasswordHasher<TechNara.Domain.Customer>>();
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = "TechNara",
            ValidateAudience = true,
            ValidAudience = "TechNara.Web",
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = signingKey,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30)
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var userIdValue = context.Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var role = context.Principal?.FindFirst(ClaimTypes.Role)?.Value;
                if (!int.TryParse(userIdValue, out var userId) || string.IsNullOrWhiteSpace(role))
                {
                    context.Fail("The account session is invalid.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<TechNaraDbContext>();
                var activeAccount = await db.Customers.AsNoTracking().AnyAsync(customer =>
                    customer.Id == userId &&
                    customer.Role == role &&
                    customer.IsActive &&
                    !customer.IsSuspended,
                    context.HttpContext.RequestAborted);
                if (!activeAccount)
                    context.Fail("The account is inactive or unavailable.");
            }
        };
    });
builder.Services.AddAuthorization();
builder.Services.AddCors(options => options.AddPolicy("TechNara", policy =>
    policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
          .AllowAnyHeader().AllowAnyMethod().AllowCredentials()));

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<TechNaraDbContext>();
    await db.Database.MigrateAsync();
    if (db.Database.IsNpgsql())
    {
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE "Customers"
                ADD COLUMN IF NOT EXISTS "IsActive" boolean NOT NULL DEFAULT TRUE,
                ADD COLUMN IF NOT EXISTS "Phone" character varying(32) NULL,
                ADD COLUMN IF NOT EXISTS "ProfilePictureUrl" character varying(2048) NULL,
                ADD COLUMN IF NOT EXISTS "IsSuspended" boolean NOT NULL DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS "EmailVerified" boolean NOT NULL DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS "LastLoginAtUtc" timestamp with time zone NULL,
                ADD COLUMN IF NOT EXISTS "LastActivityAtUtc" timestamp with time zone NULL,
                ADD COLUMN IF NOT EXISTS "AccessFailedCount" integer NOT NULL DEFAULT 0,
                ADD COLUMN IF NOT EXISTS "LockoutEndUtc" timestamp with time zone NULL;
            ALTER TABLE "RefreshTokens"
                ADD COLUMN IF NOT EXISTS "RememberMe" boolean NOT NULL DEFAULT TRUE;
            CREATE TABLE IF NOT EXISTS "PasswordResetTokens" (
                "Id" integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                "CustomerId" integer NOT NULL REFERENCES "Customers" ("Id") ON DELETE CASCADE,
                "TokenHash" text NOT NULL,
                "ExpiresAtUtc" timestamp with time zone NOT NULL,
                "UsedAtUtc" timestamp with time zone NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_PasswordResetTokens_TokenHash"
                ON "PasswordResetTokens" ("TokenHash");
            CREATE TABLE IF NOT EXISTS "AuditLogs" (
                "Id" integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                "ActorId" integer NULL,
                "ActorRole" character varying(64) NOT NULL,
                "Action" character varying(120) NOT NULL,
                "EntityType" character varying(120) NOT NULL,
                "EntityId" character varying(128) NOT NULL,
                "Details" text NULL,
                "CreatedAtUtc" timestamp with time zone NOT NULL
            );
            CREATE INDEX IF NOT EXISTS "IX_AuditLogs_EntityType_EntityId_CreatedAtUtc"
                ON "AuditLogs" ("EntityType", "EntityId", "CreatedAtUtc");
            CREATE INDEX IF NOT EXISTS "IX_Customers_CreatedAt" ON "Customers" ("CreatedAt");
            CREATE INDEX IF NOT EXISTS "IX_Customers_LastLoginAtUtc" ON "Customers" ("LastLoginAtUtc");
            """);
    }

    var adminEmailSetting = builder.Configuration["InitialAdmin:Email"];
    var adminPassword = builder.Configuration["InitialAdmin:Password"];
    if (!string.IsNullOrWhiteSpace(adminEmailSetting) && !string.IsNullOrWhiteSpace(adminPassword))
    {
        var adminEmail = adminEmailSetting.Trim().ToUpperInvariant();
        var existingAdmin = await db.Customers.SingleOrDefaultAsync(customer => customer.Email == adminEmail);
        var passwordHasher = scope.ServiceProvider
            .GetRequiredService<IPasswordHasher<Customer>>();
        if (existingAdmin is null)
        {
            var admin = new Customer
            {
                Name = "Tech-Nara Administrator",
                Email = adminEmail,
                Role = "Administrator"
            };
            admin.PasswordHash = passwordHasher.HashPassword(admin, adminPassword);
            db.Customers.Add(admin);
            await db.SaveChangesAsync();
        }
        else
        {
            existingAdmin.Role = "Administrator";
            existingAdmin.IsActive = true;
            existingAdmin.AccessFailedCount = 0;
            existingAdmin.LockoutEndUtc = null;
            existingAdmin.PasswordHash = passwordHasher.HashPassword(existingAdmin, adminPassword);
            await db.SaveChangesAsync();
        }
    }
    else if (!string.IsNullOrWhiteSpace(adminEmailSetting) || !string.IsNullOrWhiteSpace(adminPassword))
        throw new InvalidOperationException("Set both InitialAdmin:Email and InitialAdmin:Password to provision the administrator.");
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors("TechNara");
app.UseRateLimiter();
app.UseHttpsRedirection();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapGet("/api", () => Results.Ok(new
{
    message = "TechNara API is running.",
    documentation = "/swagger"
}));
app.Run();
