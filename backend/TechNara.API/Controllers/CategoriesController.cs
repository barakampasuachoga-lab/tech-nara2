using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TechNara.Infrastructure;

namespace TechNara.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class CategoriesController : ControllerBase
{
    private readonly TechNaraDbContext _db;
    public CategoriesController(TechNaraDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Get() => Ok(await _db.Categories.AsNoTracking().ToListAsync());
}
