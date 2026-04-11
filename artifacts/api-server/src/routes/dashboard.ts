import { Router } from "express";
import { db, employeesTable, payrollTable, attendanceTable } from "@workspace/db";
import { eq, and, sql } from "drizzle-orm";
import { GetAttendanceOverviewQueryParams } from "@workspace/api-zod";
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

router.get("/dashboard/summary", requireAuth, async (_req, res) => {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const todayStr = now.toISOString().slice(0, 10);

  const employees = await db.select().from(employeesTable);
  const totalEmployees = employees.length;
  const activeEmployees = employees.filter((e) => e.status === "active").length;

  const payrollRows = await db
    .select()
    .from(payrollTable)
    .where(and(eq(payrollTable.month, month), eq(payrollTable.year, year)));

  const totalPayrollThisMonth = payrollRows.reduce((sum, p) => sum + Number(p.netSalary), 0);
  const pendingPayroll = payrollRows.filter((p) => p.status === "pending").length;

  const todayAttendance = await db
    .select()
    .from(attendanceTable)
    .where(eq(attendanceTable.date, todayStr));

  const presentToday = todayAttendance.filter((a) => a.status === "present" || a.status === "half_day").length;
  const absentToday = todayAttendance.filter((a) => a.status === "absent").length;

  res.json({
    totalEmployees,
    activeEmployees,
    totalPayrollThisMonth: Math.round(totalPayrollThisMonth * 100) / 100,
    pendingPayroll,
    presentToday,
    absentToday,
  });
});

router.get("/dashboard/recent-payroll", requireAuth, async (_req, res) => {
  const rows = await db
    .select({ payroll: payrollTable, employee: employeesTable })
    .from(payrollTable)
    .innerJoin(employeesTable, eq(payrollTable.employeeId, employeesTable.id))
    .orderBy(sql`${payrollTable.year} desc, ${payrollTable.month} desc, ${payrollTable.id} desc`)
    .limit(10);

  res.json(
    rows.map(({ payroll, employee }) => ({
      id: payroll.id,
      employeeId: payroll.employeeId,
      employeeName: employee.name,
      department: employee.department,
      month: payroll.month,
      year: payroll.year,
      baseSalary: Number(payroll.baseSalary),
      daysWorked: payroll.daysWorked,
      totalDays: payroll.totalDays,
      grossSalary: Number(payroll.grossSalary),
      deductions: Number(payroll.deductions),
      netSalary: Number(payroll.netSalary),
      status: payroll.status,
      paidAt: payroll.paidAt ? payroll.paidAt.toISOString() : null,
    }))
  );
});

router.get("/dashboard/attendance-overview", requireAuth, async (req, res) => {
  const parse = GetAttendanceOverviewQueryParams.safeParse({
    month: req.query["month"] ? Number(req.query["month"]) : undefined,
    year: req.query["year"] ? Number(req.query["year"]) : undefined,
  });
  if (!parse.success) {
    res.status(400).json({ error: "Invalid query params" });
    return;
  }

  const now = new Date();
  const month = parse.data.month ?? now.getMonth() + 1;
  const year = parse.data.year ?? now.getFullYear();
  const startOfMonth = `${year}-${String(month).padStart(2, "0")}-01`;
  const endOfMonth = `${year}-${String(month).padStart(2, "0")}-${new Date(year, month, 0).getDate().toString().padStart(2, "0")}`;
  const totalDays = new Date(year, month, 0).getDate();

  const employees = await db.select().from(employeesTable).where(eq(employeesTable.status, "active"));
  const allAttendance = await db.select().from(attendanceTable);

  const overview = employees.map((emp) => {
    const empAtt = allAttendance.filter(
      (a) => a.employeeId === emp.id && a.date >= startOfMonth && a.date <= endOfMonth
    );
    const present = empAtt.filter((a) => a.status === "present").length;
    const absent = empAtt.filter((a) => a.status === "absent").length;
    const halfDay = empAtt.filter((a) => a.status === "half_day").length;
    const leave = empAtt.filter((a) => a.status === "leave").length;
    return {
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      present,
      absent,
      halfDay,
      leave,
      totalDays,
    };
  });

  res.json(overview);
});

export default router;
