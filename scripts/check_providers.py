"""Ask every configured model provider one tiny question that needs a function call, and print who answers.

    .\\.venv\\Scripts\\python.exe scripts\\check_providers.py

Keys are read from .env. A key is never printed: only the provider's place in the chain, its host, its
model name, the result and the time taken. A provider that fails here will be skipped by Genie too.
"""
import asyncio
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from dotenv import find_dotenv, load_dotenv

load_dotenv(find_dotenv(usecwd=True) or (Path(__file__).resolve().parent.parent / ".env"), override=False)

from app.genie import provider_chain  # noqa: E402  (after .env is loaded)

TOOL = {"type": "function", "function": {"name": "find_food", "description": "Search the menu.", "parameters": {
    "type": "object", "properties": {"dish": {"type": "string"}}, "required": ["dish"]}}}


async def ask(http, provider):
    started = time.perf_counter()
    if provider["format"] != "chat_completions":
        return "skipped (Responses API format; tested by the app itself)", 0.0
    try:
        r = await http.post(provider["base_url"] + "/chat/completions", headers={"Authorization": "Bearer " + provider["api_key"]},
                            json={"model": provider["model"], "max_tokens": 200, "temperature": 0, "tools": [TOOL],
                                  "tool_choice": "required", "messages": [{"role": "user", "content": "mujhe dosa chahiye"}]})
        took = time.perf_counter() - started
        if r.status_code != 200:
            return f"FAILED: HTTP {r.status_code}", took
        calls = r.json()["choices"][0]["message"].get("tool_calls") or []
        return ("OK, function calling works" if calls else "ANSWERED WITHOUT A FUNCTION CALL: pick a tool-calling model"), took
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        return f"FAILED: {type(exc).__name__}", time.perf_counter() - started


async def main():
    chain = provider_chain()
    if not chain:
        print("No provider is configured. Set MODEL_API_KEY and MODEL_NAME in .env first.")
        return 1
    working = 0
    async with httpx.AsyncClient(timeout=20, trust_env=False) as http:
        for place, provider in enumerate(chain, 1):
            outcome, took = await ask(http, provider)
            working += outcome.startswith("OK")
            print(f"{place}. {provider['name']:<9} {urlparse(provider['base_url']).hostname:<42} {provider['model']:<38} {outcome}  ({took:.1f} s)")
    print(f"\n{working} of {len(chain)} providers answered with a function call.")
    return 0 if working else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
