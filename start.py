"""Run with py -3.12 start.py from the extracted project root."""

import hashlib
import os
import subprocess
import sys
import venv
from pathlib import Path

try:
    from dotenv import find_dotenv, load_dotenv

    if sys.argv[1:] != ["test"] and os.getenv("TWIGGY_SKIP_DOTENV", "") != "1":
        load_dotenv(find_dotenv(usecwd=True) or (Path(__file__).resolve().parent / ".env"), override=False)
except ImportError:
    pass

ROOT = Path(__file__).resolve().parent


def main():
    os.chdir(ROOT)
    if sys.version_info[:2] < (3, 11):
        raise SystemExit("Use Python 3.12. Try py -3.12 start.py")
    env = ROOT / ".venv"
    python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    deps = ROOT / "requirements-local.txt"
    stamp = env / "twiggy-setup.txt"
    version = hashlib.sha256(
        deps.read_bytes() + (ROOT / "requirements.txt").read_bytes()
        + (ROOT / "requirements-ml.txt").read_bytes()
    ).hexdigest()
    if not python.exists():
        print("Creating local .venv for Twiggy...", flush=True)
        venv.EnvBuilder(with_pip=True).create(env)
    if not stamp.exists() or stamp.read_text() != version:
        print(
            "Installing the dependencies in requirements-local.txt. Internet needed for first setup.",
            flush=True,
        )
        subprocess.run(
            [str(python), "-m", "pip", "install", "-r", str(deps)], check=True
        )
        stamp.write_text(version)
    args = sys.argv[1:]
    if args[:1] == ["check"]:
        cmd = ["audit.py", *args[1:]]
    elif args == ["test"]:
        cmd = ["-m", "unittest", "discover", "-s", "tests", "-t", ".", "-v"]
    elif not args:
        print(
            "Open http://127.0.0.1:8000 after server startup. Press Ctrl+C to stop.",
            flush=True,
        )
        cmd = [
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
            "--no-access-log",
        ]
    else:
        raise SystemExit("Usage: py start.py [test | check [https://your-host]]")
    try:
        return subprocess.call([str(python), *cmd])
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
