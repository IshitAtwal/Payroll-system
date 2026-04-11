import { Router } from "express";
import { db, payrollTable, employeesTable, attendanceTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import {
  ListPayrollQueryParams,
  GeneratePayrollBody,
  GetPayrollParams,
  UpdatePayrollParams,
  UpdatePayrollBody,
} from "@workspace/api-zod";
import { getSession } from "./auth";

const router = Router();

function requireAuth(req: any, res: any, next: any) {
  const session = getSession(req);
  if (!session.userId) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  next();
}

function mapPayroll(
  row: typeof payrollTable.$inferSelect,
  employeeName: string,
  department: string
) {
  return {
    id: row.id,
    employeeId: row.employeeId,
    employeeName,
    department,
    month: row.month,
    year: row.year,
    baseSalary: Number(row.baseSalary),
    allowance: Number(row.allowance ?? 0),
    bonus: Number(row.bonus ?? 0),
    bonusType: row.bonusType ?? null,
    daysWorked: row.daysWorked,
    totalDays: row.totalDays,
    grossSalary: Number(row.grossSalary),
    taxDeduction: Number(row.taxDeduction ?? 0),
    pfDeduction: Number(row.pfDeduction ?? 0),
    healthDeduction: Number(row.healthDeduction ?? 0),
    leaveDeduction: Number(row.leaveDeduction ?? 0),
    deductions: Number(row.deductions),
    netSalary: Number(row.netSalary),
    status: row.status,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
  };
}

function getWorkingDaysInMonth(month: number, year: number): number {
  const daysInMonth = new Date(year, month, 0).getDate();
  let workingDays = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const day = new Date(year, month - 1, d).getDay();
    if (day !== 0 && day !== 6) workingDays++;
  }
  return workingDays;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * Progressive income tax on monthly gross salary (annualized brackets):
 *   Annual ≤ $20,000  → 10%
 *   Annual $20,001–$50,000 → 20%
 *   Annual > $50,000   → 30%
 */
function calculateIncomeTax(monthlyGross: number): number {
  const annual = monthlyGross * 12;
  let annualTax = 0;
  if (annual <= 20000) {
    annualTax = annual * 0.10;
  } else if (annual <= 50000) {
    annualTax = 20000 * 0.10 + (annual - 20000) * 0.20;
  } else {
    annualTax = 20000 * 0.10 + 30000 * 0.20 + (annual - 50000) * 0.30;
  }
  return round2(annualTax / 12);
}

router.get("/payroll", requireAuth, async (req, res) => {
  const parse = ListPayrollQueryParams.safeParse({
    month: req.query["month"] ? Number(req.query["month"]) : undefined,
    year: req.query["year"] ? Number(req.query["year"]) : undefined,
  });
  if (!parse.success) {
    res.status(400).json({ error: "Invalid query params" });
    return;
  }

  const conditions = [];
  if (parse.data.month) conditions.push(eq(payrollTable.month, parse.data.month));
  if (parse.data.year) conditions.push(eq(payrollTable.year, parse.data.year));

  const rows = await db
    .select({ payroll: payrollTable, employee: employeesTable })
    .from(payrollTable)
    .innerJoin(employeesTable, eq(payrollTable.employeeId, employeesTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(payrollTable.year, payrollTable.month);

  res.json(rows.map(({ payroll, employee }) => mapPayroll(payroll, employee.name, employee.department)));
});

router.post("/payroll", requireAuth, async (req, res) => {
  const parse = GeneratePayrollBody.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { month, year } = parse.data;

  const employees = await db
    .select()
    .from(employeesTable)
    .where(eq(employeesTable.status, "active"));

  const totalDays = getWorkingDaysInMonth(month, year);
  const generated = [];

  for (const emp of employees) {
    const existing = await db
      .select()
      .from(payrollTable)
      .where(and(eq(payrollTable.employeeId, emp.id), eq(payrollTable.month, month), eq(payrollTable.year, year)));

    if (existing.length > 0) continue;

    const startOfMonth = `${year}-${String(month).padStart(2, "0")}-01`;
    const endOfMonth = `${year}-${String(month).padStart(2, "0")}-${new Date(year, month, 0).getDate().toString().padStart(2, "0")}`;

    const attendanceRows = await db
      .select()
      .from(attendanceTable)
      .where(eq(attendanceTable.employeeId, emp.id));

    const monthAttendance = attendanceRows.filter((a) => a.date >= startOfMonth && a.date <= endOfMonth);

    let daysWorked = 0;
    let absentDays = 0;
    let leaveDays = 0;
    for (const a of monthAttendance) {
      if (a.status === "present") daysWorked += 1;
      else if (a.status === "half_day") daysWorked += 0.5;
      else if (a.status === "absent") absentDays += 1;
      else if (a.status === "leave") leaveDays += 1;
    }

    const baseSalary = Number(emp.baseSalary);
    const allowance = Number(emp.allowance ?? 0);
    const perDay = totalDays > 0 ? baseSalary / totalDays : 0;

    const earnedBaseSalary = round2(perDay * daysWorked);
    const grossSalary = round2(earnedBaseSalary + allowance);

    const leaveDeduction = round2(perDay * absentDays);
    const pfDeduction = round2(grossSalary * 0.05);
    const healthDeduction = round2(grossSalary * 0.015);
    const taxDeduction = calculateIncomeTax(grossSalary);
    const totalDeductions = round2(leaveDeduction + pfDeduction + healthDeduction + taxDeduction);
    const netSalary = round2(grossSalary - totalDeductions);

    const [row] = await db.insert(payrollTable).values({
      employeeId: emp.id,
      month,
      year,
      baseSalary: String(baseSalary),
      allowance: String(allowance),
      bonus: "0",
      bonusType: null,
      daysWorked: Math.round(daysWorked),
      totalDays,
      grossSalary: String(grossSalary),
      taxDeduction: String(taxDeduction),
      pfDeduction: String(pfDeduction),
      healthDeduction: String(healthDeduction),
      leaveDeduction: String(leaveDeduction),
      deductions: String(totalDeductions),
      netSalary: String(netSalary),
      status: "pending",
    }).returning();

    generated.push(mapPayroll(row!, emp.name, emp.department));
  }

  res.status(201).json(generated);
});

router.get("/payroll/:id", requireAuth, async (req, res) => {
  const parse = GetPayrollParams.safeParse({ id: Number(req.params["id"]) });
  if (!parse.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [row] = await db
    .select({ payroll: payrollTable, employee: employeesTable })
    .from(payrollTable)
    .innerJoin(employeesTable, eq(payrollTable.employeeId, employeesTable.id))
    .where(eq(payrollTable.id, parse.data.id));

  if (!row) {
    res.status(404).json({ error: "Payroll record not found" });
    return;
  }

  const { payroll, employee } = row;
  const { month, year } = payroll;
  const startOfMonth = `${year}-${String(month).padStart(2, "0")}-01`;
  const endOfMonth = `${year}-${String(month).padStart(2, "0")}-${new Date(year, month, 0).getDate().toString().padStart(2, "0")}`;

  const attendanceRows = await db
    .select()
    .from(attendanceTable)
    .where(eq(attendanceTable.employeeId, employee.id));

  const monthAttendance = attendanceRows.filter((a) => a.date >= startOfMonth && a.date <= endOfMonth);

  const breakdown = { present: 0, absent: 0, halfDay: 0, leave: 0 };
  for (const a of monthAttendance) {
    if (a.status === "present") breakdown.present++;
    else if (a.status === "absent") breakdown.absent++;
    else if (a.status === "half_day") breakdown.halfDay++;
    else if (a.status === "leave") breakdown.leave++;
  }

  res.json({
    ...mapPayroll(payroll, employee.name, employee.department),
    attendanceBreakdown: breakdown,
    employeePhone: employee.phone ?? null,
    employeeBankAccount: employee.bankAccount ?? null,
    employeeTaxId: employee.taxId ?? null,
  });
});

router.put("/payroll/:id", requireAuth, async (req, res) => {
  const parseParams = UpdatePayrollParams.safeParse({ id: Number(req.params["id"]) });
  if (!parseParams.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parseBody = UpdatePayrollBody.safeParse(req.body);
  if (!parseBody.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const data = parseBody.data;
  const updateData: Record<string, unknown> = {};

  if (data.status !== undefined) {
    updateData["status"] = data.status;
    if (data.status === "paid") {
      updateData["paidAt"] = new Date();
    }
  }

  if (data.bonus !== undefined || data.bonusType !== undefined) {
    const [existing] = await db.select().from(payrollTable).where(eq(payrollTable.id, parseParams.data.id));
    if (existing) {
      const newBonus = data.bonus !== undefined ? data.bonus : Number(existing.bonus ?? 0);
      const newBonusType = data.bonusType !== undefined ? data.bonusType : existing.bonusType;
      updateData["bonus"] = String(newBonus);
      if (newBonusType !== undefined) updateData["bonusType"] = newBonusType;

      const grossSalary = Number(existing.grossSalary);
      const leaveDeduction = Number(existing.leaveDeduction ?? 0);
      const pfDeduction = Number(existing.pfDeduction ?? 0);
      const healthDeduction = Number(existing.healthDeduction ?? 0);
      const taxDeduction = Number(existing.taxDeduction ?? 0);
      const totalDeductions = round2(leaveDeduction + pfDeduction + healthDeduction + taxDeduction);
      updateData["deductions"] = String(totalDeductions);
      updateData["netSalary"] = String(round2(grossSalary + newBonus - totalDeductions));
    }
  }

  const [row] = await db.update(payrollTable).set(updateData).where(eq(payrollTable.id, parseParams.data.id)).returning();
  if (!row) {
    res.status(404).json({ error: "Payroll record not found" });
    return;
  }
  const [emp] = await db.select().from(employeesTable).where(eq(employeesTable.id, row.employeeId));
  res.json(mapPayroll(row, emp?.name ?? "", emp?.department ?? ""));
});

export default router;
