ALTER TABLE `invoices` ADD `attempt_no` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
UPDATE `invoices` SET `attempt_no` = COALESCE((SELECT MAX(`percobaan_ke`) FROM `leave_checks` WHERE `leave_checks`.`request_id` = `invoices`.`request_id`), 1);--> statement-breakpoint
CREATE INDEX `invoices_request_attempt_idx` ON `invoices` (`request_id`,`attempt_no`);
