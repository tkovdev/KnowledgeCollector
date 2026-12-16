using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using API.Configurations;

namespace API.Authorization;

public sealed class ChatIdentityService
{
    private const string ConsumerTenantId = "9188040d-6c0c-4c5b-8a3c-3f91d4d8c6f7";
    private const string ObjectIdClaim = "http://schemas.microsoft.com/identity/claims/objectidentifier";
    private const string TenantIdClaim = "http://schemas.microsoft.com/identity/claims/tenantid";
    private const string ScopeClaim = "http://schemas.microsoft.com/identity/claims/scope";
    private readonly ChatAuthorizationSettings _settings;

    public ChatIdentityService(ChatAuthorizationSettings settings)
    {
        _settings = settings;
    }

    public bool HasRequiredScope(ClaimsPrincipal principal)
    {
        var scopes = FindClaim(principal, "scp", ScopeClaim)?.Value;
        return scopes?.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Contains(_settings.RequiredScope, StringComparer.Ordinal) == true;
    }

    public bool TryGetOwnerId(ClaimsPrincipal principal, out Guid ownerId)
    {
        ownerId = Guid.Empty;

        var objectIdClaim = FindClaim(principal, "oid", ObjectIdClaim);
        var tenantId = FindClaim(principal, "tid", TenantIdClaim)?.Value;
        var issuer = principal.FindFirst("iss")?.Value ?? objectIdClaim?.Issuer;

        if (objectIdClaim is null
            || !Guid.TryParse(objectIdClaim.Value, out var objectId)
            || !Guid.TryParse(tenantId, out var tenantGuid)
            || string.IsNullOrWhiteSpace(issuer))
        {
            return false;
        }

        tenantId = tenantGuid.ToString("D");
        if (!_settings.AllowedTenantIds.Contains(tenantId, StringComparer.OrdinalIgnoreCase)
            || !_settings.AllowedIssuers.Contains(issuer, StringComparer.OrdinalIgnoreCase)
            || !IssuerMatchesTenant(issuer, tenantId))
        {
            return false;
        }

        if (tenantId.Equals(ConsumerTenantId, StringComparison.OrdinalIgnoreCase)
            && !_settings.AllowedPersonalAccountObjectIds.Contains(
                objectId.ToString("D"), StringComparer.OrdinalIgnoreCase))
        {
            return false;
        }

        var identity = Encoding.UTF8.GetBytes(
            $"{issuer}\n{tenantId}\n{objectId:D}");
        var hash = SHA256.HashData(identity);
        ownerId = new Guid(hash.AsSpan(0, 16), bigEndian: true);
        if (ownerId == Guid.Empty)
        {
            ownerId = new Guid(hash.AsSpan(16, 16), bigEndian: true);
        }

        return ownerId != Guid.Empty;
    }

    private static Claim? FindClaim(
        ClaimsPrincipal principal,
        string claimType,
        string mappedClaimType) =>
        principal.FindFirst(claimType) ?? principal.FindFirst(mappedClaimType);

    private static bool IssuerMatchesTenant(string issuer, string tenantId)
    {
        if (!Uri.TryCreate(issuer, UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps)
        {
            return false;
        }

        var segments = uri.AbsolutePath.Trim('/').Split('/');
        return uri.Host.Equals("login.microsoftonline.com", StringComparison.OrdinalIgnoreCase)
            && segments.Length == 2
            && segments[0].Equals(tenantId, StringComparison.OrdinalIgnoreCase)
            && segments[1].Equals("v2.0", StringComparison.OrdinalIgnoreCase)
            || uri.Host.Equals("sts.windows.net", StringComparison.OrdinalIgnoreCase)
            && segments.Length == 1
            && segments[0].Equals(tenantId, StringComparison.OrdinalIgnoreCase);
    }
}
