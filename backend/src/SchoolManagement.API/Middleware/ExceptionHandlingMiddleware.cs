using System.Text.Json;
using SchoolManagement.Application.Common;

namespace SchoolManagement.API.Middleware;

public class ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (AppException ex)
        {
            context.Response.StatusCode = ex.StatusCode;
            context.Response.ContentType = "application/json";
            await context.Response.WriteAsync(JsonSerializer.Serialize(new
            {
                code = ex.Code,
                message = ex.Message,
                errors = ex.Details
            }));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Unhandled server error on {Path}", context.Request.Path);
            context.Response.StatusCode = 500;
            context.Response.ContentType = "application/json";
            await context.Response.WriteAsync(JsonSerializer.Serialize(new
            {
                code = "INTERNAL_SERVER_ERROR",
                message = "An unexpected server error occurred."
            }));
        }
    }
}
