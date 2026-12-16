namespace API.Configurations;

public sealed class ChatAuthorizationSettings
{
    public string RequiredScope { get; set; } = "";
    public string[] AllowedTenantIds { get; set; } = [];
    public string[] AllowedIssuers { get; set; } = [];
    public string[] AllowedPersonalAccountObjectIds { get; set; } = [];

    public bool IsValid() =>
        !string.IsNullOrWhiteSpace(RequiredScope)
        && AllowedTenantIds.Length > 0
        && AllowedIssuers.Length > 0
        && AllowedTenantIds.All(id => Guid.TryParse(id, out _))
        && AllowedPersonalAccountObjectIds.All(id => Guid.TryParse(id, out _))
        && (!AllowedTenantIds.Contains(
                "9188040d-6c0c-4c5b-8a3c-3f91d4d8c6f7",
                StringComparer.OrdinalIgnoreCase)
            || AllowedPersonalAccountObjectIds.Length > 0)
        && AllowedIssuers.All(IsApprovedIssuer);

    private bool IsApprovedIssuer(string issuer)
    {
        if (!Uri.TryCreate(issuer, UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps
            || !string.IsNullOrEmpty(uri.UserInfo)
            || !string.IsNullOrEmpty(uri.Query)
            || !string.IsNullOrEmpty(uri.Fragment)
            || !uri.IsDefaultPort)
        {
            return false;
        }

        var segments = uri.AbsolutePath.Trim('/').Split('/');
        if (uri.Host.Equals("login.microsoftonline.com", StringComparison.OrdinalIgnoreCase)
            && segments.Length == 2
            && segments[1].Equals("v2.0", StringComparison.OrdinalIgnoreCase))
        {
            return AllowedTenantIds.Contains(segments[0], StringComparer.OrdinalIgnoreCase);
        }

        return uri.Host.Equals("sts.windows.net", StringComparison.OrdinalIgnoreCase)
            && segments.Length == 1
            && AllowedTenantIds.Contains(segments[0], StringComparer.OrdinalIgnoreCase);
    }
}
