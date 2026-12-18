using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Application.Common;

public static class RolePermissionCatalog
{
    public static string ToRoleKey(this RoleCode role) => role switch
    {
        RoleCode.SuperAdmin => "superadmin",
        RoleCode.Admin => "admin",
        RoleCode.Teacher => "teacher",
        RoleCode.Student => "student",
        RoleCode.Parent => "parent",
        RoleCode.Hr => "hr",
        RoleCode.Accountant => "accountant",
        _ => throw new ArgumentOutOfRangeException(nameof(role), role, null)
    };

    public static RoleCode ParseRoleKey(string roleKey) => roleKey.Trim().ToLowerInvariant() switch
    {
        "superadmin" => RoleCode.SuperAdmin,
        "admin" => RoleCode.Admin,
        "teacher" => RoleCode.Teacher,
        "student" => RoleCode.Student,
        "parent" => RoleCode.Parent,
        "hr" => RoleCode.Hr,
        "accountant" => RoleCode.Accountant,
        _ => throw new AppException($"Unsupported role '{roleKey}'.", 400, "INVALID_ROLE")
    };

    public static IReadOnlyList<string> GetPermissions(RoleCode role) => role switch
    {
        RoleCode.SuperAdmin =>
        [
            "platform.schools.manage", "platform.admins.manage", "platform.plans.manage",
            "platform.notices.manage", "platform.audit.read", "platform.settings.manage",
            "users.manage", "roles.manage", "audit.read", "reports.view"
        ],
        RoleCode.Admin =>
        [
            "users.manage", "roles.manage", "settings.manage", "audit.read",
            "sessions.manage", "classes.manage", "subjects.manage", "timetable.manage",
            "student.read", "student.create", "student.update", "student.delete",
            "parent.manage", "attendance.read", "attendance.create", "attendance.update",
            "exam.manage", "marks.enter", "results.publish", "results.read",
            "homework.manage", "fees.structure.manage", "fees.read", "fees.collect",
            "fees.refund", "expenses.manage", "hr.manage", "employee.attendance",
            "leave.request", "leave.approve", "payroll.manage", "notices.manage",
            "events.manage", "reports.view"
        ],
        RoleCode.Teacher =>
        [
            "classes.manage", "subjects.manage", "timetable.manage", "student.read",
            "attendance.read", "attendance.create", "attendance.update", "marks.enter",
            "results.read", "homework.manage", "leave.request", "leave.approve",
            "notices.manage", "reports.view"
        ],
        RoleCode.Student =>
        [
            "student.read", "attendance.read", "results.read", "assignment.submit",
            "fees.read", "leave.request", "reports.view"
        ],
        RoleCode.Parent =>
        [
            "student.read", "parent.manage", "attendance.read", "results.read",
            "fees.read", "leave.request", "reports.view"
        ],
        RoleCode.Hr =>
        [
            "hr.manage", "employee.attendance", "leave.request", "leave.approve",
            "payroll.manage", "notices.manage", "reports.view"
        ],
        RoleCode.Accountant =>
        [
            "audit.read", "student.read", "fees.structure.manage", "fees.read",
            "fees.collect", "fees.refund", "expenses.manage", "payroll.manage",
            "leave.request", "reports.view"
        ],
        _ => []
    };
}
