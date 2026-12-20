import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  ENROLLMENT_STATUSES,
  evaluatePromotionRule,
  PROMOTION_OUTCOMES,
  PROMOTION_STATUS_VALUES,
} from '../server/routes/enrollments.ts';

const BASE_RULE_INPUT = {
  studentId: '11111111-1111-4111-8111-111111111111',
  studentName: 'Aarav Sharma',
  currentEnrollmentStatus: 'Active',
  currentPromotionStatus: 'Enrolled',
  isLocked: false,
  currentGrade: 6,
  targetGrade: 7,
  finalGrade: 10,
  outcome: 'Promoted' as const,
  hasTargetEnrollment: false,
  latestExamStatus: 'Pass' as const,
  overrideFailedGuard: false,
  targetRollNo: '12',
  duplicateRollInBatch: false,
  duplicateRollInTarget: false,
  remarks: null,
};

describe('Yearly Student Promotion Business Rules', () => {
  it('exposes complete enrollment and promotion lifecycle constants', () => {
    assert.deepEqual([...ENROLLMENT_STATUSES], [
      'Active',
      'Completed',
      'Retained',
      'Transferred',
      'Discontinued',
      'Graduated',
    ]);
    assert.deepEqual([...PROMOTION_OUTCOMES], [
      'Promoted',
      'Retained',
      'Transferred',
      'Discontinued',
      'Graduated',
    ]);
    assert.ok(PROMOTION_STATUS_VALUES.includes('Enrolled'));
    assert.ok(PROMOTION_STATUS_VALUES.includes('Promoted'));
    assert.ok(PROMOTION_STATUS_VALUES.includes('Graduated'));
  });

  it('promotes Class 6 to Class 7 validly while creating a new academic enrollment', () => {
    const res = evaluatePromotionRule(BASE_RULE_INPUT);
    assert.equal(res.valid, true);
    assert.equal(res.createsNewEnrollment, true);
    assert.equal(res.nextStudentStatus, 'Active');
    assert.equal(res.errors.length, 0);
  });

  it('blocks promoting backwards or staying in same grade when outcome is Promoted', () => {
    const sameGrade = evaluatePromotionRule({ ...BASE_RULE_INPUT, targetGrade: 6 });
    assert.equal(sameGrade.valid, false);
    assert.ok(sameGrade.errors.some((e) => e.includes('higher grade')));

    const backward = evaluatePromotionRule({ ...BASE_RULE_INPUT, targetGrade: 5 });
    assert.equal(backward.valid, false);
  });

  it('warns on double promotion (e.g. Class 6 to Class 8)', () => {
    const res = evaluatePromotionRule({ ...BASE_RULE_INPUT, targetGrade: 8 });
    assert.equal(res.valid, true);
    assert.ok(res.warnings.some((w) => w.includes('Double promotion')));
  });

  it('keeps retained student in the same grade and blocks changing grade', () => {
    const ok = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      outcome: 'Retained',
      currentGrade: 6,
      targetGrade: 6,
      latestExamStatus: 'Fail',
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.createsNewEnrollment, true);
    assert.equal(ok.nextStudentStatus, 'Active');

    const bad = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      outcome: 'Retained',
      currentGrade: 6,
      targetGrade: 7,
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.some((e) => e.includes('same grade')));
  });

  it('prevents auto-promoting a student with failing exam unless explicitly overridden', () => {
    const blocked = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      latestExamStatus: 'Fail',
      overrideFailedGuard: false,
    });
    assert.equal(blocked.valid, false);
    assert.ok(blocked.errors.some((e) => e.includes('failing')));

    const overridden = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      latestExamStatus: 'Fail',
      overrideFailedGuard: true,
    });
    assert.equal(overridden.valid, true);
    assert.ok(overridden.warnings.some((w) => w.includes('manual override')));
  });

  it('supports both Grade 10 and Grade 12 final-grade graduation rules', () => {
    // Grade 10 school: cannot promote past 10, must graduate
    const grade10Promo = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      currentGrade: 10,
      targetGrade: 11,
      finalGrade: 10,
      outcome: 'Promoted',
    });
    assert.equal(grade10Promo.valid, false);
    assert.ok(grade10Promo.errors.some((e) => e.includes('final grade')));

    const grade10Grad = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      currentGrade: 10,
      targetGrade: null,
      finalGrade: 10,
      outcome: 'Graduated',
    });
    assert.equal(grade10Grad.valid, true);
    assert.equal(grade10Grad.createsNewEnrollment, false);
    assert.equal(grade10Grad.nextStudentStatus, 'Graduated');

    // Grade 12 school: Grade 10 -> 11 is allowed, Grade 12 graduates
    const grade12Mid = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      currentGrade: 10,
      targetGrade: 11,
      finalGrade: 12,
      outcome: 'Promoted',
    });
    assert.equal(grade12Mid.valid, true);

    const grade12Grad = evaluatePromotionRule({
      ...BASE_RULE_INPUT,
      currentGrade: 12,
      targetGrade: null,
      finalGrade: 12,
      outcome: 'Graduated',
    });
    assert.equal(grade12Grad.valid, true);
    assert.equal(grade12Grad.createsNewEnrollment, false);
  });

  it('does NOT create new enrollment for Transferred or Discontinued students', () => {
    for (const outcome of ['Transferred', 'Discontinued'] as const) {
      const res = evaluatePromotionRule({
        ...BASE_RULE_INPUT,
        outcome,
        targetGrade: null,
      });
      assert.equal(res.valid, true);
      assert.equal(res.createsNewEnrollment, false);
      assert.equal(res.nextStudentStatus, outcome);
      assert.ok(res.warnings.some((w) => w.includes('will not receive a new academic year enrollment')));
    }
  });

  it('blocks duplicate target enrollments, locked records, and duplicate roll numbers', () => {
    const dupEnr = evaluatePromotionRule({ ...BASE_RULE_INPUT, hasTargetEnrollment: true });
    assert.equal(dupEnr.valid, false);
    assert.ok(dupEnr.errors.some((e) => e.includes('duplicate enrollment')));

    const locked = evaluatePromotionRule({ ...BASE_RULE_INPUT, isLocked: true });
    assert.equal(locked.valid, false);
    assert.ok(locked.errors.some((e) => e.includes('already finalized')));

    const dupBatchRoll = evaluatePromotionRule({ ...BASE_RULE_INPUT, duplicateRollInBatch: true });
    assert.equal(dupBatchRoll.valid, false);

    const dupTargetRoll = evaluatePromotionRule({ ...BASE_RULE_INPUT, duplicateRollInTarget: true });
    assert.equal(dupTargetRoll.valid, false);
  });
});

describe('Enrollments Router Security & Non-Destructive Static Guarantees', () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'server/routes/enrollments.ts'), 'utf8');
  const dbSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/db.ts'), 'utf8');
  const studentsSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/routes/studentsParents.ts'), 'utf8');

  it('enforces requireAuth globally, role guards on all 11 routes, and exposes NO DELETE route', () => {
    assert.ok(src.includes('enrollmentsRouter.use(requireAuth);'));
    assert.ok(!/enrollmentsRouter\.delete\(/.test(src), 'Enrollment & promotion history must never expose DELETE');

    const guarded = [
      ...src.matchAll(
        /enrollmentsRouter\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]\s*,\s*requireRoles\(([^)]+)\)/g,
      ),
    ];
    assert.equal(guarded.length, 11, `Expected 11 role-guarded enrollment routes, found ${guarded.length}`);

    for (const [, method, routePath, rolesExpr] of guarded) {
      const roles = rolesExpr
        .split(',')
        .map((r) => r.trim().replace(/['"`]/g, ''))
        .filter(Boolean);
      assert.ok(!roles.includes('student'), `${method} ${routePath} must block student`);
      assert.ok(!roles.includes('parent'), `${method} ${routePath} must block parent`);
      if (method === 'post' || method === 'put' || method === 'patch') {
        assert.deepEqual(roles, ['admin'], `${method} ${routePath} must be admin-only`);
      }
    }
  });

  it('enforces unique constraint, transactions, idempotency, token revocation, and audit logging', () => {
    assert.ok(
      dbSrc.includes('UNIQUE("SchoolId", "StudentId", "AcademicSessionId")'),
      'Missing unique constraint preventing duplicate enrollment per student per academic year',
    );
    assert.ok(dbSrc.includes('UX_student_enrollments_SchoolId_IdempotencyKey'));
    assert.ok(dbSrc.includes('CREATE TABLE IF NOT EXISTS promotion_operations'));
    assert.ok(src.includes('withTransaction'));
    assert.ok(src.includes('DUPLICATE_PROMOTION_OPERATION'));
    assert.ok(src.includes('revokeAllUserRefreshTokens'));
    assert.ok(src.includes('invalidateUserAuthCache'));
    assert.ok(src.includes('writeAuditLog'));
    assert.ok(studentsSrc.includes('INSERT INTO student_enrollments'));
  });
});
