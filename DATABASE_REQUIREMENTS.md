# DATABASE REQUIREMENTS & PROPOSED SCHEMA

**Verification Status:** **Unverified** against the reference backend (the live site's database schema is internal PHP/server-side and not publicly observable).  
**Target Engine Note:** The prompt specifies PostgreSQL (`DECIMAL` precision for money, relational foreign keys, transactions, indexes, soft deletes, audit logs). In this AI Studio environment, Cloud SQL for PostgreSQL + Drizzle ORM is available once Stage B approval is given.

---

## 1. Core Architectural Rules
1. **Zero Fabricated Demo Data:** Initial migration creates only system schema, role definitions, default grading/school settings shell, and the initial authorized Admin bootstrap configuration (no fake students, parents, teachers, or financial transactions).
2. **Normalized Identity:** A single `users` table handles authentication (`id`, `username`, `email`, `password_hash`, `role_id`, `is_active`, `last_login_at`). Profile tables (`students`, `employees`, `parents`) reference `users.id` (nullable if a student/parent portal login is not yet provisioned).
3. **Financial Precision:** All monetary columns use `NUMERIC(12, 2)` (never floating point).
4. **Auditability & Soft Delete:** Core entity tables include `created_at`, `updated_at`, and `deleted_at` (where soft-delete applies); sensitive mutations (marks changes, fee payments/voids, role changes, transfers) write to `audit_logs`.

---

## 2. Proposed Entity-Relationship Overview

### A. Identity, Auth & RBAC
- `roles` (`id`, `code` [`admin`, `teacher`, `hr`, `student`, `parent`, `accountant`], `name`, `description`)
- `permissions` (`id`, `code`, `module`, `action`)
- `role_permissions` (`role_id`, `permission_id`)
- `users` (`id`, `username` UNIQUE, `email` UNIQUE, `password_hash`, `role_id` FK, `full_name`, `phone`, `avatar_url`, `is_active`, `created_at`, `updated_at`, `deleted_at`)
- `refresh_tokens` (`id`, `user_id` FK, `token_hash` UNIQUE, `expires_at`, `revoked_at`, `replaced_by_token_id`, `created_at`)

### B. School & Academic Structure
- `school_settings` (`id`, `school_name`, `portal_title`, `address`, `phone`, `email`, `logo_url`, `currency_code`, `updated_at`)
- `academic_years` (`id`, `name` UNIQUE, `start_date`, `end_date`, `is_current`, `created_at`, `updated_at`)
- `terms` (`id`, `academic_year_id` FK, `name`, `start_date`, `end_date`)
- `classes` (`id`, `name` UNIQUE, `numeric_level`, `sort_order`, `created_at`, `updated_at`)
- `sections` (`id`, `class_id` FK, `name`, UNIQUE `(class_id, name)`)
- `subjects` (`id`, `code` UNIQUE, `name`, `subject_type` [`core`, `elective`, `practical`])
- `class_subjects` (`id`, `academic_year_id` FK, `class_id` FK, `subject_id` FK, UNIQUE `(academic_year_id, class_id, subject_id)`)

### C. HR, Employees & Teachers
- `departments` (`id`, `name` UNIQUE, `description`)
- `designations` (`id`, `title` UNIQUE, `department_id` FK)
- `employees` (`id`, `user_id` FK UNIQUE, `employee_code` UNIQUE, `first_name`, `last_name`, `gender`, `dob`, `phone`, `email`, `address`, `department_id` FK, `designation_id` FK, `joining_date`, `employment_type`, `status` [`active`, `on_leave`, `resigned`, `terminated`], `salary_base` NUMERIC(12,2), `created_at`, `updated_at`, `deleted_at`)
- `teacher_assignments` (`id`, `academic_year_id` FK, `employee_id` FK, `class_id` FK, `section_id` FK, `subject_id` FK nullable, `is_class_teacher` BOOLEAN, UNIQUE `(academic_year_id, class_id, section_id, subject_id, employee_id)`)
- `staff_attendance` (`id`, `employee_id` FK, `attendance_date`, `status` [`present`, `absent`, `late`, `half_day`, `on_leave`], `check_in`, `check_out`, `remarks`, `recorded_by` FK, UNIQUE `(employee_id, attendance_date)`)

### D. Students & Parents
- `parents` (`id`, `user_id` FK UNIQUE nullable, `full_name`, `phone`, `email`, `occupation`, `address`, `created_at`, `updated_at`, `deleted_at`)
- `students` (`id`, `user_id` FK UNIQUE nullable, `admission_no` UNIQUE, `first_name`, `last_name`, `gender`, `dob`, `blood_group`, `phone`, `email`, `address`, `admission_date`, `status` [`active`, `transferred`, `graduated`, `archived`], `created_at`, `updated_at`, `deleted_at`)
- `student_enrollments` (`id`, `student_id` FK, `academic_year_id` FK, `class_id` FK, `section_id` FK, `roll_no`, `is_active`, UNIQUE `(student_id, academic_year_id)`)
- `student_parents` (`id`, `student_id` FK, `parent_id` FK, `relationship` [`father`, `mother`, `guardian`], `is_primary_contact`, UNIQUE `(student_id, parent_id)`)

### E. Attendance, Timetables & Leave
- `timetables` (`id`, `academic_year_id` FK, `class_id` FK, `section_id` FK, `subject_id` FK, `employee_id` FK, `day_of_week`, `start_time`, `end_time`, `room`)
- `attendance_records` (`id`, `student_id` FK, `academic_year_id` FK, `class_id` FK, `section_id` FK, `attendance_date`, `session_type` [`daily`, `subject`], `subject_id` FK nullable, `status` [`present`, `absent`, `late`, `excused`], `remarks`, `marked_by` FK, `created_at`, `updated_at`, UNIQUE index on `(student_id, attendance_date, session_type, COALESCE(subject_id, 0))`)
- `leave_requests` (`id`, `requester_user_id` FK, `leave_scope` [`staff`, `student`], `employee_id` FK nullable, `student_id` FK nullable, `from_date`, `to_date`, `reason`, `status` [`pending`, `approved`, `rejected`, `cancelled`], `reviewed_by` FK nullable, `review_note`, `reviewed_at`, `created_at`, `updated_at`)

### F. Examinations, Grading & Academics
- `grading_scales` (`id`, `name`, `min_percentage` NUMERIC(5,2), `max_percentage` NUMERIC(5,2), `grade_letter`, `grade_point` NUMERIC(4,2), `remarks`)
- `exams` (`id`, `academic_year_id` FK, `term_id` FK nullable, `name`, `start_date`, `end_date`, `status` [`draft`, `scheduled`, `marks_entry`, `published`], `published_at`, `created_at`, `updated_at`)
- `exam_subjects` (`id`, `exam_id` FK, `class_id` FK, `subject_id` FK, `exam_date`, `start_time`, `end_time`, `max_marks` NUMERIC(6,2), `pass_marks` NUMERIC(6,2), UNIQUE `(exam_id, class_id, subject_id)`)
- `marks` (`id`, `exam_subject_id` FK, `student_id` FK, `marks_obtained` NUMERIC(6,2), `is_absent` BOOLEAN, `remarks`, `entered_by` FK, `updated_at`, UNIQUE `(exam_subject_id, student_id)`)
- `assignments` (`id`, `academic_year_id` FK, `class_id` FK, `section_id` FK, `subject_id` FK, `teacher_employee_id` FK, `title`, `description`, `due_date`, `attachment_url`, `created_at`)
- `assignment_submissions` (`id`, `assignment_id` FK, `student_id` FK, `submission_text`, `attachment_url`, `submitted_at`, `score` NUMERIC(6,2), `feedback`, UNIQUE `(assignment_id, student_id)`)
- `study_materials` (`id`, `academic_year_id` FK, `class_id` FK, `subject_id` FK, `uploaded_by` FK, `title`, `description`, `file_url`, `created_at`)

### G. Fees, Payments & Financial Ledger
- `fee_categories` (`id`, `name` UNIQUE, `description`, `is_active`)
- `fee_structures` (`id`, `academic_year_id` FK, `class_id` FK, `fee_category_id` FK, `amount` NUMERIC(12,2), `frequency` [`one_time`, `monthly`, `quarterly`, `annual`], UNIQUE `(academic_year_id, class_id, fee_category_id)`)
- `discounts` (`id`, `name` UNIQUE, `discount_type` [`percentage`, `fixed`], `value` NUMERIC(12,2), `description`)
- `student_invoices` (`id`, `invoice_no` UNIQUE, `student_id` FK, `academic_year_id` FK, `title`, `issue_date`, `due_date`, `subtotal` NUMERIC(12,2), `discount_amount` NUMERIC(12,2), `total_amount` NUMERIC(12,2), `paid_amount` NUMERIC(12,2), `status` [`unpaid`, `partial`, `paid`, `void`], `created_by` FK, `created_at`, `updated_at`)
- `invoice_items` (`id`, `invoice_id` FK, `fee_category_id` FK, `description`, `amount` NUMERIC(12,2))
- `payments` (`id`, `receipt_no` UNIQUE, `invoice_id` FK, `student_id` FK, `amount` NUMERIC(12,2), `payment_method` [`cash`, `bank_transfer`, `cheque`, `online`], `reference_no`, `paid_at`, `collected_by` FK, `is_reversed` BOOLEAN, `reversal_reason`, `created_at`)
- `financial_transactions` (`id`, `tx_type` [`income`, `expense`], `category`, `title`, `amount` NUMERIC(12,2), `tx_date`, `reference_no`, `notes`, `recorded_by` FK, `created_at`, `updated_at`)

### H. Notices, Documents & Audit Logs
- `notices` (`id`, `title`, `body`, `target_role` nullable [`all`, `admin`, `teacher`, `hr`, `student`, `parent`, `accountant`], `target_class_id` FK nullable, `published_by` FK, `published_at`, `is_active`)
- `documents` (`id`, `owner_type` [`student`, `employee`], `owner_id`, `doc_type`, `file_name`, `file_url`, `mime_type`, `file_size`, `uploaded_by` FK, `created_at`)
- `audit_logs` (`id`, `actor_user_id` FK, `action`, `entity_type`, `entity_id`, `old_values` JSONB, `new_values` JSONB, `ip_address`, `created_at`)
