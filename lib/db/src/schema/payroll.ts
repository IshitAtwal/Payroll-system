import { pgTable, serial, integer, numeric, timestamp, text, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { employeesTable } from "./employees";

export const payrollStatusEnum = pgEnum("payroll_status", ["pending", "paid"]);

export const payrollTable = pgTable("payroll", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => employeesTable.id, { onDelete: "cascade" }),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  baseSalary: numeric("base_salary", { precision: 12, scale: 2 }).notNull(),
  allowance: numeric("allowance", { precision: 12, scale: 2 }).notNull().default("0"),
  bonus: numeric("bonus", { precision: 12, scale: 2 }).notNull().default("0"),
  bonusType: text("bonus_type"),
  daysWorked: integer("days_worked").notNull().default(0),
  totalDays: integer("total_days").notNull().default(0),
  grossSalary: numeric("gross_salary", { precision: 12, scale: 2 }).notNull(),
  taxDeduction: numeric("tax_deduction", { precision: 12, scale: 2 }).notNull().default("0"),
  pfDeduction: numeric("pf_deduction", { precision: 12, scale: 2 }).notNull().default("0"),
  healthDeduction: numeric("health_deduction", { precision: 12, scale: 2 }).notNull().default("0"),
  leaveDeduction: numeric("leave_deduction", { precision: 12, scale: 2 }).notNull().default("0"),
  deductions: numeric("deductions", { precision: 12, scale: 2 }).notNull().default("0"),
  netSalary: numeric("net_salary", { precision: 12, scale: 2 }).notNull(),
  status: payrollStatusEnum("status").notNull().default("pending"),
  paidAt: timestamp("paid_at"),
});

export const insertPayrollSchema = createInsertSchema(payrollTable).omit({ id: true });
export type InsertPayroll = z.infer<typeof insertPayrollSchema>;
export type Payroll = typeof payrollTable.$inferSelect;
