import type {
  BrandProcess,
  CalendarRule,
  Holiday,
  Weekday,
} from "./types";

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function weekday(date: string): Weekday {
  return WEEKDAYS[new Date(`${date}T00:00:00.000Z`).getUTCDay()];
}

export function monthDates(month: string): string[] {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  if (
    !/^\d{4}-\d{2}$/.test(month) ||
    !Number.isInteger(year) ||
    monthNumber < 1 ||
    monthNumber > 12
  ) {
    throw new Error("Month must use YYYY-MM format.");
  }
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return Array.from({ length: days }, (_, index) =>
    `${month}-${String(index + 1).padStart(2, "0")}`,
  );
}

export function operates(
  process: BrandProcess,
  date: string,
  holidays: Holiday[],
): boolean {
  if (process.activeFrom && date < process.activeFrom) return false;
  if (process.activeTo && date > process.activeTo) return false;
  const isHoliday = holidays.some((holiday) => holiday.date === date);
  const isSunday = weekday(date) === "sun";
  const rule: CalendarRule = process.calendar;
  if (rule === "EXCEPT_HOLIDAYS" && isHoliday) return false;
  if (rule === "EXCEPT_SUNDAYS_AND_HOLIDAYS" && (isHoliday || isSunday)) {
    return false;
  }
  return true;
}

export function minimumForDate(process: BrandProcess, date: string): number {
  return process.weekdayOverrides[weekday(date)] ?? process.minimumStaff;
}

export function overlaps(a: { start: number; end: number }, b: {
  start: number;
  end: number;
}): boolean {
  return a.start < b.end && b.start < a.end;
}

export function weekKey(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  const day = value.getUTCDay();
  value.setUTCDate(value.getUTCDate() - ((day + 6) % 7));
  return value.toISOString().slice(0, 10);
}
