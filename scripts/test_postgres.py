"""Run discovery in a disposable loopback-only PostgreSQL cluster (no existing DB)."""
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile

bin_dir = Path(os.environ.get("PG_BIN") or Path(shutil.which("initdb") or "initdb").parent)
with tempfile.TemporaryDirectory(prefix="twiggy-pg-") as temp:
    data = Path(temp) / "db"
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    password = secrets.token_hex(24)
    pwfile = Path(temp)/"pw"
    pwfile.write_text(password)
    subprocess.run([bin_dir / "initdb", "-U", "twiggy", "-A", "scram-sha-256",
                    "--no-locale", "-E", "UTF8", "--no-sync", f"--pwfile={pwfile}", "-D", data],
                   check=True)
    pwfile.unlink()
    control = [bin_dir / "pg_ctl", "-D", data, "-w", "-t", "30"]
    subprocess.run([*control, "start", "-o", f"-h 127.0.0.1 -p {port}", "-l", Path(temp) / "server.log"], check=True)
    try:
        env = dict(os.environ, TWIGGY_TEST_PG=f"postgresql+psycopg://twiggy:{password}@127.0.0.1:{port}/postgres")
        if os.name == "nt":
            env.update(PATH=str(bin_dir)+os.pathsep+env["PATH"], PSYCOPG_IMPL="python")
        sys.exit(subprocess.call([sys.executable, "start.py", "test"], env=env))
    finally:
        subprocess.run([*control, "stop", "-m", "fast"], check=True)
