"""Manual warming against an explicitly configured database and provider."""
import asyncio
import os
import sys
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

if __name__=="__main__":
    if not os.getenv("DATABASE_URL"):
        raise SystemExit("Provide DATABASE_URL for an initialized Twiggy database.")
    from app.ml_allergens import warm_embeddings
    ready=asyncio.run(warm_embeddings())
    print("Embedding cache ready" if ready else "Incomplete cache. Offline model remains active.")
    sys.exit(0 if ready else 2)
