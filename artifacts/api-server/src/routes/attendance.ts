import { Router } from "express";
import { db, attendanceTable, employeesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import {
  ListAttendanceQueryParams,
  CreateAttendanceBody,
  UpdateAttendanceParams,
  UpdateAttendanceBody,
  DeleteAttendanceParams,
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

router.get("/attendance", requireAuth, async (req, res) => {
  const parse = ListAttendanceQueryParams.safeParse({
    employeeId: req.query["employeeId"] ? Number(req.query["employeeId"]) : undefined,
    month: req.query["month"] ? Number(req.query["month"]) : undefined,
    year: req.query["year"] ? Number(req.query["year"]) : undefined,
  });
  if (!parse.success) {
    res.status(400).json({ error: "Invalid query params" });
    return;
  }

  const conditions = [];
  if (parse.data.employeeId) {
    conditions.push(eq(attendanceTable.employeeId, parse.data.employeeId));
  }

  const rows = await db
    .select({
      id: attendanceTable.id,
      employeeId: attendanceTable.employeeId,
      employeeName: employeesTable.name,
      date: attendanceTable.date,
      status: attendanceTable.status,
      checkIn: attendanceTable.checkIn,
      checkOut: attendanceTable.checkOut,
      hoursWorked: attendanceTable.hoursWorked,
      notes: attendanceTable.notes,
    })
    .from(attendanceTable)
    .innerJoin(employeesTable, eq(attendanceTable.employeeId, employeesTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(attendanceTable.date);

  const { month, year } = parse.data;
  const filtered = rows.filter((r) => {
    if (!r.date) return true;
    const d = new Date(r.date);
    if (month !== undefined && d.getMonth() + 1 !== month) return false;
    if (year !== undefined && d.getFullYear() !== year) return false;
    return true;
  });

  res.json(
    filtered.map((r) => ({
      ...r,
      hoursWorked: r.hoursWorked !== null ? Number(r.hoursWorked) : null,
    }))
  );
});

router.post("/attendance", requireAuth, async (req, res) => {
  const parse = CreateAttendanceBody.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const data = parse.data;
  const [row] = await db.insert(attendanceTable).values({
    employeeId: data.employeeId,
    date: data.date,
    status: data.status,
    checkIn: data.checkIn ?? null,
    checkOut: data.checkOut ?? null,
    hoursWorked: data.hoursWorked !== undefined && data.hoursWorked !== null ? String(data.hoursWorked) : null,
    notes: data.notes ?? null,
  }).returning();

  const [emp] = await db.select().from(employeesTable).where(eq(employeesTable.id, row!.employeeId));
  res.status(201).json({
    ...row,
    employeeName: emp?.name ?? "",
    hoursWorked: row!.hoursWorked !== null ? Number(row!.hoursWorked) : null,
  });
});

router.put("/attendance/:id", requireAuth, async (req, res) => {
  const parseParams = UpdateAttendanceParams.safeParse({ id: Number(req.params["id"]) });
  if (!parseParams.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parseBody = UpdateAttendanceBody.safeParse(req.body);
  if (!parseBody.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const data = parseBody.data;
  const updateData: Record<string, unknown> = {};
  if (data.status !== undefined) updateData["status"] = data.status;
  if (data.checkIn !== undefined) updateData["checkIn"] = data.checkIn;
  if (data.checkOut !== undefined) updateData["checkOut"] = data.checkOut;
  if (data.hoursWorked !== undefined) updateData["hoursWorked"] = data.hoursWorked !== null ? String(data.hoursWorked) : null;
  if (data.notes !== undefined) updateData["notes"] = data.notes;

  const [row] = await db.update(attendanceTable).set(updateData).where(eq(attendanceTable.id, parseParams.data.id)).returning();
  if (!row) {
    res.status(404).json({ error: "Attendance record not found" });
    return;
  }
  const [emp] = await db.select().from(employeesTable).where(eq(employeesTable.id, row.employeeId));
  res.json({
    ...row,
    employeeName: emp?.name ?? "",
    hoursWorked: row.hoursWorked !== null ? Number(row.hoursWorked) : null,
  });
});

router.delete("/attendance/:id", requireAuth, async (req, res) => {
  const parse = DeleteAttendanceParams.safeParse({ id: Number(req.params["id"]) });
  if (!parse.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  await db.delete(attendanceTable).where(eq(attendanceTable.id, parse.data.id));
  res.json({ success: true, message: "Attendance record deleted" });
});

export default router;
