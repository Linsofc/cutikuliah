CREATE TABLE `course_catalog` (
	`id` text PRIMARY KEY NOT NULL,
	`kode` text NOT NULL,
	`nama` text NOT NULL,
	`sks` integer NOT NULL,
	`program_studi` text NOT NULL,
	`semester` integer NOT NULL,
	`aktif` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_catalog_kode_unique` ON `course_catalog` (`kode`);--> statement-breakpoint
CREATE TABLE `krs_selections` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`course_id` text NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`course_id`) REFERENCES `course_catalog`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `approvals` ADD `attempt_no` integer DEFAULT 1 NOT NULL;