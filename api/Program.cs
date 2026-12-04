using Microsoft.EntityFrameworkCore;

var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads");
Directory.CreateDirectory(uploadsDir);

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<AppDb>(o => o.UseSqlite("Data Source=rotulador.db"));
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:4200").AllowAnyHeader().AllowAnyMethod()));

    builder.Services.AddHttpClient("ai", c =>
{
    c.BaseAddress = new Uri("http://localhost:8000");
    c.Timeout = TimeSpan.FromSeconds(60);
});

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

app.MapPost("/images/{id}/suggest", async (int id, AppDb db, IHttpClientFactory factory) =>
{
    var img = await db.Images.FindAsync(id);
    if (img is null) return Results.NotFound();

    var path = Path.Combine(uploadsDir, Path.GetFileName(img.Url));
    if (!File.Exists(path)) return Results.NotFound("Arquivo da imagem não encontrado.");

    try
    {
        using var content = new MultipartFormDataContent();
        content.Add(new ByteArrayContent(await File.ReadAllBytesAsync(path)), "file", img.FileName);

        var response = await factory.CreateClient("ai").PostAsync("/predict", content);
        if (!response.IsSuccessStatusCode)
            return Results.Problem("O serviço de IA retornou um erro.", statusCode: 502);

        var result = await response.Content.ReadFromJsonAsync<AiResponse>();
               var created = new List<Annotation>();
        var existing = await db.Annotations.Where(x => x.ImageItemId == id).ToListAsync();

        foreach (var b in result?.Boxes ?? new())
        {
            // pula a caixa se já existe outra com o mesmo rótulo na mesma região
            var duplicate = existing.Any(e =>
                string.Equals(e.Label, b.Label, StringComparison.OrdinalIgnoreCase) &&
                Geometry.Iou(e.X, e.Y, e.Width, e.Height, b.X, b.Y, b.Width, b.Height) > 0.5);
            if (duplicate) continue;

            var a = new Annotation
            {
                ImageItemId = id,
                Label = b.Label,
                X = b.X,
                Y = b.Y,
                Width = b.Width,
                Height = b.Height,
            };
            db.Annotations.Add(a);
            created.Add(a);
            existing.Add(a);
        }

        await db.SaveChangesAsync();
        return Results.Ok(created);
    }
    catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
    {
        return Results.Problem(
            "Não foi possível falar com o serviço de IA. Ele está rodando?",
            statusCode: 503);
    }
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
public record AiBox(string Label, double Confidence, double X, double Y, double Width, double Height);
public record AiResponse(List<AiBox> Boxes);
public static class Geometry
{
    // Interseção sobre união entre duas caixas (0 = sem contato, 1 = idênticas)
    public static double Iou(
        double ax, double ay, double aw, double ah,
        double bx, double by, double bw, double bh)
    {
        var ix = Math.Max(0, Math.Min(ax + aw, bx + bw) - Math.Max(ax, bx));
        var iy = Math.Max(0, Math.Min(ay + ah, by + bh) - Math.Max(ay, by));
        var inter = ix * iy;
        var union = aw * ah + bw * bh - inter;
        return union <= 0 ? 0 : inter / union;
    }
}