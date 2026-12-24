const processNames = ["Customer Support", "Abandoned Cart", "Retention", "NDR"];
const calendars = [
  "ALL_DAYS",
  "EXCEPT_HOLIDAYS",
  "EXCEPT_SUNDAYS_AND_HOLIDAYS",
];
const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const inserts = [];

function valueSql(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replaceAll("'", "''")}'`;
}

function insertMany(table, columns, rows) {
  const maxRows = Math.max(1, Math.floor(90 / columns.length));
  for (let offset = 0; offset < rows.length; offset += maxRows) {
    const chunk = rows.slice(offset, offset + maxRows);
    if (chunk.length === 0) continue;
    inserts.push(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES\n${chunk
        .map((row) => `  (${row.map(valueSql).join(", ")})`)
        .join(",\n")};`,
    );
  }
}

const podRows = Array.from({ length: 4 }, (_, index) => [
  `pod-${String(index + 1).padStart(2, "0")}`,
  `Operations Pod ${index + 1}`,
]);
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

const processEmployees = new Map();
function ownersFor(brandNumber, processIndex) {
  if (brandNumber <= 20) return [brandNumber];
  if (brandNumber === 21) return processIndex === 2 ? [21, 22] : [21 + processIndex];
  return [21 + (brandNumber - 22) * 2 + processIndex];
}

const brandProcessRows = [];
const primaryRows = [];
for (let brandNumber = 1; brandNumber <= 25; brandNumber += 1) {
  const processCount = brandNumber === 21 ? 3 : 2;
  for (let processIndex = 0; processIndex < processCount; processIndex += 1) {
    const processId = `bp-${String(brandNumber).padStart(2, "0")}-${processIndex + 1}`;
    const owners = ownersFor(brandNumber, processIndex);
    processEmployees.set(processId, owners);
    for (const employeeNumber of owners) {
      primaryRows.push([
        `emp-${String(employeeNumber).padStart(2, "0")}`,
        processId,
        "primary",
      ]);
    }

    const shiftIndex = processIndex % 2;
    const shiftStart = shiftIndex === 0 ? 360 : 840;
    const deliberateGap = brandNumber === 25 && processIndex === 1;
    const allDays =
      (brandNumber === 1 && processIndex === 0) ||
      (brandNumber === 21 && processIndex === 1) ||
      deliberateGap;
    brandProcessRows.push([
      processId,
      `brand-${String(brandNumber).padStart(2, "0")}`,
      `process-${processIndex + 1}`,
      allDays
        ? "ALL_DAYS"
        : calendars[(brandNumber + processIndex) % calendars.length],
      deliberateGap ? 2 : 1,
      1,
      shiftStart,
      shiftStart + 480,
      deliberateGap ? "2027-01-30" : null,
      deliberateGap ? "2027-01-31" : null,
    ]);
  }
}

const backupRows = [];
const backupLoad = new Map(employeeRows.map((row) => [row[0], 0]));
for (const process of brandProcessRows) {
  const processId = String(process[0]);
  const brandNumber = Number(processId.slice(3, 5));
  const processIndex = Number(processId.slice(-1)) - 1;
  const owners = new Set(processEmployees.get(processId));
  const oppositeShiftEmployees = [];
  for (let index = 0; index < 10; index += 1) {
    const ownerIndex = index % 2;
    const employeeNumber = 21 + index;
    if (ownerIndex !== processIndex % 2) {
      oppositeShiftEmployees.push(`emp-${String(employeeNumber).padStart(2, "0")}`);
    }
  }
  const orderedOppositeShiftEmployees = oppositeShiftEmployees
    .filter((employeeId) => !owners.has(Number(employeeId.slice(4))))
    .sort(
      (a, b) =>
        (backupLoad.get(a) ?? 0) - (backupLoad.get(b) ?? 0) ||
        a.localeCompare(b),
    );
  const candidates = [
    "emp-31",
    "emp-32",
    ...orderedOppositeShiftEmployees,
  ].filter((employeeId) => !owners.has(Number(employeeId.slice(4))));
  const backupCount = deliberateBackupCount(brandNumber, processIndex);
  for (const employeeId of candidates.slice(0, backupCount)) {
    backupRows.push([employeeId, processId, "backup"]);
    backupLoad.set(employeeId, (backupLoad.get(employeeId) ?? 0) + 1);
  }
}

function deliberateBackupCount(brandNumber, processIndex) {
  return brandNumber === 25 && processIndex === 1 ? 2 : 3;
}

function resetStatements() {
  return [
    "DELETE FROM roster_entry_processes;",
    "DELETE FROM roster_entries;",
    "DELETE FROM roster_versions;",
    "DELETE FROM rosters;",
    "DELETE FROM comp_off_ledger;",
    "DELETE FROM leaves;",
    "DELETE FROM assignments;",
    "DELETE FROM weekday_minimums;",
    "DELETE FROM brand_processes;",
    "DELETE FROM audit_log;",
    "DELETE FROM notifications;",
    "DELETE FROM users;",
    "DELETE FROM employees;",
    "DELETE FROM brands;",
    "DELETE FROM processes;",
    "DELETE FROM holidays;",
    "DELETE FROM pods;",
  ];
}

function seedStatements() {
  inserts.length = 0;
  insertMany("pods", ["id", "name"], podRows);
  insertMany(
    "employees",
    [
      "id", "name", "email", "pod_id", "preferred_weekly_off",
      "max_consecutive_days", "daily_capacity", "active",
    ],
    employeeRows,
  );
  insertMany(
    "users",
    ["id", "username", "display_name", "role", "employee_id", "pod_id", "active"],
    [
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
    ],
  );
  insertMany(
    "brands",
    ["id", "name", "active"],
    Array.from({ length: 25 }, (_, index) => [
      `brand-${String(index + 1).padStart(2, "0")}`,
      `Brand ${String(index + 1).padStart(2, "0")}`,
      true,
    ]),
  );
  insertMany(
    "processes",
    ["id", "name"],
    processNames.map((name, index) => [`process-${index + 1}`, name]),
  );
  insertMany(
    "brand_processes",
    [
      "id", "brand_id", "process_id", "operating_calendar", "minimum_staff",
      "workload_units", "shift_start", "shift_end", "active_from", "active_to",
    ],
    brandProcessRows,
  );
  insertMany(
    "assignments",
    ["employee_id", "brand_process_id", "role"],
    [...primaryRows, ...backupRows],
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
      "id", "employee_id", "start_date", "end_date", "kind", "status",
      "reason", "created_by",
    ],
    [
      [
        "leave-priya-demo", "emp-01", "2027-01-12", "2027-01-14",
        "planned", "pending", "Planned family leave (demo approval workflow)",
        "user-manager",
      ],
      [
        "leave-employee-02", "emp-02", "2027-01-20", "2027-01-21",
        "planned", "approved", "Approved personal leave", "user-manager",
      ],
    ],
  );
  insertMany("rosters", ["id", "month", "version", "status"], [
    ["roster-2027-01", "2027-01", 1, "draft"],
  ]);
  const deliberateProcessId = "bp-25-2";
  const deliberateOwners = processEmployees.get(deliberateProcessId) ?? [];
  const deliberateBackups = backupRows
    .filter((row) => row[1] === deliberateProcessId)
    .map((row) => Number(String(row[0]).slice(4)));
  const deliberateStaff = [...new Set([...deliberateOwners, ...deliberateBackups])];
  const lockedRows = [];
  for (const [date, available] of [
    ["2027-01-30", deliberateBackups[0]],
    ["2027-01-31", deliberateBackups[1]],
  ]) {
    for (const employeeNumber of deliberateStaff) {
      if (employeeNumber === available) continue;
      lockedRows.push([
        `demo-lock-${String(employeeNumber).padStart(2, "0")}-${date.slice(-2)}`,
        "roster-2027-01",
        `emp-${String(employeeNumber).padStart(2, "0")}`,
        date,
        "off",
        true,
        false,
      ]);
    }
  }
  insertMany(
    "roster_entries",
    [
      "id", "roster_id", "employee_id", "date", "status", "locked",
      "comp_off_earned",
    ],
    lockedRows,
  );
  return inserts;
}

const statements = process.argv.includes("--reset")
  ? [...resetStatements(), ...seedStatements()]
  : seedStatements();
process.stdout.write(`${statements.join("\n\n")}\n`);
