using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TechNara.Infrastructure;

namespace TechNara.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ProductsController : ControllerBase
{
    private readonly TechNaraDbContext _db;
    public ProductsController(TechNaraDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] string? search, [FromQuery] int? categoryId, [FromQuery] int page = 1, [FromQuery] int pageSize = 12)
    {
        var query = _db.Products.Include(x => x.Category).AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(x => x.Name.Contains(search) || x.Sku.Contains(search));
        if (categoryId.HasValue)
            query = query.Where(x => x.CategoryId == categoryId);

        var total = await query.CountAsync();
        var items = await query.OrderByDescending(x => x.Featured).ThenBy(x => x.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return Ok(new { items, total, page, pageSize });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
        => await _db.Products.Include(x => x.Category).AsNoTracking().FirstOrDefaultAsync(x => x.Id == id) is { } product
            ? Ok(product)
            : NotFound();
}
