"""Single-worker loopback checks with automatic shutdown, even on failed browser tests."""
from pathlib import Path
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

import httpx
import uvicorn

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def main():
    os.environ["TWIGGY_SKIP_DOTENV"]="1"
    for name in ("MODEL_API_KEY","GROQ_API_KEY","SARVAM_API_KEY","FALLBACK_MODEL_API_KEY",
                 "BHASHINI_USER_ID","EMBEDDING_API_KEY","PUBLIC_HOSTS"):
        os.environ.pop(name,None)
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        os.environ["DATABASE_URL"]="sqlite:///"+(Path(tmp)/"qa.db").as_posix()
        from app.data import engine
        from app.main import app
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
        url="http://127.0.0.1:"+port
        # Browser navigation can reset sockets while Windows' Proactor is closing
        # transports. Use the selector for this loopback HTTP-only worker.
        loop="asyncio:SelectorEventLoop" if os.name=="nt" else "auto"
        server=uvicorn.Server(uvicorn.Config(app,workers=1,loop=loop,access_log=False,
            log_level="warning",timeout_keep_alive=2,timeout_graceful_shutdown=25))
        worker=threading.Thread(target=server.run,kwargs=dict(sockets=[sock]))
        worker.start()
        try:
            deadline=time.monotonic()+60
            while not server.started and time.monotonic()<deadline and worker.is_alive():
                time.sleep(.1)
            assert server.started
            with httpx.Client(base_url=url,trust_env=False) as client:
                rss=client.get("/api/ml/metrics").raise_for_status().json()["rss_mb"]
                print("BOOT_RSS_MB",rss,flush=True)
                assert 0<rss<220
            for args in ([sys.executable,"audit.py",url,"--require-eight"],[sys.executable,"-m","tests.live_checkout",port]):
                result=subprocess.run(args,cwd=ROOT,timeout=150)
                print(args[1],"exit",result.returncode,flush=True)
                result.check_returncode()
            npx=shutil.which("npx.cmd" if os.name=="nt" else "npx")
            result=subprocess.run([npx,"playwright","test","--workers=1","--reporter=line",*sys.argv[1:]],
                cwd=ROOT/"web",env=dict(os.environ,TWIGGY_URL=url),timeout=1100)
            print("Playwright exit",result.returncode,flush=True)
            return result.returncode
        finally:
            server.should_exit=True
            worker.join(timeout=40)
            assert not worker.is_alive(), "Uvicorn worker did not stop"
            engine.dispose()
            assert not server.server_state.tasks, "Outstanding ASGI tasks"
            assert not server.server_state.connections, "Outstanding HTTP connections"
            print("Uvicorn stopped",flush=True)


if __name__=="__main__":
    sys.exit(main())
