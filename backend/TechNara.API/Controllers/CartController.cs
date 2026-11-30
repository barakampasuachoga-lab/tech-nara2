using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TechNara.Domain;
using TechNara.Infrastructure;

namespace TechNara.API.Controllers;

/// <summary>Product and quantity to add to a cart.</summary>
public sealed record AddCartItemRequest(int ProductId, int Quantity = 1);

[ApiController]
[Route("api/[controller]")]
public class CartController : ControllerBase
{
    private readonly TechNaraDbContext _db;
    public CartController(TechNaraDbContext db) => _db = db;

    [HttpGet("{sessionId}")]
    [AllowAnonymous]
    public async Task<IActionResult> Get(string sessionId)
    {
        if (!IsGuestSession(sessionId)) return BadRequest(new { message = "Invalid guest cart." });
        return Ok(await _db.CartItems.Include(x => x.Product).AsNoTracking()
            .Where(x => x.SessionId == sessionId).ToListAsync());
    }

    [HttpGet("mine")]
    [Authorize(Roles = "Customer")]
    public async Task<IActionResult> GetMine()
    {
        var sessionId = GetCustomerCartId();
        if (sessionId is null) return Unauthorized();
        return Ok(await _db.CartItems.Include(x => x.Product).AsNoTracking()
            .Where(x => x.SessionId == sessionId).ToListAsync());
    }

    [HttpPost("{sessionId}")]
    [AllowAnonymous]
    public async Task<IActionResult> Add(string sessionId, AddCartItemRequest request)
    {
        if (!IsGuestSession(sessionId)) return BadRequest(new { message = "Invalid guest cart." });
        var product = await _db.Products.FindAsync(request.ProductId);
        if (product is null) return NotFound("Product not found");
        if (request.Quantity < 1) return BadRequest("Quantity must be at least 1");
        if (product.StockQuantity < request.Quantity) return BadRequest("Insufficient stock");

        var item = await _db.CartItems.FirstOrDefaultAsync(x => x.SessionId == sessionId && x.ProductId == request.ProductId);
        if (item is null)
        {
            item = new CartItem { SessionId = sessionId, ProductId = request.ProductId, Quantity = request.Quantity };
            _db.CartItems.Add(item);
        }
        else
        {
            item.Quantity += request.Quantity;
            if (item.Quantity > product.StockQuantity) return BadRequest("Insufficient stock");
        }
        await _db.SaveChangesAsync();
        return Ok(await _db.CartItems.Include(x => x.Product).FirstAsync(x => x.Id == item.Id));
    }

    [HttpPost("mine")]
    [Authorize(Roles = "Customer")]
    public Task<IActionResult> AddMine(AddCartItemRequest request)
        => AddToCartAsync(GetCustomerCartId(), request);

    [HttpPut("{sessionId}/{productId}")]
    [AllowAnonymous]
    public async Task<IActionResult> Update(string sessionId, int productId, [FromQuery] int quantity)
    {
        if (!IsGuestSession(sessionId)) return BadRequest(new { message = "Invalid guest cart." });
        var item = await _db.CartItems.FirstOrDefaultAsync(x => x.SessionId == sessionId && x.ProductId == productId);
        if (item is null) return NotFound();
        if (quantity <= 0)
        {
            _db.CartItems.Remove(item);
        }
        else
        {
            var product = await _db.Products.FindAsync(productId);
            if (product is null) return NotFound("Product not found");
            if (quantity > product.StockQuantity) return BadRequest("Insufficient stock");
            item.Quantity = quantity;
        }
        await _db.SaveChangesAsync();
        return Ok();
    }

    [HttpPut("mine/{productId:int}")]
    [Authorize(Roles = "Customer")]
    public Task<IActionResult> UpdateMine(int productId, [FromQuery] int quantity)
        => UpdateCartAsync(GetCustomerCartId(), productId, quantity);

    [HttpDelete("{sessionId}/{productId}")]
    [AllowAnonymous]
    public async Task<IActionResult> Remove(string sessionId, int productId)
    {
        if (!IsGuestSession(sessionId)) return BadRequest(new { message = "Invalid guest cart." });
        var item = await _db.CartItems.FirstOrDefaultAsync(x => x.SessionId == sessionId && x.ProductId == productId);
        if (item is null) return NotFound();
        _db.CartItems.Remove(item);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpDelete("mine/{productId:int}")]
    [Authorize(Roles = "Customer")]
    public async Task<IActionResult> RemoveMine(int productId)
    {
        var sessionId = GetCustomerCartId();
        if (sessionId is null) return Unauthorized();
        var item = await _db.CartItems.FirstOrDefaultAsync(x =>
            x.SessionId == sessionId && x.ProductId == productId);
        if (item is null) return NotFound();
        _db.CartItems.Remove(item);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    private async Task<IActionResult> AddToCartAsync(string? sessionId, AddCartItemRequest request)
    {
        if (sessionId is null) return Unauthorized();
        var product = await _db.Products.FindAsync(request.ProductId);
        if (product is null) return NotFound("Product not found");
        if (request.Quantity < 1) return BadRequest("Quantity must be at least 1");
        if (request.Quantity > product.StockQuantity) return BadRequest("Insufficient stock");

        var item = await _db.CartItems.FirstOrDefaultAsync(x =>
            x.SessionId == sessionId && x.ProductId == request.ProductId);
        if (item is null)
        {
            item = new CartItem { SessionId = sessionId, ProductId = request.ProductId, Quantity = request.Quantity };
            _db.CartItems.Add(item);
        }
        else
        {
            if (item.Quantity + request.Quantity > product.StockQuantity)
                return BadRequest("Insufficient stock");
            item.Quantity += request.Quantity;
        }

        await _db.SaveChangesAsync();
        return Ok(await _db.CartItems.Include(x => x.Product).FirstAsync(x => x.Id == item.Id));
    }

    private async Task<IActionResult> UpdateCartAsync(string? sessionId, int productId, int quantity)
    {
        if (sessionId is null) return Unauthorized();
        var item = await _db.CartItems.FirstOrDefaultAsync(x => x.SessionId == sessionId && x.ProductId == productId);
        if (item is null) return NotFound();
        if (quantity <= 0)
        {
            _db.CartItems.Remove(item);
        }
        else
        {
            var product = await _db.Products.FindAsync(productId);
            if (product is null) return NotFound("Product not found");
            if (quantity > product.StockQuantity) return BadRequest("Insufficient stock");
            item.Quantity = quantity;
        }
        await _db.SaveChangesAsync();
        return Ok();
    }

    private string? GetCustomerCartId()
    {
        var value = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(value, out var customerId)
            ? AuthController.GetCustomerCartId(customerId)
            : null;
    }

    private bool IsGuestSession(string sessionId)
        => Guid.TryParse(sessionId, out _) &&
           !sessionId.StartsWith("customer-", StringComparison.OrdinalIgnoreCase);
}
