from __future__ import annotations

import os
import sys
from datetime import date, datetime
from functools import wraps
from pathlib import Path
from typing import Any

import pymysql.err

from flask import Flask, Response, g, jsonify, request, send_from_directory, session
from flask_cors import CORS

from db import get_connection, init_db
from mappers import map_attendance, map_employee, map_payroll
from payroll_logic import compute_payroll, derive_hours_worked, get_month_range, round2


BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = (BASE_DIR.parent / "auto-payroll").resolve()

app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")
app.config["SECRET_KEY"] = os.environ.get("PAYROLL_SECRET_KEY", "payroll-dev-secret")
CORS(
    app,
    supports_credentials=True,
    resources={
        r"/api/*": {
            "origins": [
                r"http://127\.0\.0\.1:\d+",
                r"http://localhost:\d+",
            ]
        }
    },
)


def error_response(message: str, status_code: int = 400):
    return jsonify({"error": message}), status_code


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user_id = session.get("user_id")
        if not user_id:
            return error_response("Not authenticated", 401)
        with get_connection() as conn:
            user = conn.execute(
                "select id, username, name, role, employee_id from users where id = ?",
                (int(user_id),),
            ).fetchone()
        if not user:
            session.pop("user_id", None)
            return error_response("Not authenticated", 401)
        g.current_user = {
            "id": int(user["id"]),
            "username": str(user["username"]),
            "name": str(user["name"]),
            "role": str(user["role"]),
            "employeeId": int(user["employee_id"]) if user["employee_id"] is not None else None,
        }
        return fn(*args, **kwargs)

    return wrapper


def current_user() -> dict[str, Any]:
    user = getattr(g, "current_user", None)
    if not isinstance(user, dict):
        return {}
    return user


def require_admin_role():
    if current_user().get("role") != "admin":
        return error_response("Forbidden", 403)
    return None


def require_staff_role():
    if current_user().get("role") != "staff":
        return error_response("Forbidden", 403)
    return None


def read_json() -> dict[str, Any]:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {}
    return data


def parse_int(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def parse_float(value: Any, default: float = 0.0) -> float:
    if value is None or value == "":
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def payroll_row_with_employee(conn: Any, payroll_id: int) -> dict[str, Any] | None:
    return conn.execute(
        """
        select p.*, e.name as employee_name, e.department
        from payroll p
        join employees e on e.id = p.employee_id
        where p.id = ?
        """,
        (payroll_id,),
    ).fetchone()


def attendance_rows_for_month(
    conn: Any, employee_id: int, month: int, year: int
) -> list[dict[str, Any]]:
    start_date, end_date = get_month_range(month, year)
    return conn.execute(
        """
        select *
        from attendance
        where employee_id = ? and date between ? and ?
        order by date asc
        """,
        (employee_id, start_date, end_date),
    ).fetchall()


def recalculate_payroll_row(
    conn: Any,
    payroll_id: int,
    employee_row: dict[str, Any] | None = None,
) -> None:
    payroll_row = conn.execute("select * from payroll where id = ?", (payroll_id,)).fetchone()
    if not payroll_row:
        return

    employee = employee_row or conn.execute(
        "select * from employees where id = ?",
        (payroll_row["employee_id"],),
    ).fetchone()
    if not employee:
        return

    attendance_rows = attendance_rows_for_month(
        conn,
        int(employee["id"]),
        int(payroll_row["month"]),
        int(payroll_row["year"]),
    )
    computed = compute_payroll(
        employee,
        attendance_rows,
        int(payroll_row["month"]),
        int(payroll_row["year"]),
        bonus=float(payroll_row["bonus"] or 0),
    )

    conn.execute(
        """
        update payroll
        set
          base_salary = ?,
          allowance = ?,
          days_worked = ?,
          total_days = ?,
          paid_leave_days = ?,
          unpaid_leave_days = ?,
          absent_days = ?,
          overtime_hours = ?,
          overtime_pay = ?,
          gross_salary = ?,
          taxable_income = ?,
          tax_rate_applied = ?,
          tax_deduction = ?,
          pf_rate_applied = ?,
          pf_deduction = ?,
          health_rate_applied = ?,
          health_deduction = ?,
          leave_deduction = ?,
          deductions = ?,
          net_salary = ?
        where id = ?
        """,
        (
            computed["baseSalary"],
            computed["allowance"],
            computed["payableDays"],
            computed["workingDays"],
            computed["paidLeaveDays"],
            computed["unpaidLeaveDays"],
            computed["absentDays"],
            computed["overtimeHours"],
            computed["overtimePay"],
            computed["grossSalary"],
            computed["taxableIncome"],
            computed["taxRateApplied"],
            computed["taxDeduction"],
            computed["pfRateApplied"],
            computed["pfDeduction"],
            computed["healthRateApplied"],
            computed["healthDeduction"],
            computed["leaveDeduction"],
            computed["deductions"],
            computed["netSalary"],
            payroll_id,
        ),
    )


def recalculate_employee_payroll(conn: Any, employee_id: int) -> None:
    payroll_ids = conn.execute(
        "select id from payroll where employee_id = ?",
        (employee_id,),
    ).fetchall()
    if not payroll_ids:
        return

    employee = conn.execute(
        "select * from employees where id = ?",
        (employee_id,),
    ).fetchone()
    if not employee:
        return

    for row in payroll_ids:
        recalculate_payroll_row(conn, int(row["id"]), employee_row=employee)


def recalculate_monthly_payroll_if_exists(
    conn: Any, employee_id: int, month: int, year: int
) -> None:
    payroll_row = conn.execute(
        "select id from payroll where employee_id = ? and month = ? and year = ?",
        (employee_id, month, year),
    ).fetchone()
    if payroll_row:
        recalculate_payroll_row(conn, int(payroll_row["id"]))


def each_day_in_month(month: int, year: int) -> list[str]:
    start_date, end_date = get_month_range(month, year)
    start_dt = datetime.fromisoformat(start_date).date()
    end_dt = datetime.fromisoformat(end_date).date()
    days: list[str] = []
    current = start_dt
    while current <= end_dt:
        days.append(current.isoformat())
        current = current.fromordinal(current.toordinal() + 1)
    return days


def map_leave_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "employeeId": int(row["employee_id"]),
        "employeeName": row["employee_name"],
        "employeeCode": row["employee_code"],
        "fromDate": row["from_date"],
        "toDate": row["to_date"],
        "reason": row["reason"],
        "status": row["status"],
        "adminComment": row["admin_comment"],
        "createdAt": row["created_at"],
        "reviewedAt": row["reviewed_at"],
    }


@app.get("/api/healthz")
def healthz():
    return jsonify({"status": "ok"})


@app.post("/api/auth/login")
def login():
    data = read_json()
    username = str(data.get("username", "")).strip()
    password = str(data.get("password", ""))
    selected_role = str(data.get("role", "")).strip().lower()
    if not username or not password:
        return error_response("Invalid request body", 400)

    with get_connection() as conn:
        user = conn.execute(
            "select id, username, password, name, role, employee_id from users where username = ?",
            (username,),
        ).fetchone()
        if not user or user["password"] != password:
            return error_response("Invalid username or password", 401)
        if selected_role in ("admin", "staff") and user["role"] != selected_role:
            return error_response("Invalid username or password", 401)

        session["user_id"] = int(user["id"])
        return jsonify(
            {
                "id": user["id"],
                "username": user["username"],
                "name": user["name"],
                "role": user["role"],
                "employeeId": user["employee_id"],
            }
        )


@app.post("/api/auth/register")
def register():
    data = read_json()
    username = str(data.get("username", "")).strip()
    password = str(data.get("password", ""))
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip()
    department = str(data.get("department", "")).strip() or "General"
    position = str(data.get("position", "")).strip() or "Staff"
    join_date = str(data.get("joinDate", "")).strip() or date.today().isoformat()
    if not username or not password or not name or not email:
        return error_response("Invalid request body", 400)

    employee_code = str(data.get("employeeCode", "")).strip() or None
    base_salary = parse_float(data.get("baseSalary"), 0)
    allowance = parse_float(data.get("allowance"), 0)

    try:
        with get_connection() as conn:
            existing_user = conn.execute(
                "select id from users where username = ?",
                (username,),
            ).fetchone()
            if existing_user:
                return error_response("Username already exists", 409)

            existing_employee = conn.execute(
                "select id from employees where email = ?",
                (email,),
            ).fetchone()
            if existing_employee:
                return error_response("Email already exists", 409)

            conn.execute(
                """
                insert into staff_registration_requests (
                  username, password, name, email, department, position,
                  join_date, employee_code, base_salary, allowance, status, created_at
                )
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
                """,
                (
                    username,
                    password,
                    name,
                    email,
                    department,
                    position,
                    join_date,
                    employee_code,
                    base_salary,
                    allowance,
                    datetime.utcnow().isoformat(),
                ),
            )
            return (
                jsonify(
                    {
                        "success": True,
                        "message": "Registration request submitted. Awaiting admin approval.",
                    }
                ),
                201,
            )
    except pymysql.err.IntegrityError:
        return error_response("A pending request with same username or email already exists", 409)


@app.post("/api/auth/logout")
def logout():
    session.pop("user_id", None)
    return jsonify({"success": True, "message": "Logged out successfully"})


@app.get("/api/auth/me")
def me():
    user_id = session.get("user_id")
    if not user_id:
        return error_response("Not authenticated", 401)

    with get_connection() as conn:
        user = conn.execute(
            "select id, username, name, role, employee_id from users where id = ?",
            (int(user_id),),
        ).fetchone()
        if not user:
            return error_response("Not authenticated", 401)
        return jsonify(
            {
                "id": user["id"],
                "username": user["username"],
                "name": user["name"],
                "role": user["role"],
                "employeeId": user["employee_id"],
            }
        )


@app.get("/api/employees")
@require_auth
def list_employees():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        rows = conn.execute("select * from employees order by name asc").fetchall()
        return jsonify([map_employee(row) for row in rows])


@app.post("/api/employees")
@require_auth
def create_employee():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    required = ["employeeCode", "name", "email", "department", "position", "baseSalary", "joinDate"]
    if any(data.get(field) in (None, "") for field in required):
        return error_response("Invalid request body", 400)

    values = (
        data.get("employeeCode"),
        data.get("name"),
        data.get("email"),
        data.get("department"),
        data.get("position"),
        parse_float(data.get("baseSalary")),
        parse_float(data.get("taxRate"), 10),
        parse_float(data.get("pfRate"), 5),
        parse_float(data.get("healthInsuranceRate"), 1.5),
        parse_float(data.get("overtimeRate"), 0),
        parse_int(data.get("paidLeaveBalance")) or 1,
        data.get("joinDate"),
        data.get("status") or "active",
        data.get("phone"),
        data.get("bankAccount"),
        data.get("taxId"),
        data.get("address"),
        data.get("emergencyContact"),
        parse_float(data.get("allowance"), 0),
    )

    try:
        with get_connection() as conn:
            cur = conn.execute(
                """
                insert into employees (
                  employee_code, name, email, department, position,
                  base_salary, tax_rate, pf_rate, health_insurance_rate, overtime_rate,
                  paid_leave_balance, join_date, status, phone, bank_account,
                  tax_id, address, emergency_contact, allowance
                )
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                values,
            )
            employee = conn.execute("select * from employees where id = ?", (cur.lastrowid,)).fetchone()
            return jsonify(map_employee(employee)), 201
    except pymysql.err.IntegrityError:
        return error_response("Employee with same code or email already exists", 409)


@app.get("/api/employees/<int:employee_id>")
@require_auth
def get_employee(employee_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        row = conn.execute("select * from employees where id = ?", (employee_id,)).fetchone()
        if not row:
            return error_response("Employee not found", 404)
        return jsonify(map_employee(row))


@app.put("/api/employees/<int:employee_id>")
@require_auth
def update_employee(employee_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    field_map = {
        "employeeCode": "employee_code",
        "name": "name",
        "email": "email",
        "department": "department",
        "position": "position",
        "baseSalary": "base_salary",
        "allowance": "allowance",
        "taxRate": "tax_rate",
        "pfRate": "pf_rate",
        "healthInsuranceRate": "health_insurance_rate",
        "overtimeRate": "overtime_rate",
        "paidLeaveBalance": "paid_leave_balance",
        "joinDate": "join_date",
        "status": "status",
        "phone": "phone",
        "bankAccount": "bank_account",
        "taxId": "tax_id",
        "address": "address",
        "emergencyContact": "emergency_contact",
    }
    numeric_keys = {
        "baseSalary",
        "allowance",
        "taxRate",
        "pfRate",
        "healthInsuranceRate",
        "overtimeRate",
    }
    int_keys = {"paidLeaveBalance"}

    updates: list[str] = []
    params: list[Any] = []
    for payload_key, db_key in field_map.items():
        if payload_key in data:
            value = data[payload_key]
            if payload_key in numeric_keys:
                value = parse_float(value)
            elif payload_key in int_keys:
                parsed_int = parse_int(value)
                value = parsed_int if parsed_int is not None else 0
            updates.append(f"{db_key} = ?")
            params.append(value)

    if not updates:
        return error_response("Invalid request body", 400)

    params.append(employee_id)
    try:
        with get_connection() as conn:
            cur = conn.execute(
                f"update employees set {', '.join(updates)} where id = ?",
                tuple(params),
            )
            if cur.rowcount == 0:
                return error_response("Employee not found", 404)
            recalculate_employee_payroll(conn, employee_id)
            row = conn.execute("select * from employees where id = ?", (employee_id,)).fetchone()
            return jsonify(map_employee(row))
    except pymysql.err.IntegrityError:
        return error_response("Employee with same code or email already exists", 409)


@app.delete("/api/employees/<int:employee_id>")
@require_auth
def delete_employee(employee_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        conn.execute("delete from employees where id = ?", (employee_id,))
        return jsonify({"success": True, "message": "Employee deleted"})


@app.get("/api/staff-registration-requests")
@require_auth
def list_staff_registration_requests():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        rows = conn.execute(
            """
            select r.*, u.name as reviewed_by_name
            from staff_registration_requests r
            left join users u on u.id = r.reviewed_by_user_id
            where r.status = 'pending'
            order by r.created_at asc, r.id asc
            """
        ).fetchall()
    result = []
    for row in rows:
        result.append(
            {
                "id": int(row["id"]),
                "username": row["username"],
                "name": row["name"],
                "email": row["email"],
                "department": row["department"],
                "position": row["position"],
                "joinDate": row["join_date"],
                "employeeCode": row["employee_code"],
                "baseSalary": float(row["base_salary"] or 0),
                "allowance": float(row["allowance"] or 0),
                "status": row["status"],
                "createdAt": row["created_at"],
            }
        )
    return jsonify(result)


@app.put("/api/staff-registration-requests/<int:request_id>/decision")
@require_auth
def decide_staff_registration_request(request_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    decision = str(data.get("decision") or "").strip().lower()
    admin_comment = str(data.get("adminComment") or "").strip() or None
    if decision not in ("approved", "denied"):
        return error_response("Invalid decision", 400)

    admin_user = current_user()
    with get_connection() as conn:
        req = conn.execute(
            "select * from staff_registration_requests where id = ?",
            (request_id,),
        ).fetchone()
        if not req:
            return error_response("Request not found", 404)
        if req["status"] != "pending":
            return error_response("Request already reviewed", 409)

        if decision == "approved":
            existing_user = conn.execute(
                "select id from users where username = ?",
                (req["username"],),
            ).fetchone()
            if existing_user:
                return error_response("Username already exists", 409)
            existing_employee = conn.execute(
                "select id from employees where email = ?",
                (req["email"],),
            ).fetchone()
            if existing_employee:
                return error_response("Email already exists", 409)

            cur = conn.execute(
                """
                insert into employees (
                  employee_code, name, email, department, position,
                  base_salary, tax_rate, pf_rate, health_insurance_rate, overtime_rate,
                  paid_leave_balance, join_date, status, allowance
                )
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    req["employee_code"],
                    req["name"],
                    req["email"],
                    req["department"] or "General",
                    req["position"] or "Staff",
                    float(req["base_salary"] or 0),
                    10,
                    5,
                    1.5,
                    0,
                    1,
                    req["join_date"] or date.today().isoformat(),
                    "active",
                    float(req["allowance"] or 0),
                ),
            )
            employee_id = int(cur.lastrowid)
            conn.execute(
                """
                insert into users (username, password, name, role, employee_id)
                values (?, ?, ?, 'staff', ?)
                """,
                (req["username"], req["password"], req["name"], employee_id),
            )

        conn.execute(
            """
            update staff_registration_requests
            set status = ?, admin_comment = ?, reviewed_at = ?, reviewed_by_user_id = ?
            where id = ?
            """,
            (
                decision,
                admin_comment,
                datetime.utcnow().isoformat(),
                int(admin_user["id"]),
                request_id,
            ),
        )
    return jsonify({"success": True, "message": f"Request {decision}."})


@app.get("/api/staff")
@require_auth
def list_staff_users():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        rows = conn.execute(
            """
            select u.id as user_id, u.username, u.name, u.employee_id, e.employee_code, e.department, e.position
            from users u
            left join employees e on e.id = u.employee_id
            where u.role = 'staff'
            order by u.name asc, u.id asc
            """
        ).fetchall()
    result = []
    for row in rows:
        result.append(
            {
                "userId": int(row["user_id"]),
                "username": row["username"],
                "name": row["name"],
                "employeeId": int(row["employee_id"]) if row["employee_id"] is not None else None,
                "employeeCode": row["employee_code"] if row["employee_code"] else None,
                "department": row["department"] if row["department"] else None,
                "position": row["position"] if row["position"] else None,
            }
        )
    return jsonify(result)


@app.delete("/api/staff/<int:user_id>")
@require_auth
def delete_staff_user(user_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        row = conn.execute(
            "select id, role, employee_id from users where id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            return error_response("Staff user not found", 404)
        if row["role"] != "staff":
            return error_response("Only staff users can be deleted here", 400)

        employee_id = int(row["employee_id"]) if row["employee_id"] is not None else None
        conn.execute("delete from users where id = ?", (user_id,))
        if employee_id is not None:
            conn.execute("delete from employees where id = ?", (employee_id,))
        return jsonify({"success": True, "message": "Staff member deleted"})


@app.get("/api/attendance")
@require_auth
def list_attendance():
    user = current_user()
    employee_id = parse_int(request.args.get("employeeId"))
    month = parse_int(request.args.get("month"))
    year = parse_int(request.args.get("year"))
    attendance_date = request.args.get("date")
    if (month is None) != (year is None) and (month is not None or year is not None):
        return error_response("Invalid query params", 400)
    if attendance_date and (month is not None or year is not None):
        return error_response("Use either date or month/year filter", 400)
    if user.get("role") == "staff":
        if user.get("employeeId") is None:
            return jsonify([])
        employee_id = int(user["employeeId"])

    query = """
      select a.*, e.name as employee_name
      from attendance a
      join employees e on e.id = a.employee_id
      where 1 = 1
    """
    params: list[Any] = []
    if employee_id is not None:
        query += " and a.employee_id = ?"
        params.append(employee_id)
    if month is not None and year is not None:
        query += " and MONTH(a.date) = ? and YEAR(a.date) = ?"
        params.append(month)
        params.append(year)
    if attendance_date:
        query += " and a.date = ?"
        params.append(attendance_date)
    query += " order by a.date asc"

    with get_connection() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
        return jsonify([map_attendance(row) for row in rows])


@app.post("/api/attendance")
@require_auth
def create_attendance():
    user = current_user()
    role = user.get("role")
    if role not in ("admin", "staff"):
        return error_response("Forbidden", 403)
    data = read_json()
    employee_id = parse_int(data.get("employeeId"))
    if role == "staff":
        own_employee_id = user.get("employeeId")
        if own_employee_id is None:
            return error_response("Staff profile is not linked to an employee", 400)
        employee_id = int(own_employee_id)
    attendance_date = data.get("date")
    status = data.get("status")
    if not employee_id or not attendance_date or not status:
        return error_response("Invalid request body", 400)

    is_paid_leave = bool(data.get("isPaidLeave", False)) if status == "leave" else False
    check_in = data.get("checkIn")
    check_out = data.get("checkOut")
    explicit_hours = data.get("hoursWorked")
    hours_worked = (
        derive_hours_worked(check_in, check_out, explicit_hours)
        if status in ("present", "half_day")
        else None
    )
    overtime_hours = parse_float(data.get("overtimeHours"), 0)
    notes = data.get("notes")

    try:
        with get_connection() as conn:
            cur = conn.execute(
                """
                insert into attendance (
                  employee_id, date, status, is_paid_leave, check_in, check_out,
                  hours_worked, overtime_hours, notes
                )
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    employee_id,
                    attendance_date,
                    status,
                    1 if is_paid_leave else 0,
                    check_in,
                    check_out,
                    hours_worked,
                    overtime_hours,
                    notes,
                ),
            )
            row = conn.execute(
                """
                select a.*, e.name as employee_name
                from attendance a
                join employees e on e.id = a.employee_id
                where a.id = ?
                """,
                (cur.lastrowid,),
            ).fetchone()
            try:
                dt = datetime.fromisoformat(str(attendance_date))
                recalculate_monthly_payroll_if_exists(conn, employee_id, dt.month, dt.year)
            except ValueError:
                pass
            return jsonify(map_attendance(row)), 201
    except pymysql.err.IntegrityError:
        return error_response(
            "Attendance already exists for this employee on the selected date", 409
        )


@app.post("/api/attendance/mark-in")
@require_auth
def mark_in_attendance():
    user = current_user()
    if user.get("role") != "staff":
        return error_response("Forbidden", 403)
    employee_id = user.get("employeeId")
    if employee_id is None:
        return error_response("Staff profile is not linked to an employee", 400)

    now = datetime.now()
    attendance_date = now.date().isoformat()
    check_in = now.strftime("%H:%M")

    with get_connection() as conn:
        existing = conn.execute(
            "select id from attendance where employee_id = ? and date = ?",
            (int(employee_id), attendance_date),
        ).fetchone()
        if existing:
            existing_row = conn.execute(
                "select check_in from attendance where id = ?",
                (int(existing["id"]),),
            ).fetchone()
            if existing_row and existing_row["check_in"]:
                return error_response("Mark in already recorded for today", 409)
            conn.execute(
                """
                update attendance
                set status = 'present', check_in = ?, hours_worked = null
                where id = ?
                """,
                (check_in, int(existing["id"])),
            )
            attendance_id = int(existing["id"])
        else:
            cur = conn.execute(
                """
                insert into attendance (
                  employee_id, date, status, is_paid_leave, check_in, check_out,
                  hours_worked, overtime_hours, notes
                )
                values (?, ?, 'present', 0, ?, null, null, 0, null)
                """,
                (int(employee_id), attendance_date, check_in),
            )
            attendance_id = int(cur.lastrowid)

        row = conn.execute(
            """
            select a.*, e.name as employee_name
            from attendance a
            join employees e on e.id = a.employee_id
            where a.id = ?
            """,
            (attendance_id,),
        ).fetchone()
        recalculate_monthly_payroll_if_exists(conn, int(employee_id), now.month, now.year)
        return jsonify(map_attendance(row))


@app.post("/api/attendance/mark-out")
@require_auth
def mark_out_attendance():
    user = current_user()
    if user.get("role") != "staff":
        return error_response("Forbidden", 403)
    employee_id = user.get("employeeId")
    if employee_id is None:
        return error_response("Staff profile is not linked to an employee", 400)

    now = datetime.now()
    attendance_date = now.date().isoformat()
    check_out = now.strftime("%H:%M")

    with get_connection() as conn:
        existing = conn.execute(
            "select * from attendance where employee_id = ? and date = ?",
            (int(employee_id), attendance_date),
        ).fetchone()
        if not existing:
            return error_response("Please mark in first", 400)
        if existing["check_out"]:
            return error_response("Mark out already recorded for today", 409)
        if not existing["check_in"]:
            return error_response("Please mark in first", 400)

        hours_worked = derive_hours_worked(existing["check_in"], check_out, None)
        conn.execute(
            """
            update attendance
            set status = 'present', check_out = ?, hours_worked = ?
            where id = ?
            """,
            (check_out, hours_worked, int(existing["id"])),
        )
        row = conn.execute(
            """
            select a.*, e.name as employee_name
            from attendance a
            join employees e on e.id = a.employee_id
            where a.id = ?
            """,
            (int(existing["id"]),),
        ).fetchone()
        recalculate_monthly_payroll_if_exists(conn, int(employee_id), now.month, now.year)
        return jsonify(map_attendance(row))


@app.post("/api/attendance/generate-test")
@require_auth
def generate_test_attendance_for_staff():
    user = current_user()
    if user.get("role") != "staff":
        return error_response("Forbidden", 403)
    employee_id = user.get("employeeId")
    if employee_id is None:
        return error_response("Staff profile is not linked to an employee", 400)

    today = date.today()
    month = today.month
    year = today.year
    created = 0
    with get_connection() as conn:
        for day in range(1, 9):
            try:
                current_date = date(year, month, day).isoformat()
            except ValueError:
                continue
            existing = conn.execute(
                "select id from attendance where employee_id = ? and date = ?",
                (int(employee_id), current_date),
            ).fetchone()
            if existing:
                continue
            conn.execute(
                """
                insert into attendance (
                  employee_id, date, status, is_paid_leave, check_in, check_out,
                  hours_worked, overtime_hours, notes
                )
                values (?, ?, 'present', 0, '09:30', '18:15', 8.75, 0, 'Test data')
                """,
                (int(employee_id), current_date),
            )
            created += 1

        recalculate_monthly_payroll_if_exists(conn, int(employee_id), month, year)

    return jsonify(
        {
            "success": True,
            "created": created,
            "message": f"Test attendance generated for dates 1 to 8 of {month:02d}/{year}.",
        }
    )


@app.put("/api/attendance/<int:attendance_id>")
@require_auth
def update_attendance(attendance_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    with get_connection() as conn:
        existing = conn.execute(
            "select * from attendance where id = ?",
            (attendance_id,),
        ).fetchone()
        if not existing:
            return error_response("Attendance record not found", 404)

        next_status = data.get("status", existing["status"])
        next_check_in = data.get("checkIn", existing["check_in"])
        next_check_out = data.get("checkOut", existing["check_out"])
        existing_hours = existing["hours_worked"]
        next_hours = data.get("hoursWorked", existing_hours)

        updates: list[str] = []
        params: list[Any] = []

        field_map = {
            "status": "status",
            "checkIn": "check_in",
            "checkOut": "check_out",
            "notes": "notes",
        }
        for payload_key, db_key in field_map.items():
            if payload_key in data:
                updates.append(f"{db_key} = ?")
                params.append(data[payload_key])

        if "overtimeHours" in data:
            updates.append("overtime_hours = ?")
            params.append(parse_float(data.get("overtimeHours"), 0))

        if "isPaidLeave" in data or "status" in data:
            is_paid_leave = bool(data.get("isPaidLeave", existing["is_paid_leave"]))
            if next_status != "leave":
                is_paid_leave = False
            updates.append("is_paid_leave = ?")
            params.append(1 if is_paid_leave else 0)

        if (
            "hoursWorked" in data
            or "checkIn" in data
            or "checkOut" in data
            or "status" in data
        ):
            computed_hours = (
                derive_hours_worked(next_check_in, next_check_out, next_hours)
                if next_status in ("present", "half_day")
                else None
            )
            updates.append("hours_worked = ?")
            params.append(computed_hours)

        if not updates:
            return error_response("Invalid request body", 400)

        params.append(attendance_id)
        conn.execute(
            f"update attendance set {', '.join(updates)} where id = ?",
            tuple(params),
        )
        row = conn.execute(
            """
            select a.*, e.name as employee_name
            from attendance a
            join employees e on e.id = a.employee_id
            where a.id = ?
            """,
            (attendance_id,),
        ).fetchone()
        try:
            dt = datetime.fromisoformat(str(existing["date"]))
            recalculate_monthly_payroll_if_exists(
                conn,
                int(existing["employee_id"]),
                dt.month,
                dt.year,
            )
        except ValueError:
            pass
        return jsonify(map_attendance(row))


@app.delete("/api/attendance/<int:attendance_id>")
@require_auth
def delete_attendance(attendance_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        existing = conn.execute(
            "select employee_id, date from attendance where id = ?",
            (attendance_id,),
        ).fetchone()
        conn.execute("delete from attendance where id = ?", (attendance_id,))
        if existing:
            try:
                dt = datetime.fromisoformat(str(existing["date"]))
                recalculate_monthly_payroll_if_exists(
                    conn,
                    int(existing["employee_id"]),
                    dt.month,
                    dt.year,
                )
            except ValueError:
                pass
        return jsonify({"success": True, "message": "Attendance record deleted"})


@app.get("/api/attendance/calendar")
@require_auth
def attendance_calendar():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden

    employee_id = parse_int(request.args.get("employeeId"))
    month = parse_int(request.args.get("month"))
    year = parse_int(request.args.get("year"))
    today = date.today()
    month = month or today.month
    year = year or today.year
    if employee_id is None or month < 1 or month > 12:
        return error_response("Invalid query params", 400)

    with get_connection() as conn:
        employee = conn.execute(
            "select id, name, employee_code from employees where id = ?",
            (employee_id,),
        ).fetchone()
        if not employee:
            return error_response("Employee not found", 404)
        rows = attendance_rows_for_month(conn, employee_id, month, year)

    by_date = {str(row["date"]): row for row in rows}
    day_rows: list[dict[str, Any]] = []
    for day in each_day_in_month(month, year):
        row = by_date.get(day)
        if row:
            status = str(row["status"])
            label = "paid_leave" if status == "leave" and int(row["is_paid_leave"]) == 1 else status
            day_rows.append(
                {
                    "date": day,
                    "attendanceId": int(row["id"]),
                    "status": label,
                    "checkIn": row["check_in"],
                    "checkOut": row["check_out"],
                    "hoursWorked": float(row["hours_worked"]) if row["hours_worked"] is not None else None,
                }
            )
        else:
            day_rows.append(
                {
                    "date": day,
                    "attendanceId": None,
                    "status": "pending",
                    "checkIn": None,
                    "checkOut": None,
                    "hoursWorked": None,
                }
            )

    return jsonify(
        {
            "employeeId": int(employee["id"]),
            "employeeName": employee["name"],
            "employeeCode": employee["employee_code"] or f"EMP-{int(employee['id']):04d}",
            "month": month,
            "year": year,
            "days": day_rows,
        }
    )


@app.put("/api/attendance/calendar/mark")
@require_auth
def attendance_calendar_mark():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    employee_id = parse_int(data.get("employeeId"))
    attendance_date = str(data.get("date") or "").strip()
    status = str(data.get("status") or "").strip().lower()
    if employee_id is None or not attendance_date or status not in ("absent", "leave", "paid_leave"):
        return error_response("Invalid request body", 400)

    is_paid_leave = 1 if status == "paid_leave" else 0
    db_status = "leave" if status in ("leave", "paid_leave") else "absent"
    note = str(data.get("notes") or "").strip() or "Marked by admin"

    with get_connection() as conn:
        existing = conn.execute(
            "select id from attendance where employee_id = ? and date = ?",
            (employee_id, attendance_date),
        ).fetchone()

        if existing:
            conn.execute(
                """
                update attendance
                set status = ?, is_paid_leave = ?, check_in = null, check_out = null,
                    hours_worked = null, overtime_hours = 0, notes = ?
                where id = ?
                """,
                (db_status, is_paid_leave, note, int(existing["id"])),
            )
            attendance_id = int(existing["id"])
        else:
            cur = conn.execute(
                """
                insert into attendance (
                  employee_id, date, status, is_paid_leave, check_in, check_out,
                  hours_worked, overtime_hours, notes
                )
                values (?, ?, ?, ?, null, null, null, 0, ?)
                """,
                (employee_id, attendance_date, db_status, is_paid_leave, note),
            )
            attendance_id = int(cur.lastrowid)

        try:
            dt = datetime.fromisoformat(attendance_date)
            recalculate_monthly_payroll_if_exists(conn, employee_id, dt.month, dt.year)
        except ValueError:
            pass

        row = conn.execute(
            """
            select a.*, e.name as employee_name
            from attendance a
            join employees e on e.id = a.employee_id
            where a.id = ?
            """,
            (attendance_id,),
        ).fetchone()
        return jsonify(map_attendance(row))


@app.get("/api/attendance/export")
@require_auth
def export_employee_attendance_csv():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    employee_id = parse_int(request.args.get("employeeId"))
    month = parse_int(request.args.get("month"))
    year = parse_int(request.args.get("year"))
    today = date.today()
    month = month or today.month
    year = year or today.year
    if employee_id is None or month < 1 or month > 12:
        return error_response("Invalid query params", 400)

    with get_connection() as conn:
        employee = conn.execute(
            "select id, name, employee_code from employees where id = ?",
            (employee_id,),
        ).fetchone()
        if not employee:
            return error_response("Employee not found", 404)
        rows = attendance_rows_for_month(conn, employee_id, month, year)

    by_date = {str(row["date"]): row for row in rows}
    csv_lines = ["date,status,check_in,check_out,hours_worked"]
    for day in each_day_in_month(month, year):
        row = by_date.get(day)
        if not row:
            csv_lines.append(f"{day},pending,,,")
            continue
        status = str(row["status"])
        if status == "leave" and int(row["is_paid_leave"]) == 1:
            status = "paid_leave"
        check_in = row["check_in"] or ""
        check_out = row["check_out"] or ""
        hours_worked = "" if row["hours_worked"] is None else str(row["hours_worked"])
        csv_lines.append(f"{day},{status},{check_in},{check_out},{hours_worked}")

    employee_code = employee["employee_code"] or f"EMP-{int(employee['id']):04d}"
    filename = f"attendance_{employee_code}_{month:02d}_{year}.csv"
    return Response(
        "\n".join(csv_lines),
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/leaves")
@require_auth
def list_leaves():
    user = current_user()
    status = str(request.args.get("status", "")).strip().lower()
    query = """
      select l.*, e.name as employee_name, e.employee_code
      from leaves l
      join employees e on e.id = l.employee_id
      where 1 = 1
    """
    params: list[Any] = []
    if status in ("pending", "approved", "denied"):
        query += " and l.status = ?"
        params.append(status)
    if user.get("role") == "staff":
        if user.get("employeeId") is None:
            return jsonify([])
        query += " and l.employee_id = ?"
        params.append(int(user["employeeId"]))

    query += " order by l.created_at desc, l.id desc"
    with get_connection() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
    return jsonify([map_leave_row(row) for row in rows])


@app.post("/api/leaves")
@require_auth
def apply_leave():
    forbidden = require_staff_role()
    if forbidden:
        return forbidden
    user = current_user()
    employee_id = user.get("employeeId")
    if employee_id is None:
        return error_response("Staff user is not linked with employee", 400)

    data = read_json()
    from_date = str(data.get("fromDate", "")).strip()
    to_date = str(data.get("toDate", "")).strip()
    reason = str(data.get("reason", "")).strip()
    if not from_date or not to_date or not reason:
        return error_response("Invalid request body", 400)
    if to_date < from_date:
        return error_response("toDate must be on or after fromDate", 400)

    with get_connection() as conn:
        cur = conn.execute(
            """
            insert into leaves (
              employee_id, from_date, to_date, reason, status, created_by_user_id, created_at
            )
            values (?, ?, ?, ?, 'pending', ?, ?)
            """,
            (employee_id, from_date, to_date, reason, user["id"], datetime.utcnow().isoformat()),
        )
        row = conn.execute(
            """
            select l.*, e.name as employee_name, e.employee_code
            from leaves l
            join employees e on e.id = l.employee_id
            where l.id = ?
            """,
            (int(cur.lastrowid),),
        ).fetchone()
    return jsonify(map_leave_row(row)), 201


@app.put("/api/leaves/<int:leave_id>/decision")
@require_auth
def decide_leave(leave_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    status = str(data.get("status", "")).strip().lower()
    if status not in ("approved", "denied"):
        return error_response("status must be approved or denied", 400)
    admin_comment = str(data.get("adminComment", "")).strip() or None

    with get_connection() as conn:
        existing = conn.execute("select id from leaves where id = ?", (leave_id,)).fetchone()
        if not existing:
            return error_response("Leave request not found", 404)
        conn.execute(
            """
            update leaves
            set status = ?, admin_comment = ?, reviewed_by_user_id = ?, reviewed_at = ?
            where id = ?
            """,
            (status, admin_comment, current_user()["id"], datetime.utcnow().isoformat(), leave_id),
        )
        row = conn.execute(
            """
            select l.*, e.name as employee_name, e.employee_code
            from leaves l
            join employees e on e.id = l.employee_id
            where l.id = ?
            """,
            (leave_id,),
        ).fetchone()
    return jsonify(map_leave_row(row))


@app.get("/api/payroll")
@require_auth
def list_payroll():
    user = current_user()
    month = parse_int(request.args.get("month"))
    year = parse_int(request.args.get("year"))

    query = """
      select p.*, e.name as employee_name, e.department
      from payroll p
      join employees e on e.id = p.employee_id
      where 1 = 1
    """
    params: list[Any] = []
    if month is not None:
        query += " and p.month = ?"
        params.append(month)
    if year is not None:
        query += " and p.year = ?"
        params.append(year)
    if user.get("role") == "staff":
        if user.get("employeeId") is None:
            return jsonify([])
        query += " and p.employee_id = ?"
        params.append(int(user["employeeId"]))
    query += " order by p.year asc, p.month asc, p.id asc"

    with get_connection() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
        for row in rows:
            recalculate_payroll_row(conn, int(row["id"]))
        refreshed_rows = conn.execute(query, tuple(params)).fetchall()
        return jsonify([map_payroll(row) for row in refreshed_rows])


@app.post("/api/payroll")
@require_auth
def generate_payroll():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    month = parse_int(data.get("month"))
    year = parse_int(data.get("year"))
    if month is None or year is None or month < 1 or month > 12:
        return error_response("Invalid request body", 400)

    generated: list[dict[str, Any]] = []
    with get_connection() as conn:
        employees = conn.execute(
            "select * from employees where status = 'active' order by id asc"
        ).fetchall()

        for employee in employees:
            existing = conn.execute(
                "select id from payroll where employee_id = ? and month = ? and year = ?",
                (employee["id"], month, year),
            ).fetchone()
            if existing:
                continue

            attendance_rows = attendance_rows_for_month(conn, employee["id"], month, year)
            computed = compute_payroll(employee, attendance_rows, month, year, bonus=0)
            cur = conn.execute(
                """
                insert into payroll (
                  employee_id, month, year, base_salary, allowance, bonus, bonus_type,
                  days_worked, total_days, paid_leave_days, unpaid_leave_days, absent_days,
                  overtime_hours, overtime_pay, gross_salary, taxable_income, tax_rate_applied,
                  tax_deduction, pf_rate_applied, pf_deduction, health_rate_applied,
                  health_deduction, leave_deduction, deductions, net_salary, status
                )
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    employee["id"],
                    month,
                    year,
                    computed["baseSalary"],
                    computed["allowance"],
                    computed["bonus"],
                    None,
                    computed["payableDays"],
                    computed["workingDays"],
                    computed["paidLeaveDays"],
                    computed["unpaidLeaveDays"],
                    computed["absentDays"],
                    computed["overtimeHours"],
                    computed["overtimePay"],
                    computed["grossSalary"],
                    computed["taxableIncome"],
                    computed["taxRateApplied"],
                    computed["taxDeduction"],
                    computed["pfRateApplied"],
                    computed["pfDeduction"],
                    computed["healthRateApplied"],
                    computed["healthDeduction"],
                    computed["leaveDeduction"],
                    computed["deductions"],
                    computed["netSalary"],
                    "pending",
                ),
            )
            row = payroll_row_with_employee(conn, int(cur.lastrowid))
            if row:
                generated.append(map_payroll(row))

        return jsonify(generated), 201


@app.get("/api/payroll/<int:payroll_id>")
@require_auth
def get_payroll(payroll_id: int):
    with get_connection() as conn:
        recalculate_payroll_row(conn, payroll_id)
        row = payroll_row_with_employee(conn, payroll_id)
        if not row:
            return error_response("Payroll record not found", 404)
        user = current_user()
        if user.get("role") == "staff" and row["employee_id"] != user.get("employeeId"):
            return error_response("Forbidden", 403)

        employee = conn.execute(
            "select * from employees where id = ?",
            (row["employee_id"],),
        ).fetchone()
        if not employee:
            return error_response("Employee not found for payroll record", 404)

        attendance_rows = attendance_rows_for_month(conn, employee["id"], row["month"], row["year"])
        computed = compute_payroll(
            employee, attendance_rows, row["month"], row["year"], bonus=float(row["bonus"] or 0)
        )
        payload = map_payroll(row)
        payload["attendanceBreakdown"] = computed["attendanceBreakdown"]
        payload["employeeCode"] = employee["employee_code"] or f"EMP-{int(employee['id']):04d}"
        payload["employeePhone"] = employee["phone"]
        payload["employeeBankAccount"] = employee["bank_account"]
        payload["employeeTaxId"] = employee["tax_id"]
        payload["employeeAddress"] = employee["address"]
        payload["employeeEmergencyContact"] = employee["emergency_contact"]
        return jsonify(payload)


@app.put("/api/payroll/<int:payroll_id>")
@require_auth
def update_payroll(payroll_id: int):
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    data = read_json()
    with get_connection() as conn:
        payroll_row = conn.execute(
            "select * from payroll where id = ?",
            (payroll_id,),
        ).fetchone()
        if not payroll_row:
            return error_response("Payroll record not found", 404)

        updates: list[str] = []
        params: list[Any] = []

        if "status" in data:
            status = data.get("status")
            updates.append("status = ?")
            params.append(status)
            updates.append("paid_at = ?")
            params.append(datetime.utcnow().isoformat() if status == "paid" else None)

        if "bonus" in data or "bonusType" in data:
            employee = conn.execute(
                "select * from employees where id = ?",
                (payroll_row["employee_id"],),
            ).fetchone()
            if not employee:
                return error_response("Employee not found for payroll record", 404)

            new_bonus = parse_float(data.get("bonus"), float(payroll_row["bonus"] or 0))
            attendance_rows = attendance_rows_for_month(
                conn, employee["id"], payroll_row["month"], payroll_row["year"]
            )
            computed = compute_payroll(
                employee, attendance_rows, payroll_row["month"], payroll_row["year"], bonus=new_bonus
            )

            updates.extend(
                [
                    "bonus = ?",
                    "bonus_type = ?",
                    "base_salary = ?",
                    "allowance = ?",
                    "days_worked = ?",
                    "total_days = ?",
                    "paid_leave_days = ?",
                    "unpaid_leave_days = ?",
                    "absent_days = ?",
                    "overtime_hours = ?",
                    "overtime_pay = ?",
                    "gross_salary = ?",
                    "taxable_income = ?",
                    "tax_rate_applied = ?",
                    "tax_deduction = ?",
                    "pf_rate_applied = ?",
                    "pf_deduction = ?",
                    "health_rate_applied = ?",
                    "health_deduction = ?",
                    "leave_deduction = ?",
                    "deductions = ?",
                    "net_salary = ?",
                ]
            )
            params.extend(
                [
                    new_bonus,
                    data.get("bonusType", payroll_row["bonus_type"]),
                    computed["baseSalary"],
                    computed["allowance"],
                    computed["payableDays"],
                    computed["workingDays"],
                    computed["paidLeaveDays"],
                    computed["unpaidLeaveDays"],
                    computed["absentDays"],
                    computed["overtimeHours"],
                    computed["overtimePay"],
                    computed["grossSalary"],
                    computed["taxableIncome"],
                    computed["taxRateApplied"],
                    computed["taxDeduction"],
                    computed["pfRateApplied"],
                    computed["pfDeduction"],
                    computed["healthRateApplied"],
                    computed["healthDeduction"],
                    computed["leaveDeduction"],
                    computed["deductions"],
                    computed["netSalary"],
                ]
            )

        if not updates:
            return error_response("Invalid request body", 400)

        params.append(payroll_id)
        conn.execute(
            f"update payroll set {', '.join(updates)} where id = ?",
            tuple(params),
        )
        recalculate_payroll_row(conn, payroll_id)
        updated_row = payroll_row_with_employee(conn, payroll_id)
        return jsonify(map_payroll(updated_row))


@app.get("/api/dashboard/summary")
@require_auth
def dashboard_summary():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    today = date.today()
    month = today.month
    year = today.year
    today_str = today.isoformat()
    with get_connection() as conn:
        total_employees = conn.execute("select count(*) as c from employees").fetchone()["c"]
        active_employees = conn.execute(
            "select count(*) as c from employees where status = 'active'"
        ).fetchone()["c"]
        payroll_rows = conn.execute(
            "select net_salary, bonus, deductions, status from payroll where month = ? and year = ?",
            (month, year),
        ).fetchall()
        attendance_rows = conn.execute(
            "select status from attendance where date = ?",
            (today_str,),
        ).fetchall()

    total_payroll_this_month = round2(sum(float(row["net_salary"]) for row in payroll_rows))
    pending_payroll = sum(1 for row in payroll_rows if row["status"] == "pending")
    total_bonus_this_month = round2(sum(float(row["bonus"] or 0) for row in payroll_rows))
    total_deductions_this_month = round2(sum(float(row["deductions"] or 0) for row in payroll_rows))
    present_today = sum(1 for row in attendance_rows if row["status"] in ("present", "half_day"))
    absent_today = sum(1 for row in attendance_rows if row["status"] == "absent")

    return jsonify(
        {
            "totalEmployees": int(total_employees),
            "activeEmployees": int(active_employees),
            "totalPayrollThisMonth": total_payroll_this_month,
            "pendingPayroll": pending_payroll,
            "presentToday": present_today,
            "absentToday": absent_today,
            "totalBonusThisMonth": total_bonus_this_month,
            "totalDeductionsThisMonth": total_deductions_this_month,
        }
    )


@app.get("/api/dashboard/recent-payroll")
@require_auth
def dashboard_recent_payroll():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    with get_connection() as conn:
        rows = conn.execute(
            """
            select p.*, e.name as employee_name, e.department
            from payroll p
            join employees e on e.id = p.employee_id
            order by p.year desc, p.month desc, p.id desc
            limit 10
            """
        ).fetchall()
        return jsonify([map_payroll(row) for row in rows])


@app.get("/api/dashboard/attendance-overview")
@require_auth
def dashboard_attendance_overview():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    month = parse_int(request.args.get("month"))
    year = parse_int(request.args.get("year"))
    today = date.today()
    month = month or today.month
    year = year or today.year
    start_date, end_date = get_month_range(month, year)
    total_days = (datetime.fromisoformat(end_date) - datetime.fromisoformat(start_date)).days + 1

    with get_connection() as conn:
        employees = conn.execute(
            "select id, name, department from employees where status = 'active' order by name asc"
        ).fetchall()
        attendance = conn.execute(
            """
            select employee_id, status, is_paid_leave
            from attendance
            where date between ? and ?
            """,
            (start_date, end_date),
        ).fetchall()

    grouped: dict[int, list[dict[str, Any]]] = {}
    for row in attendance:
        grouped.setdefault(int(row["employee_id"]), []).append(row)

    overview = []
    for employee in employees:
        rows = grouped.get(int(employee["id"]), [])
        present = sum(1 for row in rows if row["status"] == "present")
        absent = sum(1 for row in rows if row["status"] == "absent")
        half_day = sum(1 for row in rows if row["status"] == "half_day")
        paid_leave = sum(1 for row in rows if row["status"] == "leave" and int(row["is_paid_leave"]) == 1)
        unpaid_leave = sum(1 for row in rows if row["status"] == "leave" and int(row["is_paid_leave"]) == 0)
        overview.append(
            {
                "employeeId": employee["id"],
                "employeeName": employee["name"],
                "department": employee["department"],
                "present": present,
                "absent": absent,
                "halfDay": half_day,
                "paidLeave": paid_leave,
                "unpaidLeave": unpaid_leave,
                "totalDays": total_days,
            }
        )
    return jsonify(overview)


@app.get("/api/reports/monthly")
@require_auth
def report_monthly():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    month = parse_int(request.args.get("month"))
    year = parse_int(request.args.get("year"))
    if month is None or year is None:
        return error_response("month and year are required", 400)

    with get_connection() as conn:
        rows = conn.execute(
            "select * from payroll where month = ? and year = ?",
            (month, year),
        ).fetchall()

    total_net = sum(float(row["net_salary"]) for row in rows)
    report = {
        "month": month,
        "year": year,
        "totalEmployeesPaid": len(rows),
        "totalGrossSalary": round2(sum(float(row["gross_salary"]) for row in rows)),
        "totalAllowances": round2(sum(float(row["allowance"] or 0) for row in rows)),
        "totalBonus": round2(sum(float(row["bonus"] or 0) for row in rows)),
        "totalOvertimePay": round2(sum(float(row["overtime_pay"] or 0) for row in rows)),
        "totalTaxDeduction": round2(sum(float(row["tax_deduction"] or 0) for row in rows)),
        "totalPfDeduction": round2(sum(float(row["pf_deduction"] or 0) for row in rows)),
        "totalHealthDeduction": round2(sum(float(row["health_deduction"] or 0) for row in rows)),
        "totalLeaveDeduction": round2(sum(float(row["leave_deduction"] or 0) for row in rows)),
        "totalPaidLeaveDays": round2(sum(float(row["paid_leave_days"] or 0) for row in rows)),
        "totalUnpaidLeaveDays": round2(sum(float(row["unpaid_leave_days"] or 0) for row in rows)),
        "totalDeductions": round2(sum(float(row["deductions"] or 0) for row in rows)),
        "totalNetSalary": round2(total_net),
        "avgNetSalary": round2(total_net / len(rows)) if rows else 0,
        "paidCount": sum(1 for row in rows if row["status"] == "paid"),
        "pendingCount": sum(1 for row in rows if row["status"] == "pending"),
    }
    return jsonify(report)


@app.get("/api/reports/department")
@require_auth
def report_department():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    month = parse_int(request.args.get("month"))
    year = parse_int(request.args.get("year"))
    if month is None or year is None:
        return error_response("month and year are required", 400)

    with get_connection() as conn:
        rows = conn.execute(
            """
            select p.*, e.department
            from payroll p
            join employees e on e.id = p.employee_id
            where p.month = ? and p.year = ?
            """,
            (month, year),
        ).fetchall()

    by_department: dict[str, dict[str, Any]] = {}
    for row in rows:
        department = str(row["department"])
        if department not in by_department:
            by_department[department] = {
                "department": department,
                "employeeCount": 0,
                "totalGrossSalary": 0.0,
                "totalNetSalary": 0.0,
                "totalBonus": 0.0,
                "totalOvertimePay": 0.0,
                "totalTaxDeduction": 0.0,
            }
        item = by_department[department]
        item["employeeCount"] += 1
        item["totalGrossSalary"] += float(row["gross_salary"])
        item["totalNetSalary"] += float(row["net_salary"])
        item["totalBonus"] += float(row["bonus"] or 0)
        item["totalOvertimePay"] += float(row["overtime_pay"] or 0)
        item["totalTaxDeduction"] += float(row["tax_deduction"] or 0)

    result = []
    for item in by_department.values():
        employee_count = int(item["employeeCount"])
        total_net_salary = round2(float(item["totalNetSalary"]))
        result.append(
            {
                "department": item["department"],
                "employeeCount": employee_count,
                "totalGrossSalary": round2(float(item["totalGrossSalary"])),
                "totalNetSalary": total_net_salary,
                "totalBonus": round2(float(item["totalBonus"])),
                "totalOvertimePay": round2(float(item["totalOvertimePay"])),
                "totalTaxDeduction": round2(float(item["totalTaxDeduction"])),
                "avgNetSalary": round2(total_net_salary / employee_count) if employee_count > 0 else 0,
            }
        )
    result.sort(key=lambda x: x["totalNetSalary"], reverse=True)
    return jsonify(result)


@app.get("/api/reports/yearly")
@require_auth
def report_yearly():
    forbidden = require_admin_role()
    if forbidden:
        return forbidden
    year = parse_int(request.args.get("year"))
    if year is None:
        return error_response("year is required", 400)

    with get_connection() as conn:
        rows = conn.execute("select * from payroll where year = ?", (year,)).fetchall()

    by_month: dict[int, dict[str, Any]] = {}
    for row in rows:
        month = int(row["month"])
        if month not in by_month:
            by_month[month] = {
                "month": month,
                "year": year,
                "totalNetSalary": 0.0,
                "totalEmployeesPaid": 0,
                "totalTaxDeduction": 0.0,
                "totalBonus": 0.0,
                "totalOvertimePay": 0.0,
            }
        entry = by_month[month]
        entry["totalNetSalary"] += float(row["net_salary"])
        entry["totalEmployeesPaid"] += 1
        entry["totalTaxDeduction"] += float(row["tax_deduction"] or 0)
        entry["totalBonus"] += float(row["bonus"] or 0)
        entry["totalOvertimePay"] += float(row["overtime_pay"] or 0)

    result = [
        {
            "month": item["month"],
            "year": item["year"],
            "totalNetSalary": round2(float(item["totalNetSalary"])),
            "totalEmployeesPaid": int(item["totalEmployeesPaid"]),
            "totalTaxDeduction": round2(float(item["totalTaxDeduction"])),
            "totalBonus": round2(float(item["totalBonus"])),
            "totalOvertimePay": round2(float(item["totalOvertimePay"])),
        }
        for item in by_month.values()
    ]
    result.sort(key=lambda x: x["month"])
    return jsonify(result)


@app.get("/")
def serve_index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.get("/<path:path>")
def serve_static(path: str):
    if path.startswith("api/"):
        return error_response("Not found", 404)
    target = FRONTEND_DIR / path
    if target.exists() and target.is_file():
        return send_from_directory(FRONTEND_DIR, path)
    return send_from_directory(FRONTEND_DIR, "index.html")


def main():
    try:
        init_db()
    except pymysql.err.OperationalError as exc:
        from db import DB_HOST, DB_NAME, DB_PORT, DB_USER

        print("Could not connect to the MySQL database.", file=sys.stderr)
        print(f"  {exc}", file=sys.stderr)
        print(
            f"  Tried {DB_USER}@{DB_HOST}:{DB_PORT}/{DB_NAME}. "
            "Set DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD "
            "(see python-backend/README.md), then run again.",
            file=sys.stderr,
        )
        raise SystemExit(1)

    port = parse_int(os.environ.get("PYTHON_BACKEND_PORT")) or 5000
    app.run(host="0.0.0.0", port=port, debug=False)


if __name__ == "__main__":
    main()
