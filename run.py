from __future__ import annotations

import argparse
import os
import socket
import subprocess
import sys
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "python-backend"
FRONTEND_DIR = ROOT / "auto-payroll"


def is_port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        return sock.connect_ex((host, port)) != 0


def pick_port(host: str, preferred_port: int, max_tries: int = 20) -> int:
    if is_port_free(host, preferred_port):
        return preferred_port
    for offset in range(1, max_tries + 1):
        candidate = preferred_port + offset
        if is_port_free(host, candidate):
            return candidate
    raise RuntimeError(
        f"Could not find a free port near {preferred_port}. Tried up to {preferred_port + max_tries}."
    )


def start_process(cmd: list[str], cwd: Path, env: dict[str, str] | None = None) -> subprocess.Popen:
    return subprocess.Popen(cmd, cwd=str(cwd), env=env)


def terminate_process(proc: subprocess.Popen) -> None:
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


def main() -> int:
    parser = argparse.ArgumentParser(description="Run backend and frontend servers together.")
    parser.add_argument("--backend-port", type=int, default=5000, help="Backend port (default: 5000)")
    parser.add_argument("--frontend-port", type=int, default=5500, help="Frontend static server port (default: 5500)")
    args = parser.parse_args()

    if not BACKEND_DIR.exists():
        print(f"Missing backend directory: {BACKEND_DIR}", file=sys.stderr)
        return 1
    if not FRONTEND_DIR.exists():
        print(f"Missing frontend directory: {FRONTEND_DIR}", file=sys.stderr)
        return 1

    try:
        backend_port = pick_port("127.0.0.1", args.backend_port)
        frontend_port = pick_port("127.0.0.1", args.frontend_port)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    if backend_port != args.backend_port:
        print(f"Preferred backend port {args.backend_port} is busy. Using {backend_port} instead.")
    if frontend_port != args.frontend_port:
        print(f"Preferred frontend port {args.frontend_port} is busy. Using {frontend_port} instead.")

    backend_env = os.environ.copy()
    backend_env["PYTHON_BACKEND_PORT"] = str(backend_port)

    backend_cmd = [sys.executable, "app.py"]
    frontend_cmd = [
        sys.executable,
        "-m",
        "uvicorn",
        "frontend_server:app",
        "--host",
        "127.0.0.1",
        "--port",
        str(frontend_port),
    ]

    print(f"Starting backend: http://127.0.0.1:{backend_port}")
    print(f"Starting frontend: http://127.0.0.1:{frontend_port}")
    print("Press Ctrl+C to stop both servers.")

    backend_proc = start_process(backend_cmd, BACKEND_DIR, env=backend_env)
    frontend_proc = start_process(frontend_cmd, ROOT)

    try:
        while True:
            if backend_proc.poll() is not None:
                print("Backend stopped. Shutting down frontend...")
                break
            if frontend_proc.poll() is not None:
                print("Frontend stopped. Shutting down backend...")
                break
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nStopping servers...")
    finally:
        terminate_process(frontend_proc)
        terminate_process(backend_proc)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
