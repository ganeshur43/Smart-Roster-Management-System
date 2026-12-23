-- Cleanup extra test employees; delete child data before employee rows.
DELETE FROM roster_entry_processes
WHERE roster_entry_id IN (
  SELECT id FROM roster_entries
  WHERE employee_id IN (
    '5702f777-340c-4205-acef-fa59cacf79f4','emp-33','emp-34','emp-35','emp-36','emp-37','emp-38','emp-39','emp-40','emp-41','emp-42','emp-43','emp-44','emp-45','emp-46','emp-47','emp-48'
  )
);
DELETE FROM roster_entries
WHERE employee_id IN (
  '5702f777-340c-4205-acef-fa59cacf79f4','emp-33','emp-34','emp-35','emp-36','emp-37','emp-38','emp-39','emp-40','emp-41','emp-42','emp-43','emp-44','emp-45','emp-46','emp-47','emp-48'
);
DELETE FROM comp_off_ledger
WHERE employee_id IN (
  '5702f777-340c-4205-acef-fa59cacf79f4','emp-33','emp-34','emp-35','emp-36','emp-37','emp-38','emp-39','emp-40','emp-41','emp-42','emp-43','emp-44','emp-45','emp-46','emp-47','emp-48'
);
DELETE FROM leaves
WHERE employee_id IN (
  '5702f777-340c-4205-acef-fa59cacf79f4','emp-33','emp-34','emp-35','emp-36','emp-37','emp-38','emp-39','emp-40','emp-41','emp-42','emp-43','emp-44','emp-45','emp-46','emp-47','emp-48'
);
DELETE FROM assignments
WHERE employee_id IN (
  '5702f777-340c-4205-acef-fa59cacf79f4','emp-33','emp-34','emp-35','emp-36','emp-37','emp-38','emp-39','emp-40','emp-41','emp-42','emp-43','emp-44','emp-45','emp-46','emp-47','emp-48'
);
DELETE FROM users
WHERE employee_id IN (
  '5702f777-340c-4205-acef-fa59cacf79f4','emp-33','emp-34','emp-35','emp-36','emp-37','emp-38','emp-39','emp-40','emp-41','emp-42','emp-43','emp-44','emp-45','emp-46','emp-47','emp-48'
);
DELETE FROM employees
WHERE id IN (
  '5702f777-340c-4205-acef-fa59cacf79f4','emp-33','emp-34','emp-35','emp-36','emp-37','emp-38','emp-39','emp-40','emp-41','emp-42','emp-43','emp-44','emp-45','emp-46','emp-47','emp-48'
);

-- Reset backup assignments to the bounded seed-backed pattern.
DELETE FROM assignments WHERE role='backup';
