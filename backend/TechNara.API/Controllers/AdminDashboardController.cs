using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TechNara.Infrastructure;

namespace TechNara.API.Controllers;

[ApiController]
[Authorize(Roles = "Administrator")]
[Route("api/admin/dashboard")]
public sealed class AdminDashboardController : ControllerBase
{
    private readonly TechNaraDbContext _db;

    public AdminDashboardController(TechNaraDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var today = now.Date;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var weekStart = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var chartStart = today.AddDays(-6);
        var chartEnd = today.AddDays(1);
        var paidStatuses = new[] { "Paid", "Completed" };
        var paidOrders = _db.Orders.Where(order =>
            paidStatuses.Contains(order.PaymentStatus) &&
            order.Status != "Cancelled" &&
            order.Status != "Refunded");

        var totalOrders = await _db.Orders.CountAsync(cancellationToken);
        var completedOrders = await _db.Orders.CountAsync(
            order => order.Status == "Delivered", cancellationToken);
        var cancelledOrders = await _db.Orders.CountAsync(
            order => order.Status == "Cancelled", cancellationToken);
        var pendingOrders = await _db.Orders.CountAsync(
            order => order.Status == "Pending" || order.Status == "Processing", cancellationToken);
        var totalCustomers = await _db.Customers.CountAsync(
            customer => customer.Role == "Customer", cancellationToken);
        var newCustomers = await _db.Customers.CountAsync(
            customer => customer.Role == "Customer" && customer.CreatedAt >= today, cancellationToken);
        var newCustomersThisWeek = await _db.Customers.CountAsync(
            customer => customer.Role == "Customer" && customer.CreatedAt >= weekStart, cancellationToken);
        var newCustomersThisMonth = await _db.Customers.CountAsync(
            customer => customer.Role == "Customer" && customer.CreatedAt >= monthStart, cancellationToken);
        var activeCustomers = await _db.Customers.CountAsync(
            customer => customer.Role == "Customer" && customer.IsActive && !customer.IsSuspended, cancellationToken);
        var suspendedCustomers = await _db.Customers.CountAsync(
            customer => customer.Role == "Customer" && customer.IsSuspended, cancellationToken);
        var customersWithOrders = await _db.Orders
            .Where(order => order.CustomerId.HasValue)
            .Select(order => order.CustomerId!.Value)
            .Distinct()
            .CountAsync(cancellationToken);
        var returningCustomers = await _db.Orders
            .Where(order => order.CustomerId.HasValue)
            .GroupBy(order => order.CustomerId!.Value)
            .Where(group => group.Count() > 1)
            .CountAsync(cancellationToken);
        var totalProducts = await _db.Products.CountAsync(cancellationToken);
        var lowStockCount = await _db.Products.CountAsync(
            product => product.StockQuantity > 0 && product.StockQuantity <= 10, cancellationToken);
        var outOfStockCount = await _db.Products.CountAsync(
            product => product.StockQuantity <= 0, cancellationToken);
        var paidOrderCount = await _db.Orders.CountAsync(
            order => paidStatuses.Contains(order.PaymentStatus), cancellationToken);
        var unpaidOrderCount = await _db.Orders.CountAsync(
            order => order.PaymentStatus == "Unpaid" || order.PaymentStatus == "Pending", cancellationToken);

        var totalRevenue = await paidOrders.SumAsync(order => (decimal?)order.Total, cancellationToken) ?? 0m;
        var todayRevenue = await paidOrders
            .Where(order => order.CreatedAt >= today && order.CreatedAt < today.AddDays(1))
            .SumAsync(order => (decimal?)order.Total, cancellationToken) ?? 0m;
        var monthlyRevenue = await paidOrders
            .Where(order => order.CreatedAt >= monthStart && order.CreatedAt < monthStart.AddMonths(1))
            .SumAsync(order => (decimal?)order.Total, cancellationToken) ?? 0m;

        var recentOrders = await _db.Orders
            .AsNoTracking()
            .OrderByDescending(order => order.CreatedAt)
            .Take(8)
            .Select(order => new
            {
                order.Id,
                order.OrderNumber,
                order.CustomerName,
                order.Email,
                order.Total,
                order.Status,
                order.PaymentStatus,
                order.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var lowStockProducts = await _db.Products
            .AsNoTracking()
            .Where(product => product.StockQuantity <= 10)
            .OrderBy(product => product.StockQuantity)
            .ThenBy(product => product.Name)
            .Take(8)
            .Select(product => new
            {
                product.Id,
                product.Name,
                product.ImageUrl,
                product.StockQuantity
            })
            .ToListAsync(cancellationToken);

        var chartOrders = await paidOrders
            .Where(order => order.CreatedAt >= chartStart && order.CreatedAt < chartEnd)
            .Select(order => new { order.CreatedAt, order.Total })
            .ToListAsync(cancellationToken);
        var dailyRevenue = Enumerable.Range(0, 7)
            .Select(offset =>
            {
                var day = chartStart.AddDays(offset);
                return new
                {
                    Date = day.ToString("yyyy-MM-dd"),
                    Revenue = chartOrders
                        .Where(order => order.CreatedAt.Date == day)
                        .Sum(order => order.Total)
                };
            })
            .ToArray();

        return Ok(new
        {
            totalRevenue,
            todayRevenue,
            monthlyRevenue,
            totalOrders,
            pendingOrders,
            completedOrders,
            cancelledOrders,
            totalCustomers,
            newCustomers,
            newCustomersThisWeek,
            newCustomersThisMonth,
            activeCustomers,
            suspendedCustomers,
            customersWithOrders,
            returningCustomers,
            totalProducts,
            lowStockCount,
            outOfStockCount,
            paidOrderCount,
            unpaidOrderCount,
            dailyRevenue,
            recentOrders,
            lowStockProducts
        });
    }
}
