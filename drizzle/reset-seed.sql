DELETE FROM roster_entry_processes;

DELETE FROM roster_entries;

DELETE FROM roster_versions;

DELETE FROM rosters;

DELETE FROM comp_off_ledger;

DELETE FROM leaves;

DELETE FROM assignments;

DELETE FROM weekday_minimums;

DELETE FROM brand_processes;

DELETE FROM audit_log;

DELETE FROM notifications;

DELETE FROM users;

DELETE FROM employees;

DELETE FROM brands;

DELETE FROM processes;

DELETE FROM holidays;

DELETE FROM pods;

INSERT INTO pods (id, name) VALUES
  ('pod-01', 'Operations Pod 1'),
  ('pod-02', 'Operations Pod 2'),
  ('pod-03', 'Operations Pod 3'),
  ('pod-04', 'Operations Pod 4');

INSERT INTO employees (id, name, email, pod_id, preferred_weekly_off, max_consecutive_days, daily_capacity, active) VALUES
  ('emp-01', 'Priya Sharma', 'employee01@example.test', 'pod-01', 'mon', 6, 8, 1),
  ('emp-02', 'Aarav Mehta', 'employee02@example.test', 'pod-01', 'thu', 6, 8, 1),
  ('emp-03', 'Ananya Iyer', 'employee03@example.test', 'pod-01', 'sun', 6, 8, 1),
  ('emp-04', 'Rohan Kapoor', 'employee04@example.test', 'pod-01', 'wed', 6, 8, 1),
  ('emp-05', 'Isha Nair', 'employee05@example.test', 'pod-01', 'sat', 6, 8, 1),
  ('emp-06', 'Kabir Patel', 'employee06@example.test', 'pod-01', 'tue', 6, 8, 1),
  ('emp-07', 'Meera Rao', 'employee07@example.test', 'pod-01', 'fri', 5, 8, 1),
  ('emp-08', 'Dev Shah', 'employee08@example.test', 'pod-01', 'mon', 6, 8, 1),
  ('emp-09', 'Sana Khan', 'employee09@example.test', 'pod-02', 'thu', 6, 8, 1),
  ('emp-10', 'Arjun Bose', 'employee10@example.test', 'pod-02', 'sun', 6, 8, 1),
  ('emp-11', 'Tara Menon', 'employee11@example.test', 'pod-02', 'wed', 6, 8, 1);

INSERT INTO employees (id, name, email, pod_id, preferred_weekly_off, max_consecutive_days, daily_capacity, active) VALUES
  ('emp-12', 'Vikram Das', 'employee12@example.test', 'pod-02', 'sat', 6, 8, 1),
  ('emp-13', 'Nisha Gupta', 'employee13@example.test', 'pod-02', 'tue', 6, 8, 1),
  ('emp-14', 'Karan Joshi', 'employee14@example.test', 'pod-02', 'fri', 5, 8, 1),
  ('emp-15', 'Diya Sen', 'employee15@example.test', 'pod-02', 'mon', 6, 8, 1),
  ('emp-16', 'Neil Thomas', 'employee16@example.test', 'pod-02', 'thu', 6, 8, 1),
  ('emp-17', 'Aditi Verma', 'employee17@example.test', 'pod-03', 'sun', 6, 8, 1),
  ('emp-18', 'Reyansh Sinha', 'employee18@example.test', 'pod-03', 'wed', 6, 8, 1),
  ('emp-19', 'Maya Kulkarni', 'employee19@example.test', 'pod-03', 'sat', 6, 8, 1),
  ('emp-20', 'Ishaan Roy', 'employee20@example.test', 'pod-03', 'tue', 6, 8, 1),
  ('emp-21', 'Asha Pillai', 'employee21@example.test', 'pod-03', 'fri', 5, 8, 1),
  ('emp-22', 'Ritvik Jain', 'employee22@example.test', 'pod-03', 'mon', 6, 8, 1);

INSERT INTO employees (id, name, email, pod_id, preferred_weekly_off, max_consecutive_days, daily_capacity, active) VALUES
  ('emp-23', 'Zoya Ali', 'employee23@example.test', 'pod-03', 'thu', 6, 8, 1),
  ('emp-24', 'Advik Reddy', 'employee24@example.test', 'pod-03', 'sun', 6, 8, 1),
  ('emp-25', 'Kiara Fernandes', 'employee25@example.test', 'pod-04', 'wed', 6, 8, 1),
  ('emp-26', 'Yash Malhotra', 'employee26@example.test', 'pod-04', 'sat', 6, 8, 1),
  ('emp-27', 'Avni Chawla', 'employee27@example.test', 'pod-04', 'tue', 6, 8, 1),
  ('emp-28', 'Arnav Bhat', 'employee28@example.test', 'pod-04', 'fri', 5, 8, 1),
  ('emp-29', 'Sia Mukherjee', 'employee29@example.test', 'pod-04', 'mon', 6, 8, 1),
  ('emp-30', 'Parth Ghosh', 'employee30@example.test', 'pod-04', 'thu', 6, 8, 1),
  ('emp-31', 'Ira Desai', 'employee31@example.test', 'pod-04', 'sun', 6, 8, 1),
  ('emp-32', 'Manav Bansal', 'employee32@example.test', 'pod-04', 'wed', 6, 8, 1);

INSERT INTO users (id, username, display_name, role, employee_id, pod_id, active) VALUES
  ('user-manager', 'manager', 'Demo Manager', 'manager', NULL, NULL, 1),
  ('user-pod-1', 'lead-pod-01', 'Pod 1 Lead', 'pod_lead', 'emp-01', 'pod-01', 1),
  ('user-pod-2', 'lead-pod-02', 'Pod 2 Lead', 'pod_lead', 'emp-09', 'pod-02', 1),
  ('user-pod-3', 'lead-pod-03', 'Pod 3 Lead', 'pod_lead', 'emp-17', 'pod-03', 1),
  ('user-pod-4', 'lead-pod-04', 'Pod 4 Lead', 'pod_lead', 'emp-25', 'pod-04', 1);

INSERT INTO brands (id, name, active) VALUES
  ('brand-01', 'Brand 01', 1),
  ('brand-02', 'Brand 02', 1),
  ('brand-03', 'Brand 03', 1),
  ('brand-04', 'Brand 04', 1),
  ('brand-05', 'Brand 05', 1),
  ('brand-06', 'Brand 06', 1),
  ('brand-07', 'Brand 07', 1),
  ('brand-08', 'Brand 08', 1),
  ('brand-09', 'Brand 09', 1),
  ('brand-10', 'Brand 10', 1),
  ('brand-11', 'Brand 11', 1),
  ('brand-12', 'Brand 12', 1),
  ('brand-13', 'Brand 13', 1),
  ('brand-14', 'Brand 14', 1),
  ('brand-15', 'Brand 15', 1),
  ('brand-16', 'Brand 16', 1),
  ('brand-17', 'Brand 17', 1),
  ('brand-18', 'Brand 18', 1),
  ('brand-19', 'Brand 19', 1),
  ('brand-20', 'Brand 20', 1),
  ('brand-21', 'Brand 21', 1),
  ('brand-22', 'Brand 22', 1),
  ('brand-23', 'Brand 23', 1),
  ('brand-24', 'Brand 24', 1),
  ('brand-25', 'Brand 25', 1);

INSERT INTO processes (id, name) VALUES
  ('process-1', 'Customer Support'),
  ('process-2', 'Abandoned Cart'),
  ('process-3', 'Retention'),
  ('process-4', 'NDR');

INSERT INTO brand_processes (id, brand_id, process_id, operating_calendar, minimum_staff, workload_units, shift_start, shift_end, active_from, active_to) VALUES
  ('bp-01-1', 'brand-01', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-01-2', 'brand-01', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-02-1', 'brand-02', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-02-2', 'brand-02', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-03-1', 'brand-03', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-03-2', 'brand-03', 'process-2', 'EXCEPT_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-04-1', 'brand-04', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-04-2', 'brand-04', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-05-1', 'brand-05', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL);

INSERT INTO brand_processes (id, brand_id, process_id, operating_calendar, minimum_staff, workload_units, shift_start, shift_end, active_from, active_to) VALUES
  ('bp-05-2', 'brand-05', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-06-1', 'brand-06', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-06-2', 'brand-06', 'process-2', 'EXCEPT_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-07-1', 'brand-07', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-07-2', 'brand-07', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-08-1', 'brand-08', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-08-2', 'brand-08', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-09-1', 'brand-09', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-09-2', 'brand-09', 'process-2', 'EXCEPT_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL);

INSERT INTO brand_processes (id, brand_id, process_id, operating_calendar, minimum_staff, workload_units, shift_start, shift_end, active_from, active_to) VALUES
  ('bp-10-1', 'brand-10', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-10-2', 'brand-10', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-11-1', 'brand-11', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-11-2', 'brand-11', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-12-1', 'brand-12', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-12-2', 'brand-12', 'process-2', 'EXCEPT_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-13-1', 'brand-13', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-13-2', 'brand-13', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-14-1', 'brand-14', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL);

INSERT INTO brand_processes (id, brand_id, process_id, operating_calendar, minimum_staff, workload_units, shift_start, shift_end, active_from, active_to) VALUES
  ('bp-14-2', 'brand-14', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-15-1', 'brand-15', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-15-2', 'brand-15', 'process-2', 'EXCEPT_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-16-1', 'brand-16', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-16-2', 'brand-16', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-17-1', 'brand-17', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-17-2', 'brand-17', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-18-1', 'brand-18', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-18-2', 'brand-18', 'process-2', 'EXCEPT_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL);

INSERT INTO brand_processes (id, brand_id, process_id, operating_calendar, minimum_staff, workload_units, shift_start, shift_end, active_from, active_to) VALUES
  ('bp-19-1', 'brand-19', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-19-2', 'brand-19', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-20-1', 'brand-20', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-20-2', 'brand-20', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-21-1', 'brand-21', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-21-2', 'brand-21', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-21-3', 'brand-21', 'process-3', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-22-1', 'brand-22', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-22-2', 'brand-22', 'process-2', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL);

INSERT INTO brand_processes (id, brand_id, process_id, operating_calendar, minimum_staff, workload_units, shift_start, shift_end, active_from, active_to) VALUES
  ('bp-23-1', 'brand-23', 'process-1', 'EXCEPT_SUNDAYS_AND_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-23-2', 'brand-23', 'process-2', 'ALL_DAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-24-1', 'brand-24', 'process-1', 'ALL_DAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-24-2', 'brand-24', 'process-2', 'EXCEPT_HOLIDAYS', 1, 1, 840, 1320, NULL, NULL),
  ('bp-25-1', 'brand-25', 'process-1', 'EXCEPT_HOLIDAYS', 1, 1, 360, 840, NULL, NULL),
  ('bp-25-2', 'brand-25', 'process-2', 'ALL_DAYS', 2, 1, 840, 1320, '2027-01-30', '2027-01-31');

INSERT INTO assignments (employee_id, brand_process_id, role) VALUES
  ('emp-01', 'bp-01-1', 'primary'),
  ('emp-01', 'bp-01-2', 'primary'),
  ('emp-02', 'bp-02-1', 'primary'),
  ('emp-02', 'bp-02-2', 'primary'),
  ('emp-03', 'bp-03-1', 'primary'),
  ('emp-03', 'bp-03-2', 'primary'),
  ('emp-04', 'bp-04-1', 'primary'),
  ('emp-04', 'bp-04-2', 'primary'),
  ('emp-05', 'bp-05-1', 'primary'),
  ('emp-05', 'bp-05-2', 'primary'),
  ('emp-06', 'bp-06-1', 'primary'),
  ('emp-06', 'bp-06-2', 'primary'),
  ('emp-07', 'bp-07-1', 'primary'),
  ('emp-07', 'bp-07-2', 'primary'),
  ('emp-08', 'bp-08-1', 'primary'),
  ('emp-08', 'bp-08-2', 'primary'),
  ('emp-09', 'bp-09-1', 'primary'),
  ('emp-09', 'bp-09-2', 'primary'),
  ('emp-10', 'bp-10-1', 'primary'),
  ('emp-10', 'bp-10-2', 'primary'),
  ('emp-11', 'bp-11-1', 'primary'),
  ('emp-11', 'bp-11-2', 'primary'),
  ('emp-12', 'bp-12-1', 'primary'),
  ('emp-12', 'bp-12-2', 'primary'),
  ('emp-13', 'bp-13-1', 'primary'),
  ('emp-13', 'bp-13-2', 'primary'),
  ('emp-14', 'bp-14-1', 'primary'),
  ('emp-14', 'bp-14-2', 'primary'),
  ('emp-15', 'bp-15-1', 'primary'),
  ('emp-15', 'bp-15-2', 'primary');

INSERT INTO assignments (employee_id, brand_process_id, role) VALUES
  ('emp-16', 'bp-16-1', 'primary'),
  ('emp-16', 'bp-16-2', 'primary'),
  ('emp-17', 'bp-17-1', 'primary'),
  ('emp-17', 'bp-17-2', 'primary'),
  ('emp-18', 'bp-18-1', 'primary'),
  ('emp-18', 'bp-18-2', 'primary'),
  ('emp-19', 'bp-19-1', 'primary'),
  ('emp-19', 'bp-19-2', 'primary'),
  ('emp-20', 'bp-20-1', 'primary'),
  ('emp-20', 'bp-20-2', 'primary'),
  ('emp-21', 'bp-21-1', 'primary'),
  ('emp-22', 'bp-21-2', 'primary'),
  ('emp-21', 'bp-21-3', 'primary'),
  ('emp-22', 'bp-21-3', 'primary'),
  ('emp-21', 'bp-22-1', 'primary'),
  ('emp-22', 'bp-22-2', 'primary'),
  ('emp-23', 'bp-23-1', 'primary'),
  ('emp-24', 'bp-23-2', 'primary'),
  ('emp-25', 'bp-24-1', 'primary'),
  ('emp-26', 'bp-24-2', 'primary'),
  ('emp-27', 'bp-25-1', 'primary'),
  ('emp-28', 'bp-25-2', 'primary'),
  ('emp-31', 'bp-01-1', 'backup'),
  ('emp-32', 'bp-01-1', 'backup'),
  ('emp-22', 'bp-01-1', 'backup'),
  ('emp-31', 'bp-01-2', 'backup'),
  ('emp-32', 'bp-01-2', 'backup'),
  ('emp-21', 'bp-01-2', 'backup'),
  ('emp-31', 'bp-02-1', 'backup'),
  ('emp-32', 'bp-02-1', 'backup');

INSERT INTO assignments (employee_id, brand_process_id, role) VALUES
  ('emp-24', 'bp-02-1', 'backup'),
  ('emp-31', 'bp-02-2', 'backup'),
  ('emp-32', 'bp-02-2', 'backup'),
  ('emp-23', 'bp-02-2', 'backup'),
  ('emp-31', 'bp-03-1', 'backup'),
  ('emp-32', 'bp-03-1', 'backup'),
  ('emp-26', 'bp-03-1', 'backup'),
  ('emp-31', 'bp-03-2', 'backup'),
  ('emp-32', 'bp-03-2', 'backup'),
  ('emp-25', 'bp-03-2', 'backup'),
  ('emp-31', 'bp-04-1', 'backup'),
  ('emp-32', 'bp-04-1', 'backup'),
  ('emp-28', 'bp-04-1', 'backup'),
  ('emp-31', 'bp-04-2', 'backup'),
  ('emp-32', 'bp-04-2', 'backup'),
  ('emp-27', 'bp-04-2', 'backup'),
  ('emp-31', 'bp-05-1', 'backup'),
  ('emp-32', 'bp-05-1', 'backup'),
  ('emp-30', 'bp-05-1', 'backup'),
  ('emp-31', 'bp-05-2', 'backup'),
  ('emp-32', 'bp-05-2', 'backup'),
  ('emp-29', 'bp-05-2', 'backup'),
  ('emp-31', 'bp-06-1', 'backup'),
  ('emp-32', 'bp-06-1', 'backup'),
  ('emp-22', 'bp-06-1', 'backup'),
  ('emp-31', 'bp-06-2', 'backup'),
  ('emp-32', 'bp-06-2', 'backup'),
  ('emp-21', 'bp-06-2', 'backup'),
  ('emp-31', 'bp-07-1', 'backup'),
  ('emp-32', 'bp-07-1', 'backup');

INSERT INTO assignments (employee_id, brand_process_id, role) VALUES
  ('emp-24', 'bp-07-1', 'backup'),
  ('emp-31', 'bp-07-2', 'backup'),
  ('emp-32', 'bp-07-2', 'backup'),
  ('emp-23', 'bp-07-2', 'backup'),
  ('emp-31', 'bp-08-1', 'backup'),
  ('emp-32', 'bp-08-1', 'backup'),
  ('emp-26', 'bp-08-1', 'backup'),
  ('emp-31', 'bp-08-2', 'backup'),
  ('emp-32', 'bp-08-2', 'backup'),
  ('emp-25', 'bp-08-2', 'backup'),
  ('emp-31', 'bp-09-1', 'backup'),
  ('emp-32', 'bp-09-1', 'backup'),
  ('emp-28', 'bp-09-1', 'backup'),
  ('emp-31', 'bp-09-2', 'backup'),
  ('emp-32', 'bp-09-2', 'backup'),
  ('emp-27', 'bp-09-2', 'backup'),
  ('emp-31', 'bp-10-1', 'backup'),
  ('emp-32', 'bp-10-1', 'backup'),
  ('emp-30', 'bp-10-1', 'backup'),
  ('emp-31', 'bp-10-2', 'backup'),
  ('emp-32', 'bp-10-2', 'backup'),
  ('emp-29', 'bp-10-2', 'backup'),
  ('emp-31', 'bp-11-1', 'backup'),
  ('emp-32', 'bp-11-1', 'backup'),
  ('emp-22', 'bp-11-1', 'backup'),
  ('emp-31', 'bp-11-2', 'backup'),
  ('emp-32', 'bp-11-2', 'backup'),
  ('emp-21', 'bp-11-2', 'backup'),
  ('emp-31', 'bp-12-1', 'backup'),
  ('emp-32', 'bp-12-1', 'backup');

INSERT INTO assignments (employee_id, brand_process_id, role) VALUES
  ('emp-24', 'bp-12-1', 'backup'),
  ('emp-31', 'bp-12-2', 'backup'),
  ('emp-32', 'bp-12-2', 'backup'),
  ('emp-23', 'bp-12-2', 'backup'),
  ('emp-31', 'bp-13-1', 'backup'),
  ('emp-32', 'bp-13-1', 'backup'),
  ('emp-26', 'bp-13-1', 'backup'),
  ('emp-31', 'bp-13-2', 'backup'),
  ('emp-32', 'bp-13-2', 'backup'),
  ('emp-25', 'bp-13-2', 'backup'),
  ('emp-31', 'bp-14-1', 'backup'),
  ('emp-32', 'bp-14-1', 'backup'),
  ('emp-28', 'bp-14-1', 'backup'),
  ('emp-31', 'bp-14-2', 'backup'),
  ('emp-32', 'bp-14-2', 'backup'),
  ('emp-27', 'bp-14-2', 'backup'),
  ('emp-31', 'bp-15-1', 'backup'),
  ('emp-32', 'bp-15-1', 'backup'),
  ('emp-30', 'bp-15-1', 'backup'),
  ('emp-31', 'bp-15-2', 'backup'),
  ('emp-32', 'bp-15-2', 'backup'),
  ('emp-29', 'bp-15-2', 'backup'),
  ('emp-31', 'bp-16-1', 'backup'),
  ('emp-32', 'bp-16-1', 'backup'),
  ('emp-22', 'bp-16-1', 'backup'),
  ('emp-31', 'bp-16-2', 'backup'),
  ('emp-32', 'bp-16-2', 'backup'),
  ('emp-21', 'bp-16-2', 'backup'),
  ('emp-31', 'bp-17-1', 'backup'),
  ('emp-32', 'bp-17-1', 'backup');

INSERT INTO assignments (employee_id, brand_process_id, role) VALUES
  ('emp-24', 'bp-17-1', 'backup'),
  ('emp-31', 'bp-17-2', 'backup'),
  ('emp-32', 'bp-17-2', 'backup'),
  ('emp-23', 'bp-17-2', 'backup'),
  ('emp-31', 'bp-18-1', 'backup'),
  ('emp-32', 'bp-18-1', 'backup'),
  ('emp-26', 'bp-18-1', 'backup'),
  ('emp-31', 'bp-18-2', 'backup'),
  ('emp-32', 'bp-18-2', 'backup'),
  ('emp-25', 'bp-18-2', 'backup'),
  ('emp-31', 'bp-19-1', 'backup'),
  ('emp-32', 'bp-19-1', 'backup'),
  ('emp-28', 'bp-19-1', 'backup'),
  ('emp-31', 'bp-19-2', 'backup'),
  ('emp-32', 'bp-19-2', 'backup'),
  ('emp-27', 'bp-19-2', 'backup'),
  ('emp-31', 'bp-20-1', 'backup'),
  ('emp-32', 'bp-20-1', 'backup'),
  ('emp-30', 'bp-20-1', 'backup'),
  ('emp-31', 'bp-20-2', 'backup'),
  ('emp-32', 'bp-20-2', 'backup'),
  ('emp-29', 'bp-20-2', 'backup'),
  ('emp-31', 'bp-21-1', 'backup'),
  ('emp-32', 'bp-21-1', 'backup'),
  ('emp-22', 'bp-21-1', 'backup'),
  ('emp-31', 'bp-21-2', 'backup'),
  ('emp-32', 'bp-21-2', 'backup'),
  ('emp-21', 'bp-21-2', 'backup'),
  ('emp-31', 'bp-21-3', 'backup'),
  ('emp-32', 'bp-21-3', 'backup');

INSERT INTO assignments (employee_id, brand_process_id, role) VALUES
  ('emp-24', 'bp-21-3', 'backup'),
  ('emp-31', 'bp-22-1', 'backup'),
  ('emp-32', 'bp-22-1', 'backup'),
  ('emp-26', 'bp-22-1', 'backup'),
  ('emp-31', 'bp-22-2', 'backup'),
  ('emp-32', 'bp-22-2', 'backup'),
  ('emp-23', 'bp-22-2', 'backup'),
  ('emp-31', 'bp-23-1', 'backup'),
  ('emp-32', 'bp-23-1', 'backup'),
  ('emp-28', 'bp-23-1', 'backup'),
  ('emp-31', 'bp-23-2', 'backup'),
  ('emp-32', 'bp-23-2', 'backup'),
  ('emp-25', 'bp-23-2', 'backup'),
  ('emp-31', 'bp-24-1', 'backup'),
  ('emp-32', 'bp-24-1', 'backup'),
  ('emp-30', 'bp-24-1', 'backup'),
  ('emp-31', 'bp-24-2', 'backup'),
  ('emp-32', 'bp-24-2', 'backup'),
  ('emp-27', 'bp-24-2', 'backup'),
  ('emp-31', 'bp-25-1', 'backup'),
  ('emp-32', 'bp-25-1', 'backup'),
  ('emp-22', 'bp-25-1', 'backup'),
  ('emp-31', 'bp-25-2', 'backup'),
  ('emp-32', 'bp-25-2', 'backup');

INSERT INTO holidays (date, name) VALUES
  ('2027-01-01', 'New Year''s Day'),
  ('2027-01-18', 'Company Recharge Day');

INSERT INTO leaves (id, employee_id, start_date, end_date, kind, status, reason, created_by) VALUES
  ('leave-priya-demo', 'emp-01', '2027-01-12', '2027-01-14', 'planned', 'pending', 'Planned family leave (demo approval workflow)', 'user-manager'),
  ('leave-employee-02', 'emp-02', '2027-01-20', '2027-01-21', 'planned', 'approved', 'Approved personal leave', 'user-manager');

INSERT INTO rosters (id, month, version, status) VALUES
  ('roster-2027-01', '2027-01', 1, 'draft');

INSERT INTO roster_entries (id, roster_id, employee_id, date, status, locked, comp_off_earned) VALUES
  ('demo-lock-28-30', 'roster-2027-01', 'emp-28', '2027-01-30', 'off', 1, 0),
  ('demo-lock-32-30', 'roster-2027-01', 'emp-32', '2027-01-30', 'off', 1, 0),
  ('demo-lock-28-31', 'roster-2027-01', 'emp-28', '2027-01-31', 'off', 1, 0),
  ('demo-lock-31-31', 'roster-2027-01', 'emp-31', '2027-01-31', 'off', 1, 0);
