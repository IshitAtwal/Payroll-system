# Python Backend (Flask + MySQL / AWS RDS)

## Run

```powershell
cd python-backend
python -m pip install -r requirements.txt
python app.py
```

The app runs on `http://127.0.0.1:5000` by default. Flask serves both the API
(`/api/*`) and the frontend (from `../auto-payroll`), so no separate frontend
server is needed. From the repo root you can also run `python run.py`, which
starts the app and opens it in your browser.

Default login:
- `username`: `admin`
- `password`: `admin123`

## AWS RDS Configuration

Set the following environment variables before starting the backend.
These map to your RDS MySQL instance:

| Variable      | Description                              | Default     |
|---------------|------------------------------------------|-------------|
| `DB_HOST`     | RDS endpoint (e.g. `mydb.xxxx.rds.amazonaws.com`) | `localhost` |
| `DB_PORT`     | MySQL port                               | `3306`      |
| `DB_NAME`     | Database / schema name                   | `payroll`   |
| `DB_USER`     | Master username                          | `admin`     |
| `DB_PASSWORD` | Master password                          | *(empty)*   |

**Example (Linux / EC2 / ECS):**
```bash
export DB_HOST=mydb.xxxx.us-east-1.rds.amazonaws.com
export DB_PORT=3306
export DB_NAME=payroll
export DB_USER=admin
export DB_PASSWORD=yourpassword
export PAYROLL_SECRET_KEY=a-strong-random-secret
python app.py
```

**Example (Windows PowerShell):**
```powershell
$env:DB_HOST = "mydb.xxxx.us-east-1.rds.amazonaws.com"
$env:DB_PORT = "3306"
$env:DB_NAME = "payroll"
$env:DB_USER = "admin"
$env:DB_PASSWORD = "yourpassword"
$env:PAYROLL_SECRET_KEY = "a-strong-random-secret"
python app.py
```

## Notes

- The database schema (tables + triggers) is created automatically on first run via `init_db()`.
- The RDS instance must be reachable from the application host (check Security Group inbound rules on port 3306).
- Create the database/schema on RDS before starting: `CREATE DATABASE payroll CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
- To change the port: set `PYTHON_BACKEND_PORT` (or pass `--port` to `run.py`).
