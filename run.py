from __future__ import annotations

import argparse
import os
import socket
import subprocess
import sys
import webbrowser
from pathlib import Path


ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "python-backend"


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


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run the payroll app (Flask serves both the API and the frontend)."
    )
    parser.add_argument("--port", type=int, default=5000, help="Server port (default: 5000)")
    parser.add_argument("--no-browser", action="store_true", help="Do not open the browser automatically.")
    args = parser.parse_args()

    if not BACKEND_DIR.exists():
        print(f"Missing backend directory: {BACKEND_DIR}", file=sys.stderr)
        return 1

    try:
        port = pick_port("127.0.0.1", args.port)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    if port != args.port:
        print(f"Preferred port {args.port} is busy. Using {port} instead.")

    env = os.environ.copy()
    env["PYTHON_BACKEND_PORT"] = str(port)

    url = f"http://127.0.0.1:{port}"
    print(f"Starting payroll app: {url}")
    print("Press Ctrl+C to stop.")

    if not args.no_browser:
        try:
            webbrowser.open(url)
        except Exception:
            pass

    proc = subprocess.Popen([sys.executable, "app.py"], cwd=str(BACKEND_DIR), env=env)
    try:
        return proc.wait()
    except KeyboardInterrupt:
        print("\nStopping server...")
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
