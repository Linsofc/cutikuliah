CREATE TABLE `approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`tahap` text NOT NULL,
	`keputusan` text NOT NULL,
	`oleh_user_id` text NOT NULL,
	`catatan` text,
	`waktu` text DEFAULT '(datetime(''now''))' NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`oleh_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`jenis` text NOT NULL,
	`nama_file` text NOT NULL,
	`path` text NOT NULL,
	`mime` text NOT NULL,
	`ukuran` integer NOT NULL,
	`uploaded_by` text NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`jenis` text NOT NULL,
	`nominal` real NOT NULL,
	`status` text DEFAULT 'terbit' NOT NULL,
	`tanggal_bayar` text,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `leave_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`jenis` text NOT NULL,
	`lolos` integer NOT NULL,
	`pesan` text NOT NULL,
	`percobaan_ke` integer NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `leave_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`current_step` text DEFAULT 'Pengisian Formulir' NOT NULL,
	`semester_cuti` integer NOT NULL,
	`lama_cuti` integer NOT NULL,
	`alasan` text NOT NULL,
	`kategori_alasan` text DEFAULT 'lainnya' NOT NULL,
	`tanggal_mulai_cuti` text,
	`tanggal_akhir_cuti` text,
	`nomor_surat` text,
	`tanda_tangan_nama` text,
	`tanda_tangan_hash` text,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`judul` text NOT NULL,
	`isi` text NOT NULL,
	`tautan` text DEFAULT '/dashboard' NOT NULL,
	`dibaca` integer DEFAULT false NOT NULL,
	`waktu` text DEFAULT '(datetime(''now''))' NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `process_events` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`bpmn_file` text NOT NULL,
	`bpmn_task` text NOT NULL,
	`aktor` text NOT NULL,
	`dari_status` text,
	`ke_status` text,
	`catatan` text,
	`waktu` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `siakad_records` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`status_akademik` text DEFAULT 'aktif' NOT NULL,
	`sks_ditetapkan` integer DEFAULT 0 NOT NULL,
	`krs_terisi` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sks_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`nominal_sks_hitung` integer NOT NULL,
	`nominal_sks_final` integer NOT NULL,
	`status` text DEFAULT 'diajukan' NOT NULL,
	`reviewer_id` text,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `students` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`nim` text NOT NULL,
	`program_studi` text NOT NULL,
	`fakultas` text NOT NULL,
	`semester_saat_ini` integer NOT NULL,
	`nomor_hp` text,
	`ukt` real DEFAULT 5000000 NOT NULL,
	`ipk` real DEFAULT 3 NOT NULL,
	`bebas_tanggungan` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `students_nim_unique` ON `students` (`nim`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`nama` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`created_at` text DEFAULT '(datetime(''now''))' NOT NULL,
	`updated_at` text DEFAULT '(datetime(''now''))' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);