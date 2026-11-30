using Microsoft.EntityFrameworkCore;
using TechNara.Domain;

namespace TechNara.Infrastructure;

public class TechNaraDbContext : DbContext
{
    public TechNaraDbContext(DbContextOptions<TechNaraDbContext> options) : base(options) { }

    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<CartItem> CartItems => Set<CartItem>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<WishlistItem> WishlistItems => Set<WishlistItem>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderStatusHistory> OrderStatusHistories => Set<OrderStatusHistory>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Product>().Property(x => x.Price).HasPrecision(18, 2);
        modelBuilder.Entity<Product>().Property(x => x.DiscountPrice).HasPrecision(18, 2);
        modelBuilder.Entity<Order>().Property(x => x.Total).HasPrecision(18, 2);
        modelBuilder.Entity<Product>().HasIndex(x => x.Sku).IsUnique();
        modelBuilder.Entity<Category>().HasIndex(x => x.Slug).IsUnique();
        modelBuilder.Entity<CartItem>().HasIndex(x => new { x.SessionId, x.ProductId }).IsUnique();
        modelBuilder.Entity<Customer>().HasIndex(x => x.Email).IsUnique();
        modelBuilder.Entity<Customer>().Property(x => x.Email).HasMaxLength(254);
        modelBuilder.Entity<Customer>().Property(x => x.Name).HasMaxLength(120);
        modelBuilder.Entity<Customer>().Property(x => x.Phone).HasMaxLength(32);
        modelBuilder.Entity<Customer>().Property(x => x.ProfilePictureUrl).HasMaxLength(2048);
        modelBuilder.Entity<Customer>().Property(x => x.PasswordHash).HasMaxLength(512);
        modelBuilder.Entity<Customer>().HasIndex(x => x.CreatedAt);
        modelBuilder.Entity<Customer>().HasIndex(x => x.LastLoginAtUtc);
        modelBuilder.Entity<AuditLog>().Property(x => x.ActorRole).HasMaxLength(64);
        modelBuilder.Entity<AuditLog>().Property(x => x.Action).HasMaxLength(120);
        modelBuilder.Entity<AuditLog>().Property(x => x.EntityType).HasMaxLength(120);
        modelBuilder.Entity<AuditLog>().Property(x => x.EntityId).HasMaxLength(128);
        modelBuilder.Entity<AuditLog>().HasIndex(x => new { x.EntityType, x.EntityId, x.CreatedAtUtc });
        modelBuilder.Entity<RefreshToken>().HasIndex(x => x.TokenHash).IsUnique();
        modelBuilder.Entity<RefreshToken>().HasIndex(x => x.CustomerId);
        modelBuilder.Entity<PasswordResetToken>().HasIndex(x => x.TokenHash).IsUnique();
        modelBuilder.Entity<PasswordResetToken>()
            .HasOne(x => x.Customer)
            .WithMany()
            .HasForeignKey(x => x.CustomerId)
            .OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<RefreshToken>()
            .HasOne(x => x.Customer)
            .WithMany()
            .HasForeignKey(x => x.CustomerId)
            .OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<WishlistItem>().HasIndex(x => new { x.CustomerId, x.ProductId }).IsUnique();
        modelBuilder.Entity<Notification>().HasIndex(x => new { x.CustomerId, x.IsRead });
        modelBuilder.Entity<Order>().HasIndex(x => x.CustomerId);
        modelBuilder.Entity<OrderItem>().Property(x => x.UnitPrice).HasPrecision(18, 2);
        modelBuilder.Entity<OrderItem>().HasIndex(x => x.OrderId);
        modelBuilder.Entity<OrderStatusHistory>().HasIndex(x => new { x.OrderId, x.CreatedAtUtc });
        modelBuilder.Entity<Order>()
            .HasOne(x => x.Customer)
            .WithMany()
            .HasForeignKey(x => x.CustomerId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<Category>().HasData(
            new Category { Id = 1, Name = "Smartphones", Slug = "smartphones", Icon = "smartphone" },
            new Category { Id = 2, Name = "Laptops", Slug = "laptops", Icon = "laptop" },
            new Category { Id = 3, Name = "Gaming", Slug = "gaming", Icon = "gamepad" },
            new Category { Id = 4, Name = "Audio", Slug = "audio", Icon = "headphones" },
            new Category { Id = 5, Name = "Accessories", Slug = "accessories", Icon = "cable" }
        );

        modelBuilder.Entity<Product>().HasData(
            new Product { Id = 1, Name = "Samsung Galaxy S24 Ultra", Slug = "samsung-galaxy-s24-ultra", Sku = "SAM-S24-U", Description = "Flagship smartphone with a premium camera system and stunning display.", ShortDescription = "Titanium. AI. Extraordinary.", Price = 154999, DiscountPrice = 149999, StockQuantity = 18, Brand = "Samsung", ImageUrl = "https://images.unsplash.com/photo-1610945265064-0e34e5519bbf?auto=format&fit=crop&w=900&q=80", Rating = 4.8, ReviewCount = 126, Featured = true, NewArrival = true, CategoryId = 1 },
            new Product { Id = 2, Name = "Apple MacBook Air M3", Slug = "apple-macbook-air-m3", Sku = "APL-MBA-M3", Description = "Powerful, quiet and remarkably thin laptop for work and study.", ShortDescription = "Supercharged by M3.", Price = 139999, DiscountPrice = 132999, StockQuantity = 12, Brand = "Apple", ImageUrl = "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80", Rating = 4.9, ReviewCount = 89, Featured = true, BestSeller = true, CategoryId = 2 },
            new Product { Id = 3, Name = "PlayStation 5 Slim", Slug = "playstation-5-slim", Sku = "PS5-SLIM", Description = "Play has no limits with the ultra-fast PS5 Slim console.", ShortDescription = "Next-gen performance.", Price = 76999, StockQuantity = 9, Brand = "Sony", ImageUrl = "https://images.unsplash.com/photo-1606813907291-d86efa9b94db?auto=format&fit=crop&w=900&q=80", Rating = 4.7, ReviewCount = 74, Featured = true, BestSeller = true, CategoryId = 3 },
            new Product { Id = 4, Name = "Sony WH-1000XM5", Slug = "sony-wh-1000xm5", Sku = "SONY-XM5", Description = "Industry-leading noise cancellation and premium sound.", ShortDescription = "Silence, beautifully delivered.", Price = 44999, DiscountPrice = 39999, StockQuantity = 25, Brand = "Sony", ImageUrl = "https://images.unsplash.com/photo-1618366712010-f4ae9c647dcb?auto=format&fit=crop&w=900&q=80", Rating = 4.8, ReviewCount = 203, Featured = true, CategoryId = 4 },
            new Product { Id = 5, Name = "Logitech MX Mechanical", Slug = "logitech-mx-mechanical", Sku = "LOG-MX-MECH", Description = "Performance wireless mechanical keyboard for precision typing.", ShortDescription = "Low-profile, high performance.", Price = 18999, StockQuantity = 31, Brand = "Logitech", ImageUrl = "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80", Rating = 4.6, ReviewCount = 61, Featured = true, NewArrival = true, CategoryId = 5 },
            new Product { Id = 6, Name = "Dell XPS 13 Plus", Slug = "dell-xps-13-plus", Sku = "DELL-XPS13", Description = "Compact premium laptop built for serious mobile productivity.", ShortDescription = "Ultra-portable power.", Price = 179999, DiscountPrice = 169999, StockQuantity = 7, Brand = "Dell", ImageUrl = "https://images.unsplash.com/photo-1593642702821-c8da6771f0c6?auto=format&fit=crop&w=900&q=80", Rating = 4.5, ReviewCount = 48, Featured = true, CategoryId = 2 }
        );
    }
}
