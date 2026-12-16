using Microsoft.AspNetCore.Authorization;

namespace API.Authorization;

public sealed class ChatAccessRequirement : IAuthorizationRequirement
{
    public const string PolicyName = "ChatAccess";
}

public sealed class ChatAccessHandler : AuthorizationHandler<ChatAccessRequirement>
{
    private readonly ChatIdentityService _identity;

    public ChatAccessHandler(ChatIdentityService identity)
    {
        _identity = identity;
    }

    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        ChatAccessRequirement requirement)
    {
        if (_identity.HasRequiredScope(context.User)
            && _identity.TryGetOwnerId(context.User, out _))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}
