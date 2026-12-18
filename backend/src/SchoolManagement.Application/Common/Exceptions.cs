namespace SchoolManagement.Application.Common;

public record PaginatedResponse<T>(
    IReadOnlyList<T> Items,
    int TotalCount,
    int Page,
    int PageSize,
    int TotalPages);

public class AppException : Exception
{
    public int StatusCode { get; }
    public string Code { get; }
    public IDictionary<string, string[]>? Details { get; }

    public AppException(
        string message,
        int statusCode = 400,
        string code = "BAD_REQUEST",
        IDictionary<string, string[]>? details = null)
        : base(message)
    {
        StatusCode = statusCode;
        Code = code;
        Details = details;
    }
}

public class NotFoundException(string message, string code = "NOT_FOUND")
    : AppException(message, 404, code);

public class UnauthorizedException(string message, string code = "UNAUTHORIZED")
    : AppException(message, 401, code);

public class ForbiddenException(string message, string code = "FORBIDDEN")
    : AppException(message, 403, code);

public class ConflictException(string message, string code = "CONFLICT")
    : AppException(message, 409, code);
