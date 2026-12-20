import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  CERTIFICATE_DOCUMENT_TYPES,
  FORMER_STUDENT_STATUSES,
  STUDENT_LIFECYCLE_STATUSES,
} from '../server/routes/alumni.ts';
import { ROLE_PERMISSIONS } from '../server/security.ts';

describe('Alumni & Academic Records Domain Constants & RBAC', () => {
  it('defines all required student lifecycle statuses without dropping Active', () => {
    const required = [
      'Active',
      'Graduated',
      'Passed Out',
      'Transferred',
      'Dropped Out',
      'Discontinued',
      'Completed Academic Level',
      'Archived',
    ];
    assert.deepEqual([...STUDENT_LIFECYCLE_STATUSES], required);
    assert.ok(!FORMER_STUDENT_STATUSES.includes('Active' as never));
    assert.equal(FORMER_STUDENT_STATUSES.length, STUDENT_LIFECYCLE_STATUSES.length - 1);
  });

  it('defines all 6 official academic certificate & transcript document types', () => {
    assert.deepEqual([...CERTIFICATE_DOCUMENT_TYPES], [
      'AcademicTranscript',
      'ClassMarksheet',
      'CharacterCertificate',
      'TransferCertificate',
      'ProvisionalCertificate',
      'GraduationCertificate',
    ]);
  });

  it('grants alumni.manage and certificates.issue exclusively to School Admin', () => {
    assert.ok(ROLE_PERMISSIONS.admin.includes('alumni.manage'));
    assert.ok(ROLE_PERMISSIONS.admin.includes('certificates.issue'));

    for (const role of Object.keys(ROLE_PERMISSIONS) as Array<keyof typeof ROLE_PERMISSIONS>) {
      if (role === 'admin') continue;
      assert.ok(
        !ROLE_PERMISSIONS[role].includes('alumni.manage'),
        `${role} must not have alumni.manage`,
      );
      assert.ok(
        !ROLE_PERMISSIONS[role].includes('certificates.issue'),
        `${role} must not have certificates.issue`,
      );
    }
  });
});

describe('Alumni Router Security & Non-Destructive Guarantees (Static Audit)', () => {
  const alumniSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/routes/alumni.ts'), 'utf8');
  const studentsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'server/routes/studentsParents.ts'),
    'utf8',
  );

  it('enforces requireAuth globally and restricts all mutation/alumni routes strictly', () => {
    assert.ok(alumniSrc.includes('alumniRouter.use(requireAuth);'));

    const routeMatches = [
      ...alumniSrc.matchAll(
        /alumniRouter\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]\s*,\s*requireRoles\(([^)]+)\)/g,
      ),
    ];
    assert.equal(routeMatches.length, 20, `Expected 20 role-guarded alumni routes, found ${routeMatches.length}`);

    for (const match of routeMatches) {
      const [, method, routePath, rolesExpr] = match;
      const roles = rolesExpr
        .split(',')
        .map((r) => r.trim().replace(/['"`]/g, ''))
        .filter(Boolean);
      assert.ok(!roles.includes('student'), `${method} ${routePath} must block student role`);
      assert.ok(!roles.includes('parent'), `${method} ${routePath} must block parent role`);
      if (routePath === '/academic-history' && method === 'get') {
        assert.deepEqual(roles, ['admin', 'teacher']);
      } else {
        assert.deepEqual(roles, ['admin'], `${method} ${routePath} should be admin-only`);
      }
    }
  });

  it('enforces transaction safety, portal deactivation, verified exam guards, and no DELETE handler', () => {
    assert.ok(!/alumniRouter\.delete\(/.test(alumniSrc), 'Alumni records must never expose DELETE endpoint');
    assert.ok(alumniSrc.includes('NO_VERIFIED_RESULTS'), 'Must guard against issuing fake/empty transcripts');
    assert.ok(alumniSrc.includes('DUPLICATE_CERTIFICATE_NO'), 'Must prevent duplicate certificate numbers');
    assert.ok(alumniSrc.includes('revokeAllUserRefreshTokens'), 'Must revoke refresh tokens on deactivation');
    assert.ok(alumniSrc.includes('invalidateUserAuthCache'), 'Must invalidate auth cache on deactivation');
    assert.ok(alumniSrc.includes('withTransaction'), 'Must wrap lifecycle/promotion/cert reissue in transactions');
    assert.ok(alumniSrc.includes('writeAuditLog'), 'Must write audit logs for sensitive alumni actions');
  });

  it('protects historical/non-Active student records from deletion in studentsParents.ts', () => {
    assert.ok(studentsSrc.includes('HISTORICAL_RECORD_PROTECTED'));
    assert.ok(studentsSrc.includes('STUDENT_LIFECYCLE_STATUSES'));
  });
});
