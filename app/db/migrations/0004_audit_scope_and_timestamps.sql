ALTER TABLE `users` ADD COLUMN `program_studi` text;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `fakultas` text;
--> statement-breakpoint
ALTER TABLE `students` ADD COLUMN `dosen_wali_id` text REFERENCES `users`(`id`);
--> statement-breakpoint
ALTER TABLE `leave_requests` ADD COLUMN `attempt` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE `leave_requests` ADD COLUMN `biodata_snapshot` text;
--> statement-breakpoint
ALTER TABLE `documents` ADD COLUMN `versi` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE INDEX `students_dosen_wali_idx` ON `students` (`dosen_wali_id`);
--> statement-breakpoint
CREATE INDEX `students_program_studi_idx` ON `students` (`program_studi`);
--> statement-breakpoint
CREATE INDEX `students_fakultas_idx` ON `students` (`fakultas`);
--> statement-breakpoint
CREATE INDEX `leave_requests_student_created_idx` ON `leave_requests` (`student_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `leave_requests_status_end_idx` ON `leave_requests` (`status`,`tanggal_akhir_cuti`);
--> statement-breakpoint
CREATE INDEX `leave_checks_request_idx` ON `leave_checks` (`request_id`);
--> statement-breakpoint
CREATE INDEX `approvals_request_attempt_idx` ON `approvals` (`request_id`,`attempt_no`);
--> statement-breakpoint
CREATE INDEX `documents_request_idx` ON `documents` (`request_id`);
--> statement-breakpoint
CREATE INDEX `documents_request_kind_idx` ON `documents` (`request_id`,`jenis`);
--> statement-breakpoint
UPDATE `approvals` SET `waktu` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `waktu` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `approvals` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `approvals` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `course_catalog` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `course_catalog` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `documents` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `documents` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `invoices` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `invoices` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `krs_selections` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `krs_selections` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `leave_checks` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `leave_checks` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `leave_requests` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `leave_requests` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `notifications` SET `waktu` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `waktu` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `notifications` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `notifications` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `process_events` SET `waktu` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `waktu` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `siakad_records` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `siakad_records` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `sks_requests` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `sks_requests` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `students` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `students` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `users` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `created_at` = '(datetime(''now''))';
--> statement-breakpoint
UPDATE `users` SET `updated_at` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `updated_at` = '(datetime(''now''))';
--> statement-breakpoint
CREATE TRIGGER `approvals_fix_timestamp` AFTER INSERT ON `approvals` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' OR NEW.`waktu` = '(datetime(''now''))' BEGIN UPDATE `approvals` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END, `waktu` = CASE WHEN NEW.`waktu` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`waktu` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `notifications_fix_timestamp` AFTER INSERT ON `notifications` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' OR NEW.`waktu` = '(datetime(''now''))' BEGIN UPDATE `notifications` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END, `waktu` = CASE WHEN NEW.`waktu` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`waktu` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `process_events_fix_timestamp` AFTER INSERT ON `process_events` WHEN NEW.`waktu` = '(datetime(''now''))' BEGIN UPDATE `process_events` SET `waktu` = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `users_fix_timestamp` AFTER INSERT ON `users` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `users` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `students_fix_timestamp` AFTER INSERT ON `students` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `students` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `leave_requests_fix_timestamp` AFTER INSERT ON `leave_requests` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `leave_requests` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `leave_checks_fix_timestamp` AFTER INSERT ON `leave_checks` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `leave_checks` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `documents_fix_timestamp` AFTER INSERT ON `documents` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `documents` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `invoices_fix_timestamp` AFTER INSERT ON `invoices` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `invoices` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `course_catalog_fix_timestamp` AFTER INSERT ON `course_catalog` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `course_catalog` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `krs_selections_fix_timestamp` AFTER INSERT ON `krs_selections` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `krs_selections` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `siakad_records_fix_timestamp` AFTER INSERT ON `siakad_records` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `siakad_records` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `sks_requests_fix_timestamp` AFTER INSERT ON `sks_requests` WHEN NEW.`created_at` = '(datetime(''now''))' OR NEW.`updated_at` = '(datetime(''now''))' BEGIN UPDATE `sks_requests` SET `created_at` = CASE WHEN NEW.`created_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`created_at` END, `updated_at` = CASE WHEN NEW.`updated_at` = '(datetime(''now''))' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NEW.`updated_at` END WHERE `id` = NEW.`id`; END;
