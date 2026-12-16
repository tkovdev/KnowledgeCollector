namespace API.Configurations;

public sealed class EntraIdentitySettings
{
    public string Instance { get; set; } = "";
    public string TenantId { get; set; } = "";
    public string ClientId { get; set; } = "";
    public string Audience { get; set; } = "";
    public string ServicePrincipalTenantId { get; set; } = "";

    public bool IsValid() =>
        string.Equals(TenantId, "common", StringComparison.OrdinalIgnoreCase)
        && Uri.TryCreate(Instance, UriKind.Absolute, out var authority)
        && string.Equals(
            authority.ToString().TrimEnd('/'),
            "https://login.microsoftonline.com",
            StringComparison.OrdinalIgnoreCase)
        && !string.IsNullOrWhiteSpace(ClientId)
        && !string.IsNullOrWhiteSpace(Audience)
        && Guid.TryParse(ServicePrincipalTenantId, out _);
}
