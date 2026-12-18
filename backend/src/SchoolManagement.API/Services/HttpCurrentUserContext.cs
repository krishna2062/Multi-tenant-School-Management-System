using System.Security.Claims;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.Interfaces;

namespace SchoolManagement.API.Services;

public class HttpCurrentUserContext(IHttpContextAccessor accessor) : ICurrentUserContext
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public Guid UserId
    {
        get
        {
            var raw = Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
            return Guid.TryParse(raw, out var id)
                ? id
                : throw new UnauthorizedException("Authenticated user ID is missing.");
        }
    }

    public Guid? SchoolId
    {
        get
        {
            var raw = Principal?.FindFirstValue("schoolId");
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public string Username => Principal?.FindFirstValue(ClaimTypes.Name) ?? "anonymous";

    public string Role => Principal?.FindFirstValue(ClaimTypes.Role) ?? string.Empty;

    public string? IpAddress => accessor.HttpContext?.Connection.RemoteIpAddress?.ToString();
}
