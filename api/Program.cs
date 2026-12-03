using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

var uploadsDir = Path.Combine(builder.Environment.ContentRootPath, "wwwroot", "uploads");
Directory.CreateDirectory(uploadsDir);

builder.Services.AddDbContext<AppDb>(o => o.UseSqlite("Data Source=rotulador.db"));
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:4200").AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

using (var scope = app.Services.CreateScope())
    scope.ServiceProvider.GetRequiredService<AppDb>().Database.EnsureCreated();

app.UseCors();
app.UseStaticFiles();

app.MapPost("/images", async (IFormFile file, AppDb db) =>
{
    var name = $"{Guid.NewGuid()}{Path.GetExtension(file.FileName)}";
    using (var fs = File.Create(Path.Combine(uploadsDir, name)))
        await file.CopyToAsync(fs);

    var img = new ImageItem { FileName = file.FileName, Url = $"/uploads/{name}" };
    db.Images.Add(img);
    await db.SaveChangesAsync();
    return Results.Ok(img);
}).DisableAntiforgery();

app.MapGet("/images", (AppDb db) => db.Images.Include(i => i.Annotations).ToListAsync());

app.MapGet("/images/{id}/annotations", (int id, AppDb db) =>
    db.Annotations.Where(a => a.ImageItemId == id).ToListAsync());

app.MapPost("/images/{id}/annotations", async (int id, Annotation a, AppDb db) =>
{
    a.Id = 0;
    a.ImageItemId = id;
    db.Annotations.Add(a);
    await db.SaveChangesAsync();
    return Results.Ok(a);
});

app.MapDelete("/annotations/{id}", async (int id, AppDb db) =>
{
    var a = await db.Annotations.FindAsync(id);
    if (a is null) return Results.NotFound();
    db.Annotations.Remove(a);
    await db.SaveChangesAsync();
    return Results.NoContent();
});

app.Run();

public class ImageItem
{
    public int Id { get; set; }
    public string FileName { get; set; } = "";
    public string Url { get; set; } = "";
    public List<Annotation> Annotations { get; set; } = new();
}

public class Annotation
{
    public int Id { get; set; }
    public int ImageItemId { get; set; }
    public string Label { get; set; } = "";
    public double X { get; set; }
    public double Y { get; set; }
    public double Width { get; set; }
    public double Height { get; set; }
}

public class AppDb : DbContext
{
    public AppDb(DbContextOptions<AppDb> o) : base(o) { }
    public DbSet<ImageItem> Images => Set<ImageItem>();
    public DbSet<Annotation> Annotations => Set<Annotation>();
}