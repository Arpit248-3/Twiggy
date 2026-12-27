import os
import sys
import tarfile
import tempfile
from pathlib import Path

if os.getenv("VERCEL"):
    if not os.getenv("DATABASE_URL") or not os.getenv("SESSION_SECRET"):
        raise RuntimeError("Vercel requires DATABASE_URL and SESSION_SECRET.")
    if os.getenv("VERCEL_ENV") == "preview":
        host = os.environ["VERCEL_URL"]
        os.environ["PUBLIC_HOSTS"] = host
        os.environ["PUBLIC_BASE_URL"] = "https://" + host
    elif not os.getenv("PUBLIC_HOSTS"):
        raise RuntimeError("Set PUBLIC_HOSTS for production.")
    os.environ.setdefault("TWIGGY_SEED_URL", "https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip")
    # Native extensions need real files. Keep the unpacked libraries for this worker.
    archive = Path(__file__).resolve().parents[1] / "data" / "ml.tar.gz"
    ml_dir = tempfile.mkdtemp(prefix="twiggy-ml-")
    with tarfile.open(archive, "r:gz") as bundle:
        bundle.extractall(ml_dir, filter="data")
    sys.path.insert(0, ml_dir)

from app.main import app
