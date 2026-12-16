using KnowledgeCollector.Intelligence.Services;
using KnowledgeCollector.Intelligence.Services.Interfaces;
using KnowledgeCollector.Intelligence.Commands;
using KnowledgeCollector.Intelligence.Tools;
using API.Configurations;
using MongoDB.Driver;
using Mediator;
using Mediator.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Identity.Web;
using API.Authorization;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOptions<EntraIdentitySettings>()
    .Bind(builder.Configuration.GetSection("AzureAd"))
    .Validate(settings => settings.IsValid(),
        "AzureAd must configure the common authority, API audience, client ID, and service-principal tenant.")
    .ValidateOnStart();
builder.Services.AddOptions<ChatAuthorizationSettings>()
    .Bind(builder.Configuration.GetSection("ChatAuthorization"))
    .Validate(settings => settings.IsValid(),
        "ChatAuthorization must configure a scope, valid tenant and issuer allow-lists, and personal account IDs.")
    .ValidateOnStart();
builder.Services.AddSingleton(sp =>
    sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<ChatAuthorizationSettings>>().Value);
builder.Services.AddSingleton<ChatIdentityService>();
builder.Services.AddSingleton<IAuthorizationHandler, ChatAccessHandler>();

// Add services to the container.
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();
builder.Services.AddControllers();

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy => policy
        .WithOrigins(allowedOrigins)
        .WithHeaders("Authorization", "Content-Type")
        .WithMethods("GET", "POST", "PATCH")));

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApi(builder.Configuration);
builder.Services.PostConfigure<JwtBearerOptions>(
    JwtBearerDefaults.AuthenticationScheme,
    options => options.IncludeErrorDetails = false);
//always require [AllowAnonymous] to enable authless use of end-points
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
    .AddPolicy(ChatAccessRequirement.PolicyName, policy =>
        policy.RequireAuthenticatedUser().AddRequirements(new ChatAccessRequirement()));

builder.Services.AddOptions<MongoDbSettings>()
    .Bind(builder.Configuration.GetSection("MongoDbSettings"))
    .Validate(settings =>
        !string.IsNullOrWhiteSpace(settings.ConnectionString)
        && !string.IsNullOrWhiteSpace(settings.DatabaseName),
        "MongoDbSettings must configure a connection string and database name.")
    .ValidateOnStart();

builder.Services.AddSingleton<IMongoClient>(sp =>
    new MongoClient(
        sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<MongoDbSettings>>()
            .Value.ConnectionString));

builder.Services.AddScoped<IMongoDatabase>(sp =>
{
    var client = sp.GetRequiredService<IMongoClient>();
    var settings = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<MongoDbSettings>>().Value;
    return client.GetDatabase(settings.DatabaseName);
});

builder.Services.AddScoped<ITokenService, AzureTokenService>();
builder.Services.AddScoped(sp => new Microsoft.Graph.GraphServiceClient(sp.GetRequiredService<ITokenService>().GetTokenCredential()));
builder.Services.AddScoped<HttpClient>();
builder.Services.AddScoped<ITool, FileReader>();
builder.Services.AddScoped<IAIChatService, OpenAIChatService>();

builder.Services.AddScoped<IMediator, Mediator.Mediator>();
MediatorHandler.RegisterHandlers(builder.Services);


var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
}

app.UseHttpsRedirection();

app.UseCors();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

public partial class Program { }
