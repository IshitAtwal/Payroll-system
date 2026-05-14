from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any


def round2(value: float) -> float:
    return round(value + 1e-9, 2)


def get_working_days_in_month(month: int, year: int) -> int:
    total = 0
    for day in range(1, 32):
        try:
            current = datetime(year, month, day)
        except ValueError:
            break
        if current.weekday() < 5:
            total += 1
    return total


def parse_time_to_hours(value: str | None) -> float | None:
    if not value:
        return None
    try:
        hours, minutes = value.split(":")
        return int(hours) + int(minutes) / 60
    except ValueError:
        return None


def derive_hours_worked(check_in: str | None, check_out: str | None, explicit_hours: Any) -> float | None:
    if explicit_hours is not None:
        return round2(float(explicit_hours))
    start = parse_time_to_hours(check_in)
    end = parse_time_to_hours(check_out)
    if start is None or end is None or end <= start:
        return None
    return round2(end - start)


def get_month_range(month: int, year: int) -> tuple[str, str]:
    start = f"{year:04d}-{month:02d}-01"
    if month == 12:
        end_dt = datetime(year + 1, 1, 1) - timedelta(days=1)
    else:
        end_dt = datetime(year, month + 1, 1) - timedelta(days=1)
    return start, end_dt.strftime("%Y-%m-%d")


def compute_payroll(employee: Any, attendance_rows: list[Any], month: int, year: int, bonus: float = 0) -> dict[str, Any]:
    working_days = get_working_days_in_month(month, year)
    monthly_base = float(employee["base_salary"])
    allowance = float(employee["allowance"] or 0)
    overtime_rate = float(employee["overtime_rate"] or 0)
    tax_rate = float(employee["tax_rate"] or 10)
    pf_rate = float(employee["pf_rate"] or 5)
    health_rate = float(employee["health_insurance_rate"] or 1.5)

    breakdown = {"present": 0, "absent": 0, "halfDay": 0, "paidLeave": 0, "unpaidLeave": 0}
    payable_days = 0.0
    overtime_hours = 0.0

    for row in attendance_rows:
        status = row["status"]
        if status == "present":
            breakdown["present"] += 1
            payable_days += 1
        elif status == "half_day":
            breakdown["halfDay"] += 1
            payable_days += 0.5
        elif status == "leave":
            if row["is_paid_leave"]:
                breakdown["paidLeave"] += 1
                payable_days += 1
            else:
                breakdown["unpaidLeave"] += 1
        else:
            breakdown["absent"] += 1
        overtime_hours += float(row["overtime_hours"] or 0)

    daily_rate = monthly_base / working_days if working_days else 0
    leave_units = breakdown["absent"] + breakdown["unpaidLeave"]
    leave_deduction = round2(daily_rate * leave_units)
    overtime_pay = round2(overtime_hours * overtime_rate)
    gross_salary = round2(monthly_base + allowance + overtime_pay)
    taxable_income = round2(max(gross_salary - leave_deduction + bonus, 0))
    tax_deduction = round2(taxable_income * tax_rate / 100)
    pf_deduction = round2(taxable_income * pf_rate / 100)
    health_deduction = round2(taxable_income * health_rate / 100)
    deductions = round2(leave_deduction + tax_deduction + pf_deduction + health_deduction)
    net_salary = round2(taxable_income - tax_deduction - pf_deduction - health_deduction)

    return {
        "workingDays": working_days,
        "payableDays": round2(payable_days),
        "paidLeaveDays": breakdown["paidLeave"],
        "unpaidLeaveDays": breakdown["unpaidLeave"],
        "absentDays": breakdown["absent"],
        "overtimeHours": round2(overtime_hours),
        "overtimePay": overtime_pay,
        "grossSalary": gross_salary,
        "taxableIncome": taxable_income,
        "taxRateApplied": round2(tax_rate),
        "taxDeduction": tax_deduction,
        "pfRateApplied": round2(pf_rate),
        "pfDeduction": pf_deduction,
        "healthRateApplied": round2(health_rate),
        "healthDeduction": health_deduction,
        "leaveDeduction": leave_deduction,
        "deductions": deductions,
        "netSalary": net_salary,
        "attendanceBreakdown": breakdown,
        "baseSalary": monthly_base,
        "allowance": allowance,
        "bonus": round2(bonus),
    }
