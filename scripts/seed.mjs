const processNames = ["Customer Support", "Abandoned Cart", "Retention", "NDR"];
const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const calendars = [
  "ALL_DAYS",
  "EXCEPT_HOLIDAYS",
  "EXCEPT_SUNDAYS_AND_HOLIDAYS",
];
const sqlValue = (value) => {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replaceAll("'", "''")}'`;
};
const inserts = [];
function insertMany(table, columns, rows, size = 40) {
  for (let offset = 0; offset < rows.length; offset += size) {
    const chunk = rows.slice(offset, offset + size);
    if (chunk.length === 0) continue;
    inserts.push(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES\n${chunk
        .map((row) => `  (${row.map(sqlValue).join(", ")})`)
        .join(",\n")};`,
    );
  }
}

const podRows = Array.from({ length: 4 }, (_, index) => [
  `pod-${String(index + 1).padStart(2, "0")}`,
  `Operations Pod ${index + 1}`,
]);
insertMany("pods", ["id", "name"], podRows);

const employeeNames = [
  "Priya Sharma", "Aarav Mehta", "Ananya Iyer", "Rohan Kapoor",
  "Isha Nair", "Kabir Patel", "Meera Rao", "Dev Shah",
  "Sana Khan", "Arjun Bose", "Tara Menon", "Vikram Das",
  "Nisha Gupta", "Karan Joshi", "Diya Sen", "Neil Thomas",
  "Aditi Verma", "Reyansh Sinha", "Maya Kulkarni", "Ishaan Roy",
  "Asha Pillai", "Ritvik Jain", "Zoya Ali", "Advik Reddy",
  "Kiara Fernandes", "Yash Malhotra", "Avni Chawla", "Arnav Bhat",
  "Sia Mukherjee", "Parth Ghosh", "Ira Desai", "Manav Bansal",
];
const employeeRows = employeeNames.map((name, index) => {
  const number = index + 1;
  return [
    `emp-${String(number).padStart(2, "0")}`,
    name,
    `employee${String(number).padStart(2, "0")}@example.test`,
    `pod-${String(Math.floor(index / 8) + 1).padStart(2, "0")}`,
    weekdays[(index * 3 + 1) % weekdays.length],
    number % 7 === 0 ? 5 : 6,
    8,
    true,
  ];
});
insertMany(
  "employees",
  [
    "id",
    "name",
    "email",
    "pod_id",
    "preferred_weekly_off",
    "max_consecutive_days",
    "daily_capacity",
    "active",
  ],
  employeeRows,
);

const userRows = [
  ["user-manager", "manager", "Demo Manager", "manager", null, null, true],
  ...[0, 1, 2, 3].map((index) => {
    const employeeNumber = index * 8 + 1;
    return [
      `user-pod-${index + 1}`,
      `lead-pod-${String(index + 1).padStart(2, "0")}`,
      `Pod ${index + 1} Lead`,
      "pod_lead",
      `emp-${String(employeeNumber).padStart(2, "0")}`,
      `pod-${String(index + 1).padStart(2, "0")}`,
      true,
    ];
  }),
];
insertMany(
  "users",
  ["id", "username", "display_name", "role", "employee_id", "pod_id", "active"],
  userRows,
);
const brandRows = Array.from({ length: 25 }, (_, index) => [
  `brand-${String(index + 1).padStart(2, "0")}`,
  `Brand ${String(index + 1).padStart(2, "0")}`,
  true,
]);
insertMany("brands", ["id", "name", "active"], brandRows);
insertMany(
  "processes",
  ["id", "name"],
  processNames.map((name, index) => [`process-${index + 1}`, name]),
);

const brandProcessRows = [];
const assignmentRows = [];
for (let brandIndex = 0; brandIndex < 25; brandIndex += 1) {
  const brandNumber = brandIndex + 1;
  const brandId = `brand-${String(brandNumber).padStart(2, "0")}`;
  const processEmployees =
    brandNumber <= 20
      ? Array.from({ length: processNames.length }, () => [brandNumber])
      : brandNumber === 21
        ? [[21, 22], [21], [22], [21]]
        : brandNumber === 22
          ? [[23], [24], [23], [24]]
          : brandNumber === 23
            ? [[25], [26], [27], [25]]
            : brandNumber === 24
              ? [[28], [29], [28, 29], [29]]
              : [[30], [32], [31], [30]];
  for (let processIndex = 0; processIndex < processNames.length; processIndex += 1) {
    const brandProcessId = `bp-${String(brandNumber).padStart(2, "0")}-${processIndex + 1}`;
    const calendar =
      brandNumber === 1 && processIndex === 0
        ? "ALL_DAYS"
        : calendars[(brandIndex + processIndex) % calendars.length];
    const start = processIndex * 240 + 360;
    const deliberateGap = brandNumber === 25 && processIndex === 3;
    const minimumStaff = deliberateGap ? 2 : 1;
    const activeFrom = brandNumber === 25 && processIndex === 3 ? "2027-01-30" : null;
    brandProcessRows.push([
      brandProcessId,
      brandId,
      `process-${processIndex + 1}`,
      calendar,
      minimumStaff,
      2,
      start,
      start + 240,
      activeFrom,
      null,
    ]);

    for (const employeeNumber of processEmployees[processIndex]) {
      assignmentRows.push([
        `emp-${String(employeeNumber).padStart(2, "0")}`,
        brandProcessId,
        "primary",
      ]);
    }
    if (brandNumber === 1 && [0, 1, 3].includes(processIndex)) {
      assignmentRows.push(["emp-31", brandProcessId, "backup"]);
    } else if (brandNumber === 1 && processIndex === 2) {
      assignmentRows.push(["emp-30", brandProcessId, "backup"]);
      assignmentRows.push(["emp-32", brandProcessId, "backup"]);
    } else if (brandNumber <= 20 && brandNumber > 1 && processIndex === 0) {
      const backupNumber = 20 + ((brandNumber + 8) % 12) + 1;
      assignmentRows.push([
        `emp-${String(backupNumber).padStart(2, "0")}`,
        brandProcessId,
        "backup",
      ]);
    }
  }
}
insertMany(
  "brand_processes",
  [
    "id",
    "brand_id",
    "process_id",
    "operating_calendar",
    "minimum_staff",
    "workload_units",
    "shift_start",
    "shift_end",
    "active_from",
    "active_to",
  ],
  brandProcessRows,
);
insertMany(
  "assignments",
  ["employee_id", "brand_process_id", "role"],
  assignmentRows,
);

const backupPool = employeeRows.filter((row) => {
  const employeeNumber = Number(String(row[0]).slice(4));
  return employeeNumber >= 1 && employeeNumber <= 32;
});
const backupCounts = new Map(
  backupPool.map((row) => [
    String(row[0]),
    assignmentRows.filter((assignment) => assignment[0] === row[0]).length,
  ]),
);
const additionalBackups = [];
for (const process of brandProcessRows) {
  if (process[0] === "bp-25-4") continue;
  const primaries = new Set(
    assignmentRows
      .filter(
        (assignment) =>
          assignment[1] === process[0] && assignment[2] === "primary",
      )
      .map((assignment) => String(assignment[0])),
  );
  const specialists = backupPool
    .map((row) => String(row[0]))
    .filter((employeeId) => !primaries.has(employeeId))
    .sort(
      (a, b) =>
        (backupCounts.get(a) ?? 0) - (backupCounts.get(b) ?? 0) ||
        a.localeCompare(b),
    )
    .slice(0, 8);
  for (const employeeId of specialists) {
    const key = `${employeeId}|${process[0]}|backup`;
    if (
      assignmentRows.some(
        (assignment) => `${assignment[0]}|${assignment[1]}|${assignment[2]}` === key,
      ) ||
      additionalBackups.some((assignment) => assignment[0] === employeeId && assignment[1] === process[0])
    ) {
      continue;
    }
    additionalBackups.push([employeeId, process[0], "backup"]);
    backupCounts.set(employeeId, (backupCounts.get(employeeId) ?? 0) + 1);
  }
}
insertMany(
  "assignments",
  ["employee_id", "brand_process_id", "role"],
  additionalBackups,
);

insertMany(
  "holidays",
  ["date", "name"],
  [
    ["2027-01-01", "New Year's Day"],
    ["2027-01-18", "Company Recharge Day"],
  ],
);
insertMany(
  "leaves",
  [
    "id",
    "employee_id",
    "start_date",
    "end_date",
    "kind",
    "status",
    "reason",
    "created_by",
  ],
  [
    [
      "leave-priya-demo",
      "emp-01",
      "2027-01-12",
      "2027-01-14",
      "planned",
      "pending",
      "Planned family leave (demo approval workflow)",
      "user-manager",
    ],
    [
      "leave-employee-02",
      "emp-02",
      "2027-01-20",
      "2027-01-21",
      "planned",
      "approved",
      "Approved personal leave",
      "user-manager",
    ],
    [
      "leave-employee-23",
      "emp-23",
      "2027-01-07",
      "2027-01-07",
      "comp_off",
      "approved",
      "Earned holiday comp-off",
      "user-manager",
    ],
  ],
);
insertMany(
  "comp_off_ledger",
  ["id", "employee_id", "earned_on", "used_on", "source", "leave_id"],
  [
    ["comp-employee-23", "emp-23", "2026-12-25", "2027-01-07", "holiday_work", "leave-employee-23"],
  ],
);
insertMany(
  "rosters",
  ["id", "month", "version", "status"],
  [["roster-2027-01", "2027-01", 1, "draft"]],
);

if (process.argv[2] === "--backup-patch") {
  const statements = [];
  for (let offset = 0; offset < additionalBackups.length; offset += 20) {
    const patchRows = additionalBackups
      .slice(offset, offset + 20)
      .map((row) => `  (${row.map(sqlValue).join(", ")})`)
      .join(",\n");
    statements.push(
      `INSERT INTO assignments (employee_id, brand_process_id, role) VALUES\n${patchRows}\nON CONFLICT(employee_id, brand_process_id, role) DO NOTHING;`,
    );
  }
  statements.push(
    "UPDATE brand_processes SET active_from = '2027-01-30' WHERE id = 'bp-25-4';",
  );
  process.stdout.write(`${statements.join("\n\n")}\n`);
} else {
  process.stdout.write(`${inserts.join("\n\n")}\n`);
}
