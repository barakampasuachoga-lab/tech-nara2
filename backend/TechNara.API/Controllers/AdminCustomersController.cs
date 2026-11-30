using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TechNara.Domain;
using TechNara.Infrastructure;

namespace TechNara.API.Controllers;

public sealed record UpdateAdminCustomerRequest
{
    [Required, StringLength(120, MinimumLength = 2)]
    public string Name { get; init; } = "";

    [Phone, StringLength(32)]
    public string? Phone { get; init; }
}

public sealed record AdminCustomerNotificationRequest
{
    [Required, StringLength(120, MinimumLength = 2)]
    public string Title { get; init; } = "";

    [Required, StringLength(2000, MinimumLength = 1)]
    public string Message { get; init; } = "";
}

[ApiController]
[Authorize(Roles = "Administrator")]
[Route("api/v1/admin/customers")]
public sealed class AdminCustomersController : ControllerBase
{
    private readonly TechNaraDbContext _db;

    public AdminCustomersController(TechNaraDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Get(
        [FromQuery] string? search,
        [FromQuery] string? status,
        [FromQuery] bool? verified,
        [FromQuery] bool? hasOrders,
        [FromQuery] string sort = "newest",
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var now = DateTime.UtcNow;
        var customers = _db.Customers.AsNoTracking()
            .Where(customer => customer.Role == "Customer");

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            var hasNumericId = int.TryParse(term, out var searchCustomerId);
            customers = customers.Where(customer =>
                customer.Name.ToLower().Contains(term) ||
                customer.Email.ToLower().Contains(term) ||
                (customer.Phone != null && customer.Phone.Contains(search.Trim())) ||
                (hasNumericId && customer.Id == searchCustomerId));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalizedStatus = status.Trim().ToLowerInvariant();
            customers = normalizedStatus switch
            {
                "active" => customers.Where(customer => customer.IsActive && !customer.IsSuspended),
                "inactive" => customers.Where(customer => !customer.IsActive && !customer.IsSuspended),
                "suspended" => customers.Where(customer => customer.IsSuspended),
                "recent" or "recently-registered" => customers.Where(customer => customer.CreatedAt >= now.AddDays(-7)),
                _ => customers
            };
        }

        if (verified.HasValue)
            customers = customers.Where(customer => customer.EmailVerified == verified.Value);
        if (hasOrders.HasValue)
        {
            customers = hasOrders.Value
                ? customers.Where(customer => _db.Orders.Any(order => order.CustomerId == customer.Id))
                : customers.Where(customer => !_db.Orders.Any(order => order.CustomerId == customer.Id));
        }

        var total = await customers.CountAsync(cancellationToken);
        var orderedCustomers = sort.ToLowerInvariant() switch
        {
            "oldest" => customers.OrderBy(customer => customer.CreatedAt),
            "name-asc" => customers.OrderBy(customer => customer.Name).ThenBy(customer => customer.Id),
            "name-desc" => customers.OrderByDescending(customer => customer.Name).ThenBy(customer => customer.Id),
            "recent-login" => customers.OrderByDescending(customer => customer.LastLoginAtUtc),
            "highest-spending" => customers
                .OrderByDescending(customer => _db.Orders
                    .Where(order => order.CustomerId == customer.Id &&
                                    (order.PaymentStatus == "Paid" || order.PaymentStatus == "Completed") &&
                                    order.Status != "Cancelled" && order.Status != "Refunded")
                    .Sum(order => (decimal?)order.Total) ?? 0m),
            "most-orders" => customers
                .OrderByDescending(customer => _db.Orders.Count(order => order.CustomerId == customer.Id)),
            _ => customers.OrderByDescending(customer => customer.CreatedAt)
        };

        var items = await orderedCustomers
            .ThenBy(customer => customer.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(customer => new
            {
                customer.Id,
                customer.Name,
                customer.Email,
                customer.Phone,
                customer.ProfilePictureUrl,
                customer.CreatedAt,
                customer.LastLoginAtUtc,
                customer.IsActive,
                customer.IsSuspended,
                customer.EmailVerified
            })
            .ToListAsync(cancellationToken);

        var ids = items.Select(customer => customer.Id).ToArray();
        var paidStatuses = new[] { "Paid", "Completed" };
        var aggregates = await _db.Orders.AsNoTracking()
            .Where(order => order.CustomerId.HasValue && ids.Contains(order.CustomerId.Value))
            .GroupBy(order => order.CustomerId!.Value)
            .Select(group => new
            {
                CustomerId = group.Key,
                OrderCount = group.Count(),
                TotalSpending = group
                    .Where(order => paidStatuses.Contains(order.PaymentStatus) &&
                                    order.Status != "Cancelled" && order.Status != "Refunded")
                    .Sum(order => (decimal?)order.Total) ?? 0m
            })
            .ToDictionaryAsync(item => item.CustomerId, cancellationToken);

        var resultItems = items.Select(customer =>
        {
            aggregates.TryGetValue(customer.Id, out var aggregate);
            var accountStatus = customer.IsSuspended
                ? "Suspended"
                : customer.IsActive ? "Active" : "Inactive";
            return new
            {
                customer.Id,
                customer.Name,
                customer.Email,
                customer.Phone,
                customer.ProfilePictureUrl,
                customer.CreatedAt,
                customer.LastLoginAtUtc,
                customer.EmailVerified,
                Status = accountStatus,
                OrderCount = aggregate?.OrderCount ?? 0,
                TotalSpending = aggregate?.TotalSpending ?? 0m
            };
        });

        return Ok(new { items = resultItems, total, page, pageSize });
    }

    [HttpGet("{customerId:int}")]
    public async Task<IActionResult> GetById(int customerId, CancellationToken cancellationToken)
    {
        var customer = await _db.Customers.AsNoTracking()
            .Where(item => item.Id == customerId && item.Role == "Customer")
            .Select(item => new
            {
                item.Id,
                item.Name,
                item.Email,
                item.Phone,
                item.ProfilePictureUrl,
                item.CreatedAt,
                item.LastLoginAtUtc,
                item.LastActivityAtUtc,
                item.EmailVerified,
                item.IsActive,
                item.IsSuspended
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (customer is null) return NotFound();

        var recentOrders = await _db.Orders.AsNoTracking()
            .Where(order => order.CustomerId == customerId)
            .OrderByDescending(order => order.CreatedAt)
            .Take(100)
            .Select(order => new
            {
                order.Id,
                order.OrderNumber,
                order.CreatedAt,
                order.Total,
                order.Status,
                order.PaymentStatus,
                order.PaymentMethod
            })
            .ToListAsync(cancellationToken);

        var totalOrders = await _db.Orders.CountAsync(order => order.CustomerId == customerId, cancellationToken);
        var pendingOrders = await _db.Orders.CountAsync(
            order => order.CustomerId == customerId && (order.Status == "Pending" || order.Status == "Processing"),
            cancellationToken);
        var completedOrders = await _db.Orders.CountAsync(
            order => order.CustomerId == customerId && order.Status == "Delivered", cancellationToken);
        var cancelledOrders = await _db.Orders.CountAsync(
            order => order.CustomerId == customerId && order.Status == "Cancelled", cancellationToken);
        var confirmedOrders = _db.Orders.Where(order =>
            order.CustomerId == customerId &&
            (order.PaymentStatus == "Paid" || order.PaymentStatus == "Completed") &&
            order.Status != "Cancelled" && order.Status != "Refunded");
        var confirmedOrderCount = await confirmedOrders.CountAsync(cancellationToken);
        var paidSpending = await confirmedOrders.SumAsync(
            order => (decimal?)order.Total, cancellationToken) ?? 0m;
        var wishlistCount = await _db.WishlistItems.CountAsync(
            item => item.CustomerId == customerId, cancellationToken);

        return Ok(new
        {
            customer.Id,
            customer.Name,
            customer.Email,
            customer.Phone,
            customer.ProfilePictureUrl,
            customer.CreatedAt,
            customer.LastLoginAtUtc,
            customer.LastActivityAtUtc,
            customer.EmailVerified,
            Status = customer.IsSuspended ? "Suspended" : customer.IsActive ? "Active" : "Inactive",
            TotalOrders = totalOrders,
            PendingOrders = pendingOrders,
            CompletedOrders = completedOrders,
            CancelledOrders = cancelledOrders,
            TotalSpending = paidSpending,
            AverageOrderValue = confirmedOrderCount == 0 ? 0m : paidSpending / confirmedOrderCount,
            WishlistItems = wishlistCount,
            RecentOrders = recentOrders.Take(10),
            ReviewsTracked = false,
            AddressesTracked = false
        });
    }

    [HttpGet("{customerId:int}/orders")]
    public async Task<IActionResult> Orders(int customerId, CancellationToken cancellationToken)
    {
        if (!await CustomerExists(customerId, cancellationToken)) return NotFound();
        var orders = await _db.Orders.AsNoTracking()
            .Where(order => order.CustomerId == customerId)
            .OrderByDescending(order => order.CreatedAt)
            .Take(100)
            .Select(order => new
            {
                order.Id,
                order.OrderNumber,
                order.CreatedAt,
                order.Total,
                order.Status,
                order.PaymentStatus,
                order.PaymentMethod
            })
            .ToListAsync(cancellationToken);
        return Ok(orders);
    }

    [HttpGet("{customerId:int}/activity")]
    public async Task<IActionResult> Activity(int customerId, CancellationToken cancellationToken)
    {
        if (!await CustomerExists(customerId, cancellationToken)) return NotFound();
        var customerIdText = customerId.ToString();
        var activity = await _db.AuditLogs.AsNoTracking()
            .Where(log => log.EntityType == "Customer" && log.EntityId == customerIdText)
            .OrderByDescending(log => log.CreatedAtUtc)
            .Take(100)
            .Select(log => new
            {
                log.Action,
                log.ActorRole,
                log.Details,
                log.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);
        return Ok(activity);
    }

    [HttpPut("{customerId:int}")]
    public async Task<IActionResult> Update(
        int customerId,
        UpdateAdminCustomerRequest request,
        CancellationToken cancellationToken)
    {
        var customer = await FindCustomer(customerId, cancellationToken);
        if (customer is null) return NotFound();
        customer.Name = request.Name.Trim();
        if (request.Phone is not null)
            customer.Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();
        AddAudit(customerId, "CustomerUpdated", "Customer profile updated by administrator");
        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { customer.Id, customer.Name, customer.Email, customer.Phone });
    }

    [HttpPut("{customerId:int}/suspend")]
    public Task<IActionResult> Suspend(int customerId, CancellationToken cancellationToken)
        => SetStatus(customerId, isActive: false, isSuspended: true,
            "CustomerSuspended", cancellationToken);

    [HttpPut("{customerId:int}/deactivate")]
    public Task<IActionResult> Deactivate(int customerId, CancellationToken cancellationToken)
        => SetStatus(customerId, isActive: false, isSuspended: false,
            "CustomerDeactivated", cancellationToken);

    [HttpPut("{customerId:int}/activate")]
    public Task<IActionResult> Activate(int customerId, CancellationToken cancellationToken)
        => SetStatus(customerId, isActive: true, isSuspended: false,
            "CustomerActivated", cancellationToken);

    [HttpPost("{customerId:int}/notifications")]
    public async Task<IActionResult> Notify(
        int customerId,
        AdminCustomerNotificationRequest request,
        CancellationToken cancellationToken)
    {
        if (!await CustomerExists(customerId, cancellationToken)) return NotFound();
        var notification = new Notification
        {
            CustomerId = customerId,
            Title = request.Title.Trim(),
            Message = request.Message.Trim()
        };
        _db.Notifications.Add(notification);
        AddAudit(customerId, "CustomerNotificationSent", "Administrator sent a customer notification");
        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { notification.Id, notification.Title, notification.CreatedAtUtc });
    }

    private async Task<IActionResult> SetStatus(
        int customerId,
        bool isActive,
        bool isSuspended,
        string action,
        CancellationToken cancellationToken)
    {
        var customer = await FindCustomer(customerId, cancellationToken);
        if (customer is null) return NotFound();
        customer.IsActive = isActive;
        customer.IsSuspended = isSuspended;
        if (!isActive)
        {
            var activeRefreshTokens = await _db.RefreshTokens
                .Where(token => token.CustomerId == customerId && token.RevokedAtUtc == null)
                .ToListAsync(cancellationToken);
            foreach (var token in activeRefreshTokens)
                token.RevokedAtUtc = DateTime.UtcNow;
        }
        if (isActive)
        {
            customer.AccessFailedCount = 0;
            customer.LockoutEndUtc = null;
        }
        AddAudit(customerId, action, $"Administrator set account status to {(isSuspended ? "Suspended" : isActive ? "Active" : "Inactive")}");
        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { customer.Id, Status = isSuspended ? "Suspended" : isActive ? "Active" : "Inactive" });
    }

    private Task<Customer?> FindCustomer(int customerId, CancellationToken cancellationToken)
        => _db.Customers.SingleOrDefaultAsync(
            item => item.Id == customerId && item.Role == "Customer", cancellationToken);

    private async Task<bool> CustomerExists(int customerId, CancellationToken cancellationToken)
        => await _db.Customers.AnyAsync(
            item => item.Id == customerId && item.Role == "Customer", cancellationToken);

    private void AddAudit(int customerId, string action, string details)
    {
        var actorIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        int? actorId = int.TryParse(actorIdValue, out var id) ? id : null;
        _db.AuditLogs.Add(new AuditLog
        {
            ActorId = actorId,
            ActorRole = "Administrator",
            Action = action,
            EntityType = "Customer",
            EntityId = customerId.ToString(),
            Details = details
        });
    }
}
