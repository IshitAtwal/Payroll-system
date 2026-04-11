import { Router } from "express";
import { db, employeesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  CreateEmployeeBody,
  GetEmployeeParams,
  UpdateEmployeeBody,
  UpdateEmployeeParams,
  DeleteEmployeeParams,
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

function mapEmployee(e: typeof employeesTable.$inferSelect) {
  return {
    id: e.id,
    name: e.name,
    email: e.email,
    department: e.department,
    position: e.position,
    baseSalary: Number(e.baseSalary),
    allowance: Number(e.allowance ?? 0),
    joinDate: e.joinDate,
    status: e.status,
    phone: e.phone ?? null,
    bankAccount: e.bankAccount ?? null,
    taxId: e.taxId ?? null,
  };
}

router.get("/employees", requireAuth, async (_req, res) => {
  const employees = await db.select().from(employeesTable).orderBy(employeesTable.name);
  res.json(employees.map(mapEmployee));
});

router.post("/employees", requireAuth, async (req, res) => {
  const parse = CreateEmployeeBody.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const data = parse.data;
  const [emp] = await db.insert(employeesTable).values({
    name: data.name,
    email: data.email,
    department: data.department,
    position: data.position,
    baseSalary: String(data.baseSalary),
    allowance: String(data.allowance ?? 0),
    joinDate: data.joinDate,
    status: data.status ?? "active",
    phone: data.phone ?? null,
    bankAccount: data.bankAccount ?? null,
    taxId: data.taxId ?? null,
  }).returning();
  res.status(201).json(mapEmployee(emp!));
});

router.get("/employees/:id", requireAuth, async (req, res) => {
  const parse = GetEmployeeParams.safeParse({ id: Number(req.params["id"]) });
  if (!parse.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [emp] = await db.select().from(employeesTable).where(eq(employeesTable.id, parse.data.id));
  if (!emp) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }
  res.json(mapEmployee(emp));
});

router.put("/employees/:id", requireAuth, async (req, res) => {
  const parseParams = UpdateEmployeeParams.safeParse({ id: Number(req.params["id"]) });
  if (!parseParams.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parseBody = UpdateEmployeeBody.safeParse(req.body);
  if (!parseBody.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const data = parseBody.data;
  const updateData: Record<string, unknown> = {};
  if (data.name !== undefined) updateData["name"] = data.name;
  if (data.email !== undefined) updateData["email"] = data.email;
  if (data.department !== undefined) updateData["department"] = data.department;
  if (data.position !== undefined) updateData["position"] = data.position;
  if (data.baseSalary !== undefined) updateData["baseSalary"] = String(data.baseSalary);
  if (data.allowance !== undefined) updateData["allowance"] = String(data.allowance);
  if (data.joinDate !== undefined) updateData["joinDate"] = data.joinDate;
  if (data.status !== undefined) updateData["status"] = data.status;
  if (data.phone !== undefined) updateData["phone"] = data.phone;
  if (data.bankAccount !== undefined) updateData["bankAccount"] = data.bankAccount;
  if (data.taxId !== undefined) updateData["taxId"] = data.taxId;

  const [emp] = await db.update(employeesTable).set(updateData).where(eq(employeesTable.id, parseParams.data.id)).returning();
  if (!emp) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }
  res.json(mapEmployee(emp));
});

router.delete("/employees/:id", requireAuth, async (req, res) => {
  const parse = DeleteEmployeeParams.safeParse({ id: Number(req.params["id"]) });
  if (!parse.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  await db.delete(employeesTable).where(eq(employeesTable.id, parse.data.id));
  res.json({ success: true, message: "Employee deleted" });
});

export default router;
