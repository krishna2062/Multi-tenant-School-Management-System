using SchoolManagement.Application.Interfaces;

namespace SchoolManagement.Infrastructure.Security;

public class PasswordHasherService : IPasswordHasherService
{
    public string HashPassword(string plainPassword)
        => BCrypt.Net.BCrypt.HashPassword(plainPassword, workFactor: 11);

    public bool VerifyPassword(string plainPassword, string passwordHash)
        => !string.IsNullOrWhiteSpace(passwordHash)
           && BCrypt.Net.BCrypt.Verify(plainPassword, passwordHash);
}
