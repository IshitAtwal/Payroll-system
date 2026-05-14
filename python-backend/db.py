from __future__ import annotations

import os
from typing import Any

import pymysql
import pymysql.cursors
import pymysql.err

# ---------------------------------------------------------------------------
# AWS RDS / MySQL connection parameters – set these as environment variables
# ---------------------------------------------------------------------------
DB_HOST = os.environ.get("DB_HOST", "localhost")
DB_PORT = int(os.environ.get("DB_PORT", "3306"))
DB_NAME = os.environ.get("DB_NAME", "payroll")
DB_USER = os.environ.get("DB_USER", "admin")
DB_PASSWORD = os.environ.get("DB_PASSWORD", "")


class _CursorWrapper:
    """Thin wrapper around a PyMySQL DictCursor that mimics sqlite3's cursor API."""

    def __init__(self, cursor: Any) -> None:
        self._cursor = cursor

    @property
    def lastrowid(self) -> int | None:
        return self._cursor.lastrowid

    @property
    def rowcount(self) -> int:
        return self._cursor.rowcount

    def fetchone(self) -> dict[str, Any] | None:
        return self._cursor.fetchone()

    def fetchall(self) -> list[dict[str, Any]]:
        return self._cursor.fetchall()


class ConnectionWrapper:
    """Wraps a PyMySQL connection to expose a SQLite-compatible interface.

    Key behaviours preserved:
    - ``conn.execute(sql, params)`` works directly (no explicit cursor needed).
    - ``?`` placeholders are automatically converted to ``%s`` for MySQL.
    - ``with get_connection() as conn:`` commits on success, rolls back on error,
      and closes the connection on exit.
    """

    def __init__(self, conn: Any) -> None:
        self._conn = conn

    def execute(self, sql: str, params: tuple = ()) -> _CursorWrapper:
        sql = sql.replace("?", "%s")
        cursor = self._conn.cursor(pymysql.cursors.DictCursor)
        cursor.execute(sql, params or ())
        return _CursorWrapper(cursor)

    def executemany(self, sql: str, params_list: list) -> _CursorWrapper:
        sql = sql.replace("?", "%s")
        cursor = self._conn.cursor(pymysql.cursors.DictCursor)
        cursor.executemany(sql, params_list)
        return _CursorWrapper(cursor)

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()

    def __enter__(self) -> "ConnectionWrapper":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> bool:
        if exc_type is None:
            self._conn.commit()
        else:
            self._conn.rollback()
        self._conn.close()
        return False


def get_connection() -> ConnectionWrapper:
    conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        database=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD,
        charset="utf8mb4",
        autocommit=False,
    )
    return ConnectionWrapper(conn)


def init_db() -> None:
    """Create all tables and triggers in MySQL (idempotent)."""
    conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        database=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD,
        charset="utf8mb4",
        autocommit=True,
    )
    try:
        with conn.cursor() as cursor:
            # ------------------------------------------------------------------
            # Tables (employees must come before users because of the FK)
            # ------------------------------------------------------------------
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS employees (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  employee_code VARCHAR(100) UNIQUE,
                  name VARCHAR(255) NOT NULL,
                  email VARCHAR(255) NOT NULL UNIQUE,
                  department VARCHAR(255) NOT NULL,
                  position VARCHAR(255) NOT NULL,
                  base_salary DOUBLE NOT NULL,
                  tax_rate DOUBLE NOT NULL DEFAULT 10,
                  pf_rate DOUBLE NOT NULL DEFAULT 5,
                  health_insurance_rate DOUBLE NOT NULL DEFAULT 1.5,
                  overtime_rate DOUBLE NOT NULL DEFAULT 0,
                  paid_leave_balance INT NOT NULL DEFAULT 1,
                  join_date VARCHAR(20) NOT NULL,
                  status VARCHAR(50) NOT NULL DEFAULT 'active',
                  phone VARCHAR(50),
                  bank_account VARCHAR(100),
                  tax_id VARCHAR(100),
                  address TEXT,
                  emergency_contact VARCHAR(500),
                  allowance DOUBLE NOT NULL DEFAULT 0
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS users (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  username VARCHAR(255) NOT NULL UNIQUE,
                  password VARCHAR(255) NOT NULL,
                  name VARCHAR(255) NOT NULL,
                  role VARCHAR(50) NOT NULL DEFAULT 'admin',
                  employee_id INT,
                  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE SET NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS attendance (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  employee_id INT NOT NULL,
                  date VARCHAR(20) NOT NULL,
                  status VARCHAR(50) NOT NULL,
                  is_paid_leave TINYINT NOT NULL DEFAULT 0,
                  check_in VARCHAR(10),
                  check_out VARCHAR(10),
                  hours_worked DOUBLE,
                  overtime_hours DOUBLE NOT NULL DEFAULT 0,
                  notes TEXT,
                  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
                  UNIQUE KEY uq_attendance_emp_date (employee_id, date)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS payroll (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  employee_id INT NOT NULL,
                  month INT NOT NULL,
                  year INT NOT NULL,
                  base_salary DOUBLE NOT NULL,
                  allowance DOUBLE NOT NULL DEFAULT 0,
                  bonus DOUBLE NOT NULL DEFAULT 0,
                  bonus_type VARCHAR(100),
                  days_worked DOUBLE NOT NULL DEFAULT 0,
                  total_days INT NOT NULL DEFAULT 0,
                  paid_leave_days INT NOT NULL DEFAULT 0,
                  unpaid_leave_days INT NOT NULL DEFAULT 0,
                  absent_days INT NOT NULL DEFAULT 0,
                  overtime_hours DOUBLE NOT NULL DEFAULT 0,
                  overtime_pay DOUBLE NOT NULL DEFAULT 0,
                  gross_salary DOUBLE NOT NULL,
                  taxable_income DOUBLE NOT NULL DEFAULT 0,
                  tax_rate_applied DOUBLE NOT NULL DEFAULT 0,
                  tax_deduction DOUBLE NOT NULL DEFAULT 0,
                  pf_rate_applied DOUBLE NOT NULL DEFAULT 0,
                  pf_deduction DOUBLE NOT NULL DEFAULT 0,
                  health_rate_applied DOUBLE NOT NULL DEFAULT 0,
                  health_deduction DOUBLE NOT NULL DEFAULT 0,
                  leave_deduction DOUBLE NOT NULL DEFAULT 0,
                  deductions DOUBLE NOT NULL DEFAULT 0,
                  net_salary DOUBLE NOT NULL,
                  status VARCHAR(50) NOT NULL DEFAULT 'pending',
                  paid_at VARCHAR(50),
              foreign key (employee_id) references employees(id) on delete cascade,
              unique (employee_id, month, year)
            );

            create table if not exists leaves (
              id integer primary key autoincrement,
              employee_id integer not null,
              from_date text not null,
              to_date text not null,
              reason text not null,
              status text not null default 'pending',
              admin_comment text,
              created_by_user_id integer not null,
              reviewed_by_user_id integer,
              created_at text not null,
              reviewed_at text,
              foreign key (employee_id) references employees(id) on delete cascade,
              foreign key (created_by_user_id) references users(id) on delete cascade,
              foreign key (reviewed_by_user_id) references users(id) on delete set null
            );

                  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
                  UNIQUE KEY uq_payroll_emp_month_year (employee_id, month, year)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS leaves (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  employee_id INT NOT NULL,
                  from_date VARCHAR(20) NOT NULL,
                  to_date VARCHAR(20) NOT NULL,
                  reason TEXT NOT NULL,
                  status VARCHAR(50) NOT NULL DEFAULT 'pending',
                  admin_comment TEXT,
                  created_by_user_id INT NOT NULL,
                  reviewed_by_user_id INT,
                  created_at VARCHAR(50) NOT NULL,
                  reviewed_at VARCHAR(50),
                  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
                  FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
                  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS staff_registration_requests (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  username VARCHAR(255) NOT NULL UNIQUE,
                  password VARCHAR(255) NOT NULL,
                  name VARCHAR(255) NOT NULL,
                  email VARCHAR(255) NOT NULL UNIQUE,
                  department VARCHAR(255),
                  position VARCHAR(255),
                  join_date VARCHAR(20),
                  employee_code VARCHAR(100),
                  base_salary DOUBLE NOT NULL DEFAULT 0,
                  allowance DOUBLE NOT NULL DEFAULT 0,
                  status VARCHAR(50) NOT NULL DEFAULT 'pending',
                  admin_comment TEXT,
                  created_at VARCHAR(50) NOT NULL,
                  reviewed_at VARCHAR(50),
                  reviewed_by_user_id INT,
                  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """)

            # ------------------------------------------------------------------
            # Triggers (drop-and-recreate for idempotency)
            # ------------------------------------------------------------------
            cursor.execute("DROP TRIGGER IF EXISTS trg_block_direct_staff_insert")
            cursor.execute("""
                CREATE TRIGGER trg_block_direct_staff_insert
                BEFORE INSERT ON users
                FOR EACH ROW
                BEGIN
                  IF NEW.role = 'staff' AND NOT EXISTS (
                    SELECT 1 FROM staff_registration_requests r
                    WHERE r.username = NEW.username AND r.status = 'pending'
                  ) THEN
                    SIGNAL SQLSTATE '45000'
                      SET MESSAGE_TEXT = 'Staff user creation requires approved registration workflow';
                  END IF;
                END
            """)

            cursor.execute("DROP TRIGGER IF EXISTS trg_block_direct_staff_role_update")
            cursor.execute("""
                CREATE TRIGGER trg_block_direct_staff_role_update
                BEFORE UPDATE ON users
                FOR EACH ROW
                BEGIN
                  IF NEW.role = 'staff' AND OLD.role <> 'staff' AND NOT EXISTS (
                    SELECT 1 FROM staff_registration_requests r
                    WHERE r.username = NEW.username AND r.status = 'pending'
                  ) THEN
                    SIGNAL SQLSTATE '45000'
                      SET MESSAGE_TEXT = 'Staff role assignment requires approved registration workflow';
                  END IF;
                END
            """)

            # ------------------------------------------------------------------
            # Seed default admin user if not present
            # ------------------------------------------------------------------
            cursor.execute("SELECT id FROM users WHERE username = 'admin' LIMIT 1")
            if not cursor.fetchone():
                cursor.execute(
                    "INSERT INTO users (username, password, name, role) VALUES (%s, %s, %s, %s)",
                    ("admin", "admin123", "System Administrator", "admin"),
                )
    finally:
        conn.close()
