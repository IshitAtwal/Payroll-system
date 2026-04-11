import { Router } from "express";
import { db, payrollTable, employeesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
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

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

router.get("/reports/monthly", requireAuth, async (req, res) => {
  const month = Number(req.query["month"]);
  const year = Number(req.query["year"]);
  if (!month || !year) {
    res.status(400).json({ error: "month and year are required" });
    return;
  }

  const rows = await db
    .select({ payroll: payrollTable })
    .from(payrollTable)
    .where(and(eq(payrollTable.month, month), eq(payrollTable.year, year)));

  const payrolls = rows.map((r) => r.payroll);

  const report = {
    month,
    year,
    totalEmployeesPaid: payrolls.length,
    totalGrossSalary: round2(payrolls.reduce((s, p) => s + Number(p.grossSalary), 0)),
    totalAllowances: round2(payrolls.reduce((s, p) => s + Number(p.allowance ?? 0), 0)),
    totalBonus: round2(payrolls.reduce((s, p) => s + Number(p.bonus ?? 0), 0)),
    totalTaxDeduction: round2(payrolls.reduce((s, p) => s + Number(p.taxDeduction ?? 0), 0)),
    totalPfDeduction: round2(payrolls.reduce((s, p) => s + Number(p.pfDeduction ?? 0), 0)),
    totalHealthDeduction: round2(payrolls.reduce((s, p) => s + Number(p.healthDeduction ?? 0), 0)),
    totalLeaveDeduction: round2(payrolls.reduce((s, p) => s + Number(p.leaveDeduction ?? 0), 0)),
    totalDeductions: round2(payrolls.reduce((s, p) => s + Number(p.deductions), 0)),
    totalNetSalary: round2(payrolls.reduce((s, p) => s + Number(p.netSalary), 0)),
    avgNetSalary: payrolls.length > 0 ? round2(payrolls.reduce((s, p) => s + Number(p.netSalary), 0) / payrolls.length) : 0,
    paidCount: payrolls.filter((p) => p.status === "paid").length,
    pendingCount: payrolls.filter((p) => p.status === "pending").length,
  };

  res.json(report);
});

router.get("/reports/department", requireAuth, async (req, res) => {
  const month = Number(req.query["month"]);
  const year = Number(req.query["year"]);
  if (!month || !year) {
    res.status(400).json({ error: "month and year are required" });
    return;
  }

  const rows = await db
    .select({ payroll: payrollTable, employee: employeesTable })
    .from(payrollTable)
    .innerJoin(employeesTable, eq(payrollTable.employeeId, employeesTable.id))
    .where(and(eq(payrollTable.month, month), eq(payrollTable.year, year)));

  const byDept: Record<string, {
    department: string;
    employeeCount: number;
    totalGrossSalary: number;
    totalNetSalary: number;
    totalBonus: number;
    totalTaxDeduction: number;
  }> = {};

  for (const { payroll, employee } of rows) {
    const dept = employee.department;
    if (!byDept[dept]) {
      byDept[dept] = {
        department: dept,
        employeeCount: 0,
        totalGrossSalary: 0,
        totalNetSalary: 0,
        totalBonus: 0,
        totalTaxDeduction: 0,
      };
    }
    byDept[dept].employeeCount++;
    byDept[dept].totalGrossSalary += Number(payroll.grossSalary);
    byDept[dept].totalNetSalary += Number(payroll.netSalary);
    byDept[dept].totalBonus += Number(payroll.bonus ?? 0);
    byDept[dept].totalTaxDeduction += Number(payroll.taxDeduction ?? 0);
  }

  const result = Object.values(byDept).map((d) => ({
    ...d,
    totalGrossSalary: round2(d.totalGrossSalary),
    totalNetSalary: round2(d.totalNetSalary),
    totalBonus: round2(d.totalBonus),
    totalTaxDeduction: round2(d.totalTaxDeduction),
    avgNetSalary: d.employeeCount > 0 ? round2(d.totalNetSalary / d.employeeCount) : 0,
  }));

  res.json(result.sort((a, b) => b.totalNetSalary - a.totalNetSalary));
});

router.get("/reports/yearly", requireAuth, async (req, res) => {
  const year = Number(req.query["year"]);
  if (!year) {
    res.status(400).json({ error: "year is required" });
    return;
  }

  const rows = await db
    .select({ payroll: payrollTable })
    .from(payrollTable)
    .where(eq(payrollTable.year, year));

  const byMonth: Record<number, {
    month: number;
    year: number;
    totalNetSalary: number;
    totalEmployeesPaid: number;
    totalTaxDeduction: number;
    totalBonus: number;
  }> = {};

  for (const { payroll } of rows) {
    const m = payroll.month;
    if (!byMonth[m]) {
      byMonth[m] = {
        month: m,
        year,
        totalNetSalary: 0,
        totalEmployeesPaid: 0,
        totalTaxDeduction: 0,
        totalBonus: 0,
      };
    }
    byMonth[m].totalNetSalary += Number(payroll.netSalary);
    byMonth[m].totalEmployeesPaid++;
    byMonth[m].totalTaxDeduction += Number(payroll.taxDeduction ?? 0);
    byMonth[m].totalBonus += Number(payroll.bonus ?? 0);
  }

  const result = Object.values(byMonth)
    .map((m) => ({
      ...m,
      totalNetSalary: round2(m.totalNetSalary),
      totalTaxDeduction: round2(m.totalTaxDeduction),
      totalBonus: round2(m.totalBonus),
    }))
    .sort((a, b) => a.month - b.month);

  res.json(result);
});

export default router;
