from __future__ import annotations

from typing import Any


def employee_code_from_row(row: Any) -> str:
    return row["employee_code"] or f"EMP-{int(row['id']):04d}"


def map_employee(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "employeeCode": employee_code_from_row(row),
        "name": row["name"],
        "email": row["email"],
        "department": row["department"],
        "position": row["position"],
        "baseSalary": float(row["base_salary"]),
        "allowance": float(row["allowance"] or 0),
        "taxRate": float(row["tax_rate"] or 0),
        "pfRate": float(row["pf_rate"] or 0),
        "healthInsuranceRate": float(row["health_insurance_rate"] or 0),
        "overtimeRate": float(row["overtime_rate"] or 0),
        "paidLeaveBalance": int(row["paid_leave_balance"] or 0),
        "joinDate": row["join_date"],
        "status": row["status"],
        "phone": row["phone"],
        "bankAccount": row["bank_account"],
        "taxId": row["tax_id"],
        "address": row["address"],
        "emergencyContact": row["emergency_contact"],
    }


def map_attendance(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "employeeId": row["employee_id"],
        "employeeName": row["employee_name"],
        "date": row["date"],
        "status": row["status"],
        "isPaidLeave": bool(row["is_paid_leave"]),
        "checkIn": row["check_in"],
        "checkOut": row["check_out"],
        "hoursWorked": float(row["hours_worked"]) if row["hours_worked"] is not None else None,
        "overtimeHours": float(row["overtime_hours"] or 0),
        "notes": row["notes"],
    }


def map_payroll(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "employeeId": row["employee_id"],
        "employeeName": row["employee_name"],
        "department": row["department"],
        "month": row["month"],
        "year": row["year"],
        "baseSalary": float(row["base_salary"]),
        "allowance": float(row["allowance"] or 0),
        "bonus": float(row["bonus"] or 0),
        "bonusType": row["bonus_type"],
        "daysWorked": float(row["days_worked"] or 0),
        "totalDays": row["total_days"],
        "paidLeaveDays": row["paid_leave_days"],
        "unpaidLeaveDays": row["unpaid_leave_days"],
        "absentDays": row["absent_days"],
        "overtimeHours": float(row["overtime_hours"] or 0),
        "overtimePay": float(row["overtime_pay"] or 0),
        "grossSalary": float(row["gross_salary"]),
        "taxableIncome": float(row["taxable_income"] or 0),
        "taxRateApplied": float(row["tax_rate_applied"] or 0),
        "taxDeduction": float(row["tax_deduction"] or 0),
        "pfRateApplied": float(row["pf_rate_applied"] or 0),
        "pfDeduction": float(row["pf_deduction"] or 0),
        "healthRateApplied": float(row["health_rate_applied"] or 0),
        "healthDeduction": float(row["health_deduction"] or 0),
        "leaveDeduction": float(row["leave_deduction"] or 0),
        "deductions": float(row["deductions"] or 0),
        "netSalary": float(row["net_salary"]),
        "status": row["status"],
        "paidAt": row["paid_at"],
    }
