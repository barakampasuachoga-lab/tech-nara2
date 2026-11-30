using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TechNara.Infrastructure;
using TechNara.Domain;
using System.Text;
using System.ComponentModel.DataAnnotations;

namespace TechNara.API.Controllers;

/// <summary>Customer-controlled profile fields that may be updated.</summary>
public sealed record UpdateCustomerProfileRequest
{
    [Required, StringLength(120, MinimumLength = 2)]
    public string Name { get; init; } = "";

    [Phone, StringLength(32)]
    public string? Phone { get; init; }
}

/// <summary>Product to add to the authenticated customer's wishlist.</summary>
public sealed record AddWishlistItemRequest
{
    [Range(1, int.MaxValue)]
    public int ProductId { get; init; }
}

[ApiController]
[Route("api/v1/account")]
[Authorize(Roles = "Customer")]
public class AccountController : ControllerBase
{
    private readonly TechNaraDbContext _db;
    public AccountController(TechNaraDbContext db) => _db = db;

    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard()
    {
        var customerId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(customerId, out var id))
            return Unauthorized();

        var orders = await _db.Orders
            .AsNoTracking()
            .Where(order => order.CustomerId == id)
            .OrderByDescending(order => order.CreatedAt)
            .ToListAsync();
        var wishlistCount = await _db.WishlistItems.CountAsync(item => item.CustomerId == id);
        var unreadNotifications = await _db.Notifications.CountAsync(item => item.CustomerId == id && !item.IsRead);
        var cartCount = await _db.CartItems
            .Where(item => item.SessionId == AuthController.GetCustomerCartId(id))
            .SumAsync(item => (int?)item.Quantity) ?? 0;
        var customer = await _db.Customers.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id);
        if (customer is null || !customer.IsActive) return Unauthorized();
        var pendingStatuses = new[] { "Pending", "Awaiting Payment", "Paid", "Processing", "Ready for Dispatch", "Shipped" };
        var recentOrders = orders.Take(5).Select(order => new
        {
            order.Id,
            order.OrderNumber,
            order.CreatedAt,
            order.Total,
            order.PaymentStatus,
            order.Status
        });

        return Ok(new
        {
            customerId = id,
            name = customer.Name,
            email = customer.Email,
            accountStatus = customer.IsActive ? "Active" : "Inactive",
            avatarInitials = string.Concat(customer.Name.Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Take(2).Select(part => char.ToUpperInvariant(part[0]))),
            summary = new
            {
                totalOrders = orders.Count,
                pendingOrders = orders.Count(order => pendingStatuses.Contains(order.Status)),
                completedOrders = orders.Count(order => order.Status == "Delivered"),
                wishlistItems = wishlistCount,
                cartItems = cartCount,
                totalSpending = orders.Where(order => order.Status == "Delivered").Sum(order => order.Total),
                unreadNotifications
            },
            recentOrders,
            recentPurchases = await _db.OrderItems.AsNoTracking()
                .Where(item => item.Order != null && item.Order.CustomerId == id)
                .OrderByDescending(item => item.Order!.CreatedAt)
                .Take(5)
                .Select(item => new
                {
                    item.ProductName,
                    item.ImageUrl,
                    item.UnitPrice,
                    item.Quantity,
                    orderNumber = item.Order!.OrderNumber,
                    createdAt = item.Order!.CreatedAt
                })
                .ToListAsync()
        });
    }

    [HttpGet("profile")]
    public async Task<IActionResult> Profile()
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var customer = await _db.Customers.AsNoTracking()
            .Where(item => item.Id == customerId)
            .Select(item => new
            {
                item.Id,
                item.Name,
                item.Email,
                item.Phone,
                accountStatus = item.IsActive ? "Active" : "Inactive",
                item.CreatedAt
            })
            .SingleOrDefaultAsync();
        return customer is null ? NotFound() : Ok(customer);
    }

    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(UpdateCustomerProfileRequest request)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var customer = await _db.Customers.SingleOrDefaultAsync(item => item.Id == customerId);
        if (customer is null || !customer.IsActive) return Unauthorized();
        customer.Name = request.Name.Trim();
        if (request.Phone is not null)
            customer.Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();
        customer.LastActivityAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return Ok(new { customer.Id, customer.Name, customer.Email, customer.Phone });
    }

    [HttpGet("wishlist")]
    public async Task<IActionResult> Wishlist()
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var items = await _db.WishlistItems.AsNoTracking()
            .Where(item => item.CustomerId == customerId)
            .OrderByDescending(item => item.CreatedAtUtc)
            .Select(item => new
            {
                item.Id,
                item.ProductId,
                product = _db.Products.Where(product => product.Id == item.ProductId)
                    .Select(product => new { product.Name, product.ImageUrl, product.Price, product.DiscountPrice })
                    .SingleOrDefault()
            })
            .ToListAsync();
        return Ok(items);
    }

    [HttpPost("wishlist")]
    public async Task<IActionResult> AddToWishlist(AddWishlistItemRequest request)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        if (!await _db.Products.AnyAsync(item => item.Id == request.ProductId)) return NotFound();
        var existing = await _db.WishlistItems.SingleOrDefaultAsync(item =>
            item.CustomerId == customerId && item.ProductId == request.ProductId);
        if (existing is not null) return Ok(new { existing.Id, existing.ProductId });

        var wishlistItem = new WishlistItem { CustomerId = customerId.Value, ProductId = request.ProductId };
        _db.WishlistItems.Add(wishlistItem);
        await _db.SaveChangesAsync();
        return Ok(new { wishlistItem.Id, wishlistItem.ProductId });
    }

    [HttpDelete("wishlist/{productId:int}")]
    public async Task<IActionResult> RemoveFromWishlist(int productId)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var item = await _db.WishlistItems.SingleOrDefaultAsync(entry =>
            entry.CustomerId == customerId && entry.ProductId == productId);
        if (item is null) return NotFound();
        _db.WishlistItems.Remove(item);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("notifications")]
    public async Task<IActionResult> Notifications()
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var items = await _db.Notifications.AsNoTracking()
            .Where(item => item.CustomerId == customerId)
            .OrderByDescending(item => item.CreatedAtUtc)
            .Take(100)
            .Select(item => new { item.Id, item.Title, item.Message, item.IsRead, item.CreatedAtUtc })
            .ToListAsync();
        return Ok(items);
    }

    [HttpPatch("notifications/{notificationId:int}/read")]
    public async Task<IActionResult> MarkNotificationRead(int notificationId)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var notification = await _db.Notifications.SingleOrDefaultAsync(item =>
            item.Id == notificationId && item.CustomerId == customerId);
        if (notification is null) return NotFound();
        notification.IsRead = true;
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("orders")]
    public async Task<IActionResult> Orders(
        [FromQuery] string? search,
        [FromQuery] string? status,
        [FromQuery] string? paymentStatus,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string sort = "newest")
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Orders.AsNoTracking()
            .Include(order => order.Customer)
            .Where(order => order.CustomerId == customerId);
        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(order => order.OrderNumber.Contains(search.Trim()));
        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(order => order.Status == status);
        if (!string.IsNullOrWhiteSpace(paymentStatus))
            query = query.Where(order => order.PaymentStatus == paymentStatus);
        if (from.HasValue)
            query = query.Where(order => order.CreatedAt >= from.Value);
        if (to.HasValue)
            query = query.Where(order => order.CreatedAt <= to.Value);

        var total = await query.CountAsync();
        var orderedQuery = sort.Equals("oldest", StringComparison.OrdinalIgnoreCase)
            ? query.OrderBy(order => order.CreatedAt)
            : query.OrderByDescending(order => order.CreatedAt);
        var orders = await orderedQuery
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(order => new
            {
                order.Id,
                order.OrderNumber,
                order.CreatedAt,
                order.Total,
                order.PaymentMethod,
                order.PaymentStatus,
                order.Status,
                items = _db.OrderItems.AsNoTracking()
                    .Where(item => item.OrderId == order.Id)
                    .Select(item => new { item.Id, item.ProductName, item.ImageUrl, item.UnitPrice, item.Quantity })
                    .ToList()
            })
            .ToListAsync();

        return Ok(new { items = orders, total, page, pageSize });
    }

    [HttpGet("orders/{orderId:int}")]
    public async Task<IActionResult> OrderById(int orderId)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var order = await _db.Orders.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == orderId && item.CustomerId == customerId);
        if (order is null) return NotFound();

        var items = await _db.OrderItems.AsNoTracking()
            .Where(item => item.OrderId == orderId)
            .Select(item => new
            {
                item.Id,
                item.ProductId,
                item.ProductName,
                item.ImageUrl,
                item.UnitPrice,
                item.Quantity
            })
            .ToListAsync();
        var history = await _db.OrderStatusHistories.AsNoTracking()
            .Where(item => item.OrderId == orderId)
            .OrderBy(item => item.CreatedAtUtc)
            .Select(item => new { item.Status, item.Note, item.CreatedAtUtc })
            .ToListAsync();

        var subtotal = items.Sum(item => item.UnitPrice * item.Quantity);
        return Ok(new
        {
            order.Id,
            order.OrderNumber,
            order.CreatedAt,
            order.CustomerName,
            order.Email,
            order.Phone,
            order.Address,
            order.PaymentMethod,
            order.PaymentStatus,
            order.Status,
            subtotal,
            discount = 0m,
            deliveryCharge = 0m,
            tax = 0m,
            grandTotal = order.Total,
            items,
            timeline = history
        });
    }

    [HttpGet("orders/{orderId:int}/tracking")]
    public async Task<IActionResult> Tracking(int orderId)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var order = await _db.Orders.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == orderId && item.CustomerId == customerId);
        if (order is null) return NotFound();

        var history = await _db.OrderStatusHistories.AsNoTracking()
            .Where(item => item.OrderId == orderId)
            .OrderBy(item => item.CreatedAtUtc)
            .Select(item => new { item.Status, item.Note, item.CreatedAtUtc })
            .ToListAsync();

        return Ok(new
        {
            order.OrderNumber,
            order.Status,
            order.CreatedAt,
            deliveryLocation = order.Address,
            timeline = history
        });
    }

    [HttpPost("orders/{orderId:int}/cancel")]
    public async Task<IActionResult> CancelOrder(int orderId)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var order = await _db.Orders.FirstOrDefaultAsync(item => item.Id == orderId && item.CustomerId == customerId);
        if (order is null) return NotFound();
        if (order.Status is "Delivered" or "Cancelled" or "Refunded")
            return Conflict(new { message = "This order can no longer be cancelled." });

        order.Status = "Cancelled";
        order.PaymentStatus = order.PaymentStatus == "Paid" ? "Refunded" : "Failed";
        _db.OrderStatusHistories.Add(new OrderStatusHistory
        {
            OrderId = order.Id,
            Status = "Cancelled",
            Note = "Cancelled by customer"
        });
        await _db.SaveChangesAsync();
        return Ok(new { order.Id, order.Status, order.PaymentStatus });
    }

    [HttpGet("orders/{orderId:int}/invoice")]
    public async Task<IActionResult> Invoice(int orderId)
    {
        var customerId = GetCustomerId();
        if (customerId is null) return Unauthorized();
        var order = await _db.Orders.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == orderId && item.CustomerId == customerId);
        if (order is null) return NotFound();

        var items = await _db.OrderItems.AsNoTracking()
            .Where(item => item.OrderId == orderId)
            .ToListAsync();
        var invoice = new StringBuilder();
        invoice.AppendLine("TECH-NARA INVOICE");
        invoice.AppendLine($"Order: {order.OrderNumber}");
        invoice.AppendLine($"Date: {order.CreatedAt:yyyy-MM-dd}");
        invoice.AppendLine($"Customer: {order.CustomerName}");
        invoice.AppendLine();
        foreach (var item in items)
            invoice.AppendLine($"{item.ProductName} x {item.Quantity} - KES {(item.UnitPrice * item.Quantity):N2}");
        invoice.AppendLine();
        invoice.AppendLine($"Total: KES {order.Total:N2}");
        invoice.AppendLine($"Payment: {order.PaymentStatus}");
        return File(Encoding.UTF8.GetBytes(invoice.ToString()), "text/plain", $"{order.OrderNumber}-invoice.txt");
    }

    private int? GetCustomerId()
    {
        var value = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(value, out var id) ? id : null;
    }
}
