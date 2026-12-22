import { z } from "zod";

export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must use YYYY-MM format.");

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(256),
});

export const saveRosterSchema = z.object({
  version: z.number().int().nonnegative(),
  entries: z
    .array(
      z.object({
        employeeId: z.string().min(1).max(80),
        date: z.string().date(),
        status: z.enum(["work", "off", "leave", "unassigned"]),
        processIds: z.array(z.string().min(1).max(80)).max(30),
        locked: z.boolean(),
        compOffEarned: z.boolean().default(false),
      }),
    )
    .max(1200),
});

export const manualEntrySchema = z.object({
  version: z.number().int().positive(),
  status: z.enum(["work", "off", "leave", "unassigned"]),
  processIds: z.array(z.string().min(1).max(80)).max(30),
  locked: z.boolean().optional(),
});

export const publishSchema = z.object({
  version: z.number().int().positive(),
  overrideReason: z.string().trim().max(2000).optional(),
});

export const repairSchema = z.object({
  version: z.number().int().positive(),
  date: z.string().date(),
  processId: z.string().min(1).max(80),
  employeeId: z.string().min(1).max(80),
});

export const reopenSchema = z.object({
  version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(2000),
});

export function idParamSchema(...keys: string[]) {
  return z.object(
    Object.fromEntries(keys.map((key) => [key, z.string().min(1).max(100)])),
  );
}

export const dateParamSchema = z.object({
  month: monthSchema,
  employeeId: z.string().min(1).max(100),
  date: z.string().date(),
});

export const notificationParamSchema = z.object({
  id: z.string().min(1).max(100),
});
