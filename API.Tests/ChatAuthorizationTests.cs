using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using API.Configurations;
using Azure.Core;
using Command.Chat;
using Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;
using Mediator.Interfaces;
using Query.Chat;
using Xunit;

public sealed class ChatAuthorizationTests
{
    private const string ApiAudience = "api://api-test";
    private const string RequiredScope = "chat.access";
    private const string OrganizationTenant = "11111111-1111-4111-8111-111111111111";
    private const string ConsumerTenant = "9188040d-6c0c-4c5b-8a3c-3f91d4d8c6f7";
    private const string DisallowedTenant = "22222222-2222-4222-8222-222222222222";
    private static readonly string OrganizationIssuer =
        $"https://login.microsoftonline.com/{OrganizationTenant}/v2.0";
    private static readonly string ConsumerIssuer =
        $"https://login.microsoftonline.com/{ConsumerTenant}/v2.0";
    private static readonly string DisallowedIssuer =
        $"https://login.microsoftonline.com/{DisallowedTenant}/v2.0";
    private static readonly Guid AccountObjectId =
        Guid.Parse("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    private static readonly Guid UnlistedPersonalObjectId =
        Guid.Parse("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");

    [Fact]
    public async Task ChatEndpointsRequireBearerCredentials()
    {
        await using var factory = new ChatApiFactory();
        using var client = factory.CreateClient();

        Assert.Equal(401, (int)(await client.GetAsync("/api/chat")).StatusCode);
        Assert.Equal(401, (int)(await client.PostAsync("/api/chat", null)).StatusCode);
        Assert.Equal(401, (int)(await client.GetAsync($"/api/chat/{ObjectId()}")).StatusCode);
        Assert.Equal(401, (int)(await PatchAsync(client, ObjectId())).StatusCode);
        Assert.Equal(200, (int)(await client.GetAsync("/api/healthcheck")).StatusCode);
    }

    [Theory]
    [InlineData("expired")]
    [InlineData("wrong-audience")]
    [InlineData("wrong-issuer")]
    [InlineData("invalid-signature")]
    [InlineData("id-token")]
    public async Task InvalidTokensAreRejected(string tokenKind)
    {
        await using var factory = new ChatApiFactory();
        using var client = factory.CreateClient();
        var token = factory.CreateToken(
            OrganizationTenant,
            OrganizationIssuer,
            scope: tokenKind == "id-token" ? null : RequiredScope,
            expires: tokenKind == "expired" ? DateTime.UtcNow.AddMinutes(-5) : null,
            audience: tokenKind is "wrong-audience" or "id-token" ? "frontend-client" : ApiAudience,
            issuerOverride: tokenKind == "wrong-issuer"
                ? "https://login.microsoftonline.com/33333333-3333-4333-8333-333333333333/v2.0"
                : null,
            useInvalidSigningKey: tokenKind == "invalid-signature");

        using var response = await GetWithToken(client, "/api/chat", token);
        Assert.Equal(401, (int)response.StatusCode);
        Assert.DoesNotContain(
            token,
            await response.Content.ReadAsStringAsync(),
            StringComparison.Ordinal);
    }

    [Fact]
    public void IdentityConfigurationFailsClosedWhenRequiredValuesAreMissing()
    {
        Assert.False(new EntraIdentitySettings().IsValid());
        Assert.False(new ChatAuthorizationSettings().IsValid());

        var personalAccountsWithoutAnAllowList = new ChatAuthorizationSettings
        {
            RequiredScope = RequiredScope,
            AllowedTenantIds = [ConsumerTenant],
            AllowedIssuers = [ConsumerIssuer]
        };
        Assert.False(personalAccountsWithoutAnAllowList.IsValid());
    }

    [Fact]
    public async Task MissingScopeDisallowedTenantAndMissingIdentityClaimsAreForbidden()
    {
        await using var factory = new ChatApiFactory();
        using var client = factory.CreateClient();

        var noScope = factory.CreateToken(OrganizationTenant, OrganizationIssuer, scope: "profile");
        Assert.Equal(403, (int)(await GetWithToken(client, "/api/chat", noScope)).StatusCode);

        var disallowedTenant = factory.CreateToken(DisallowedTenant, DisallowedIssuer);
        Assert.Equal(403, (int)(await GetWithToken(client, "/api/chat", disallowedTenant)).StatusCode);

        var unlistedPersonalAccount = factory.CreateToken(
            ConsumerTenant, ConsumerIssuer, objectId: UnlistedPersonalObjectId);
        Assert.Equal(403, (int)(await GetWithToken(client, "/api/chat", unlistedPersonalAccount)).StatusCode);

        var noObjectId = factory.CreateToken(
            OrganizationTenant, OrganizationIssuer, includeObjectId: false);
        Assert.Equal(403, (int)(await GetWithToken(client, "/api/chat", noObjectId)).StatusCode);

        var noTenantId = factory.CreateToken(
            OrganizationTenant, OrganizationIssuer, includeTenantId: false);
        Assert.Equal(403, (int)(await GetWithToken(client, "/api/chat", noTenantId)).StatusCode);
    }

    [Theory]
    [InlineData(OrganizationTenant)]
    [InlineData(ConsumerTenant)]
    public async Task BothAccountCategoriesCanStartSessions(string tenantId)
    {
        await using var factory = new ChatApiFactory();
        using var client = factory.CreateClient();
        var issuer = tenantId == ConsumerTenant ? ConsumerIssuer : OrganizationIssuer;

        using var response = await PostWithToken(
            client,
            "/api/chat",
            factory.CreateToken(tenantId, issuer));

        Assert.Equal(200, (int)response.StatusCode);
        Assert.NotEqual(Guid.Empty, factory.Mediator.LastCreatedOwner);
    }

    [Fact]
    public async Task SessionOwnershipProtectsReadsAndContinuationIncludingLegacySessions()
    {
        await using var factory = new ChatApiFactory();
        using var client = factory.CreateClient();
        var ownerToken = factory.CreateToken(OrganizationTenant, OrganizationIssuer);
        var otherToken = factory.CreateToken(ConsumerTenant, ConsumerIssuer);

        using var beginResponse = await PostWithToken(client, "/api/chat", ownerToken);
        var sessionId = await ReadSessionId(beginResponse);

        Assert.Equal(200, (int)(await GetWithToken(client, $"/api/chat/{sessionId}", ownerToken)).StatusCode);
        Assert.Equal(200, (int)(await PatchWithToken(client, sessionId, ownerToken)).StatusCode);
        Assert.Equal(404, (int)(await GetWithToken(client, $"/api/chat/{sessionId}", otherToken)).StatusCode);
        Assert.Equal(404, (int)(await PatchWithToken(client, sessionId, otherToken)).StatusCode);

        var listedSessions = await GetWithToken(client, "/api/chat", ownerToken);
        using (var listing = await System.Text.Json.JsonDocument.ParseAsync(
                   await listedSessions.Content.ReadAsStreamAsync()))
        {
            var listed = listing.RootElement.EnumerateArray().Single();
            Assert.Equal(sessionId, listed.GetProperty("id").GetString());
            Assert.Equal(System.Text.Json.JsonValueKind.String, listed.GetProperty("id").ValueKind);
        }

        var legacyId = factory.Mediator.AddSession(Guid.Empty);
        Assert.Equal(404, (int)(await GetWithToken(client, $"/api/chat/{legacyId}", ownerToken)).StatusCode);
        Assert.Equal(404, (int)(await PatchWithToken(client, legacyId, ownerToken)).StatusCode);
        var missingId = ObjectId();
        Assert.Equal(404, (int)(await GetWithToken(client, $"/api/chat/{missingId}", ownerToken)).StatusCode);
        Assert.Equal(404, (int)(await PatchWithToken(client, missingId, ownerToken)).StatusCode);
    }

    [Fact]
    public async Task AuthenticatedPipelinePreservesCertificateServiceIdentity()
    {
        await using var factory = new ChatApiFactory();
        using var client = factory.CreateClient();
        var token = factory.CreateToken(OrganizationTenant, OrganizationIssuer);

        using var response = await GetWithToken(client, "/api/chat", token);
        Assert.Equal(200, (int)response.StatusCode);

        using var scope = factory.Services.CreateScope();
        var serviceIdentity = scope.ServiceProvider
            .GetRequiredService<KnowledgeCollector.Intelligence.Services.Interfaces.ITokenService>();
        Assert.IsAssignableFrom<TokenCredential>(serviceIdentity.GetTokenCredential());
    }

    private static string ObjectId() => MongoDB.Bson.ObjectId.GenerateNewId().ToString();

    private static async Task<HttpResponseMessage> GetWithToken(
        HttpClient client,
        string path,
        string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue(
            "Bearer", token);
        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> PostWithToken(
        HttpClient client,
        string path,
        string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent("")
        };
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue(
            "Bearer", token);
        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> PatchAsync(HttpClient client, string sessionId)
    {
        var content = new StringContent(
            $$"""{"sessionId":"{{sessionId}}","message":"continue"}""");
        content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(
            "application/json");
        return await client.PatchAsync("/api/chat", content);
    }

    private static async Task<HttpResponseMessage> PatchWithToken(
        HttpClient client,
        string sessionId,
        string token)
    {
        var content = new StringContent(
            $$"""{"sessionId":"{{sessionId}}","message":"continue"}""");
        content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(
            "application/json");
        using var request = new HttpRequestMessage(HttpMethod.Patch, "/api/chat")
        {
            Content = content
        };
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue(
            "Bearer", token);
        return await client.SendAsync(request);
    }

    private static async Task<string> ReadSessionId(HttpResponseMessage response)
    {
        using var document = await System.Text.Json.JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync());
        return document.RootElement.GetProperty("sessionId").GetString()!;
    }

    private sealed class ChatApiFactory : WebApplicationFactory<Program>
    {
        private readonly SymmetricSecurityKey _signingKey =
            new(RandomNumberGenerator.GetBytes(32));
        private readonly SymmetricSecurityKey _invalidSigningKey =
            new(RandomNumberGenerator.GetBytes(32));
        private readonly string _certificatePath = Path.Combine(
            AppContext.BaseDirectory, $"{Guid.NewGuid():N}.pfx");

        public FakeMediator Mediator { get; } = new();

        public ChatApiFactory()
        {
            using var rsa = RSA.Create(2048);
            var request = new CertificateRequest(
                "CN=API test service identity",
                rsa,
                HashAlgorithmName.SHA256,
                RSASignaturePadding.Pkcs1);
            using var certificate = request.CreateSelfSigned(
                DateTimeOffset.UtcNow.AddMinutes(-1),
                DateTimeOffset.UtcNow.AddDays(1));
            File.WriteAllBytes(
                _certificatePath,
                certificate.Export(X509ContentType.Pfx));
        }

        public string CreateToken(
            string tenantId,
            string issuer,
            string? scope = RequiredScope,
            DateTime? expires = null,
            string? audience = ApiAudience,
            string? issuerOverride = null,
            bool useInvalidSigningKey = false,
            bool includeObjectId = true,
            bool includeTenantId = true,
            Guid? objectId = null)
        {
            var claims = new List<Claim>();
            if (includeObjectId)
                claims.Add(new Claim("oid", (objectId ?? AccountObjectId).ToString("D")));
            if (includeTenantId)
                claims.Add(new Claim("tid", tenantId));
            if (scope is not null)
                claims.Add(new Claim("scp", scope));

            var credentials = new SigningCredentials(
                useInvalidSigningKey ? _invalidSigningKey : _signingKey,
                SecurityAlgorithms.HmacSha256);
            var token = new JwtSecurityToken(
                issuer: issuerOverride ?? issuer,
                audience: audience,
                claims: claims,
                notBefore: DateTime.UtcNow.AddMinutes(-10),
                expires: expires ?? DateTime.UtcNow.AddMinutes(10),
                signingCredentials: credentials);
            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureAppConfiguration((_, configuration) =>
            {
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["AzureAd:Instance"] = "https://login.microsoftonline.com/",
                    ["AzureAd:TenantId"] = "common",
                    ["AzureAd:ClientId"] = "api-test",
                    ["AzureAd:Audience"] = ApiAudience,
                    ["AzureAd:ServicePrincipalTenantId"] = OrganizationTenant,
                    ["AzureAd:CertificateRelativePath"] = Path.GetFileName(_certificatePath),
                    ["ChatAuthorization:RequiredScope"] = RequiredScope,
                    ["ChatAuthorization:AllowedTenantIds:0"] = OrganizationTenant,
                    ["ChatAuthorization:AllowedTenantIds:1"] = ConsumerTenant,
                    ["ChatAuthorization:AllowedIssuers:0"] = OrganizationIssuer,
                    ["ChatAuthorization:AllowedIssuers:1"] = ConsumerIssuer,
                    ["ChatAuthorization:AllowedPersonalAccountObjectIds:0"] =
                        AccountObjectId.ToString("D"),
                    ["MongoDbSettings:ConnectionString"] = "mongodb://localhost:27017",
                    ["MongoDbSettings:DatabaseName"] = "chat-auth-tests"
                });
            });
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IMediator>();
                services.AddSingleton<IMediator>(Mediator);
                services.PostConfigure<JwtBearerOptions>(
                    JwtBearerDefaults.AuthenticationScheme,
                    options =>
                    {
                        options.ConfigurationManager = null;
                        options.TokenValidationParameters = new TokenValidationParameters
                        {
                            ValidateIssuer = true,
                            IssuerValidator = (issuer, _, _) =>
                                new[] { OrganizationIssuer, ConsumerIssuer, DisallowedIssuer }
                                    .Contains(issuer, StringComparer.OrdinalIgnoreCase)
                                    ? issuer
                                    : throw new SecurityTokenInvalidIssuerException(),
                            ValidateAudience = true,
                            ValidAudience = ApiAudience,
                            ValidateLifetime = true,
                            ClockSkew = TimeSpan.Zero,
                            ValidateIssuerSigningKey = true,
                            IssuerSigningKey = _signingKey,
                            RequireSignedTokens = true
                        };
                    });
            });
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing && File.Exists(_certificatePath))
                File.Delete(_certificatePath);
        }
    }

    public sealed class FakeMediator : IMediator
    {
        private readonly Dictionary<string, Session> _sessions = new();
        public Guid LastCreatedOwner { get; private set; }

        public string AddSession(Guid owner)
        {
            var id = MongoDB.Bson.ObjectId.GenerateNewId().ToString();
            _sessions[id] = new Session
            {
                Id = MongoDB.Bson.ObjectId.Parse(id),
                UserId = owner
            };
            return id;
        }

        public Task<TResult> Send<TResult>(
            ICommand<TResult> command,
            CancellationToken cancellationToken = default)
        {
            if (command is BeginChat begin)
            {
                LastCreatedOwner = begin.UserId;
                var id = AddSession(begin.UserId);
                return Task.FromResult((TResult)(object)MongoDB.Bson.ObjectId.Parse(id));
            }

            if (command is ContinueChat continuation)
            {
                var id = continuation.Id.ToString();
                if (!_sessions.TryGetValue(id, out var session)
                    || session.UserId != continuation.UserId)
                {
                    throw new KeyNotFoundException("Chat session not found.");
                }

                return Task.FromResult((TResult)(object)session.Id);
            }

            throw new NotSupportedException(command.GetType().Name);
        }

        public Task<TResult> Send<TResult>(
            IQuery<TResult> query,
            CancellationToken cancellationToken = default)
        {
            if (query is ListChatSessions list)
            {
                var result = _sessions.Values
                    .Where(session => session.UserId == list.UserId)
                    .Select(session => new ListChatSessionResponse { Id = session.Id })
                    .ToList();
                return Task.FromResult((TResult)(object)result);
            }

            if (query is GetChatSession get)
            {
                var session = _sessions.Values.FirstOrDefault(
                    item => item.Id == get.Id && item.UserId == get.UserId);
                return Task.FromResult((TResult)(object?)session!);
            }

            throw new NotSupportedException(query.GetType().Name);
        }
    }
}
