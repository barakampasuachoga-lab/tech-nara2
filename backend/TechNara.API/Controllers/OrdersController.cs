using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using TechNara.Domain;
using TechNara.Infrastructure;

namespace TechNara.API.Controllers;

public record CreateOrderRequest(string SessionId, string CustomerName, string Email, string Phone, string Address, string PaymentMethod);

[ApiController]
[Route("api/[controller]")]
public class OrdersController : ControllerBase
{
    private readonly TechNaraDbContext _db;
    public OrdersController(TechNaraDbContext db) => _db = db;

    [HttpPost]
    [AllowAnonymous]
    public async Task<IActionResult> Create(CreateOrderRequest request)
    {
        int? customerId = GetOptionalCustomerId();
        if (User.Identity?.IsAuthenticated == true && !User.IsInRole("Customer"))
            return Forbid();

        Customer? customer = null;
        var sessionId = request.SessionId;
        if (customerId is int authenticatedCustomerId)
        {
            customer = await _db.Customers.SingleOrDefaultAsync(item =>
                item.Id == authenticatedCustomerId && item.IsActive);
            if (customer is null) return Unauthorized();
            sessionId = AuthController.GetCustomerCartId(authenticatedCustomerId);
        }
        else if (!Guid.TryParse(sessionId, out _))
        {
            return BadRequest(new { message = "A valid guest cart is required." });
        }

        var cart = await _db.CartItems.Include(x => x.Product).Where(x => x.SessionId == sessionId).ToListAsync();
        if (cart.Count == 0) return BadRequest("Cart is empty");
        if (cart.Any(x => x.Product is null || x.Quantity > x.Product.StockQuantity)) return BadRequest("A cart item is out of stock");

        var total = cart.Sum(x => (x.Product!.DiscountPrice ?? x.Product.Price) * x.Quantity);
        foreach (var item in cart) item.Product!.StockQuantity -= item.Quantity;

        var order = new Order
        {
            CustomerId = customerId,
            OrderNumber = $"TN-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(100000, 999999)}",
            CustomerName = customer?.Name ?? request.CustomerName,
            Email = customer?.Email ?? request.Email,
            Phone = request.Phone,
            Address = request.Address,
            PaymentMethod = request.PaymentMethod,
            PaymentStatus = "Unpaid",
            Status = "Pending",
            Total = total
        };
        _db.Orders.Add(order);
        await _db.SaveChangesAsync();

        foreach (var item in cart)
        {
            _db.OrderItems.Add(new OrderItem
            {
                OrderId = order.Id,
                ProductId = item.ProductId,
                ProductName = item.Product!.Name,
                ImageUrl = item.Product.ImageUrl,
                UnitPrice = item.Product.DiscountPrice ?? item.Product.Price,
                Quantity = item.Quantity
            });
        }
        _db.OrderStatusHistories.Add(new OrderStatusHistory
        {
            OrderId = order.Id,
            Status = "Pending",
            Note = "Order placed"
        });
        _db.CartItems.RemoveRange(cart);
        await _db.SaveChangesAsync();
        return Ok(order);
    }

    [HttpGet]
    [Authorize(Roles = "Administrator")]
    public async Task<IActionResult> Get() => Ok(await _db.Orders.AsNoTracking().OrderByDescending(x => x.CreatedAt).ToListAsync());

    [HttpGet("{id:int}")]
    [Authorize(Roles = "Administrator")]
    public async Task<IActionResult> GetById(int id)
        => await _db.Orders.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id) is { } order
            ? Ok(order)
            : NotFound();

    [HttpPatch("{id:int}/status")]
    [Authorize(Roles = "Administrator")]
    public async Task<IActionResult> UpdateStatus(int id, [FromQuery] string status)
    {
        var order = await _db.Orders.FindAsync(id);
        if (order is null) return NotFound();
        order.Status = status;
        await _db.SaveChangesAsync();
        return Ok(order);
    }

    private int? GetOptionalCustomerId()
    {
        var value = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(value, out var id) ? id : null;
    }
}
