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
    daysWorked: row.daysWorked,
    totalDays: row.totalDays,
    grossSalary: Number(row.grossSalary),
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
    .select({
      payroll: payrollTable,
      employee: employeesTable,
    })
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
      .where(and(eq(attendanceTable.employeeId, emp.id)));

    const monthAttendance = attendanceRows.filter((a) => {
      const d = a.date;
      return d >= startOfMonth && d <= endOfMonth;
    });

    let daysWorked = 0;
    for (const a of monthAttendance) {
      if (a.status === "present") daysWorked += 1;
      else if (a.status === "half_day") daysWorked += 0.5;
    }

    const baseSalary = Number(emp.baseSalary);
    const perDay = totalDays > 0 ? baseSalary / totalDays : 0;
    const grossSalary = Math.round(perDay * daysWorked * 100) / 100;
    const deductions = Math.round(grossSalary * 0.1 * 100) / 100;
    const netSalary = Math.round((grossSalary - deductions) * 100) / 100;

    const [row] = await db.insert(payrollTable).values({
      employeeId: emp.id,
      month,
      year,
      baseSalary: String(baseSalary),
      daysWorked: Math.floor(daysWorked),
      totalDays,
      grossSalary: String(grossSalary),
      deductions: String(deductions),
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
  if (data.deductions !== undefined) {
    const existing = await db.select().from(payrollTable).where(eq(payrollTable.id, parseParams.data.id));
    if (existing[0]) {
      updateData["deductions"] = String(data.deductions);
      const gross = Number(existing[0].grossSalary);
      updateData["netSalary"] = String(Math.round((gross - data.deductions) * 100) / 100);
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
