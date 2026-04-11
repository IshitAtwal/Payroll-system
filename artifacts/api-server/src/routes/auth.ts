import { Router } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { LoginBody } from "@workspace/api-zod";

const router = Router();

function getSession(req: any): { userId?: number } {
  return (req.signedCookies?.["session"]
    ? JSON.parse(req.signedCookies["session"])
    : {}) as { userId?: number };
}

function setSession(res: any, data: { userId: number }) {
  res.cookie("session", JSON.stringify(data), {
    signed: true,
    httpOnly: true,
    maxAge: 1000 * 60 * 60 * 24 * 7,
    sameSite: "lax",
  });
}

function clearSession(res: any) {
  res.clearCookie("session");
}

export { getSession };

router.post("/auth/login", async (req, res) => {
  const parse = LoginBody.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { username, password } = parse.data;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.username, username));
  if (!user || user.password !== password) {
    res.status(401).json({ error: "Invalid username or password" });
    return;
  }
  setSession(res, { userId: user.id });
  res.json({ id: user.id, username: user.username, name: user.name, role: user.role });
});

router.post("/auth/logout", (_req, res) => {
  clearSession(res);
  res.json({ success: true, message: "Logged out successfully" });
});

router.get("/auth/me", async (req, res) => {
  const session = getSession(req);
  if (!session.userId) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, session.userId));
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  res.json({ id: user.id, username: user.username, name: user.name, role: user.role });
});

export default router;
