CREATE TABLE `assignments` (
	`employee_id` text NOT NULL,
	`brand_process_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`brand_process_id`) REFERENCES `brand_processes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assignments_employee_process_role_uq` ON `assignments` (`employee_id`,`brand_process_id`,`role`);--> statement-breakpoint
CREATE INDEX `assignments_process_role_idx` ON `assignments` (`brand_process_id`,`role`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`before_json` text,
	`after_json` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `audit_log_entity_created_idx` ON `audit_log` (`entity_type`,`entity_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `brand_processes` (
	`id` text PRIMARY KEY NOT NULL,
	`brand_id` text NOT NULL,
	`process_id` text NOT NULL,
	`operating_calendar` text NOT NULL,
	`minimum_staff` integer DEFAULT 1 NOT NULL,
	`workload_units` integer DEFAULT 1 NOT NULL,
	`shift_start` integer NOT NULL,
	`shift_end` integer NOT NULL,
	`active_from` text,
	`active_to` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`process_id`) REFERENCES `processes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `brand_processes_brand_process_uq` ON `brand_processes` (`brand_id`,`process_id`);--> statement-breakpoint
CREATE INDEX `brand_processes_brand_idx` ON `brand_processes` (`brand_id`);--> statement-breakpoint
CREATE INDEX `brand_processes_process_idx` ON `brand_processes` (`process_id`);--> statement-breakpoint
CREATE TABLE `brands` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `brands_name_unique` ON `brands` (`name`);--> statement-breakpoint
CREATE TABLE `comp_off_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`earned_on` text NOT NULL,
	`used_on` text,
	`source` text NOT NULL,
	`leave_id` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`leave_id`) REFERENCES `leaves`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `comp_off_employee_date_idx` ON `comp_off_ledger` (`employee_id`,`earned_on`);--> statement-breakpoint
CREATE TABLE `employees` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`pod_id` text NOT NULL,
	`preferred_weekly_off` text NOT NULL,
	`max_consecutive_days` integer DEFAULT 6 NOT NULL,
	`daily_capacity` integer DEFAULT 8 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`pod_id`) REFERENCES `pods`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `employees_email_unique` ON `employees` (`email`);--> statement-breakpoint
CREATE INDEX `employees_pod_active_idx` ON `employees` (`pod_id`,`active`);--> statement-breakpoint
CREATE TABLE `holidays` (
	`date` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `holidays_date_idx` ON `holidays` (`date`);--> statement-breakpoint
CREATE TABLE `leaves` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`reason` text NOT NULL,
	`created_by` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `leaves_employee_dates_idx` ON `leaves` (`employee_id`,`start_date`,`end_date`,`status`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`href` text NOT NULL,
	`read_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notifications_user_read_created_idx` ON `notifications` (`user_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE TABLE `pods` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pods_name_unique` ON `pods` (`name`);--> statement-breakpoint
CREATE TABLE `processes` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `processes_name_unique` ON `processes` (`name`);--> statement-breakpoint
CREATE TABLE `roster_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`roster_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`comp_off_earned` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`roster_id`) REFERENCES `rosters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roster_entries_roster_employee_date_uq` ON `roster_entries` (`roster_id`,`employee_id`,`date`);--> statement-breakpoint
CREATE INDEX `roster_entries_date_status_idx` ON `roster_entries` (`roster_id`,`date`,`status`);--> statement-breakpoint
CREATE INDEX `roster_entries_employee_date_idx` ON `roster_entries` (`employee_id`,`date`);--> statement-breakpoint
CREATE TABLE `roster_entry_processes` (
	`roster_entry_id` text NOT NULL,
	`brand_process_id` text NOT NULL,
	FOREIGN KEY (`roster_entry_id`) REFERENCES `roster_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`brand_process_id`) REFERENCES `brand_processes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roster_entry_processes_entry_process_uq` ON `roster_entry_processes` (`roster_entry_id`,`brand_process_id`);--> statement-breakpoint
CREATE INDEX `roster_entry_processes_process_idx` ON `roster_entry_processes` (`brand_process_id`);--> statement-breakpoint
CREATE TABLE `roster_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`roster_id` text NOT NULL,
	`version` integer NOT NULL,
	`snapshot_json` text NOT NULL,
	`published_by` text,
	`override_reason` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`roster_id`) REFERENCES `rosters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`published_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roster_versions_roster_version_uq` ON `roster_versions` (`roster_id`,`version`);--> statement-breakpoint
CREATE INDEX `roster_versions_created_idx` ON `roster_versions` (`roster_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `rosters` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`override_reason` text,
	`published_at` text,
	`published_by` text,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`published_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rosters_month_uq` ON `rosters` (`month`);--> statement-breakpoint
CREATE INDEX `rosters_status_month_idx` ON `rosters` (`status`,`month`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`role` text NOT NULL,
	`employee_id` text,
	`pod_id` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`pod_id`) REFERENCES `pods`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `users_role_pod_idx` ON `users` (`role`,`pod_id`);--> statement-breakpoint
CREATE TABLE `weekday_minimums` (
	`brand_process_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`minimum_staff` integer NOT NULL,
	FOREIGN KEY (`brand_process_id`) REFERENCES `brand_processes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weekday_minimums_process_day_uq` ON `weekday_minimums` (`brand_process_id`,`weekday`);