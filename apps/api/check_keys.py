"""Shows which keys Sentinel reads from .env and whether each provider accepts them.

Save as apps/api/check_keys.py, then from apps/api run:  python check_keys.py
It prints names and results only, never your keys.
"""

import asyncio
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "src"))
sys.dont_write_bytecode = True

ENV = HERE / ".env"
TRACKERS_USES = {
    "SOLANA_RPC_URL", "HELIUS_API_KEY", "HELIUS_HTTP_URL", "ALCHEMY_API_KEY", "BASE_RPC_URL", "ETHEREUM_RPC_URL",
    "BNB_RPC_URL", "ROBINHOOD_RPC_URL", "DEXSCREENER_API_URL", "X_BEARER_TOKEN", "GMGN_API_KEY",
    "CORS_ORIGINS", "HTTP_TIMEOUT_SECONDS", "HTTP_CONNECT_TIMEOUT_SECONDS",
}


def env_names(path: Path) -> dict[str, bool]:
    """Name -> has a value. Values are not kept."""
    names = {}
    for line in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        names[name.strip().removeprefix("export ")] = bool(value.strip().strip("\"'"))
    return names


async def main() -> None:
    try:
        from config.settings import Settings, get_settings
        from trackers import callouts, social, sources, tokens
        from trackers.net import UpstreamError, rpc
    except ModuleNotFoundError as exc:
        sys.exit(f"Missing module '{exc.name}'. Unzip sentinel-trackers-backend.zip and run: pip install -r requirements.txt")

    if Path.cwd() != HERE:
        sys.exit(f"Run this from {HERE}, because .env is read from the current folder.")

    print(f"apps/api/.env: {'found' if ENV.exists() else 'NOT FOUND (no keys are being read)'}")
    mine = env_names(ENV) if ENV.exists() else {}
    for name, filled in mine.items():
        if not filled:
            continue
        if name not in Settings.model_fields:
            print(f"  NOT READ   {name}  (no setting has this name; check the spelling)")
        elif name in TRACKERS_USES:
            print(f"  used       {name}")
        else:
            print(f"  loaded     {name}  (Trackers does not use it)")

    for other in (HERE.parent.parent / ".env", HERE.parent / "web" / ".env", HERE.parent / "web" / ".env.local"):
        if other.exists():
            stray = sorted(n for n, filled in env_names(other).items() if filled and n in TRACKERS_USES and not mine.get(n))
            if stray:
                print(f"  WRONG FILE {', '.join(stray)} is in {other}; move it to apps/api/.env")

    settings = get_settings()
    if settings.SOLANA_RPC_URL and settings.HELIUS_API_KEY:
        print("  NOTE       SOLANA_RPC_URL is set, so HELIUS_API_KEY is ignored. Clear it to use Helius.")

    async def test(label, call):
        try:
            detail = await call()
            print(f"  OK         {label}{detail or ''}")
        except UpstreamError as exc:
            print(f"  FAILED     {label}: {exc}")
        except Exception as exc:  # the message could contain a URL with a key
            print(f"  FAILED     {label}: {type(exc).__name__}")

    def skip(label, name):
        print(f"  MISSING    {label}: {name} is empty")

    print("\nLive test")
    url, kind = sources.solana_rpc()

    async def solana():
        await rpc("Solana RPC", url, "getMultipleAccounts", [[sources.SOL_MINT]])

    await test({"custom": "Solana (your SOLANA_RPC_URL)", "helius": "Solana (Helius)", "public": "Solana (public server, no key)"}[kind], solana)

    for chain in sources.EVM_CHAINS:
        async def balance(address=sources.evm_rpc(chain)):
            await rpc("RPC", address, "eth_getBalance", ["0x" + "0" * 40, "latest"])

        await test(f"{chain} RPC", balance)
        if settings.ALCHEMY_API_KEY:
            async def alchemy(address=sources.alchemy_url(chain)):
                await rpc("Alchemy", address, "eth_getBalance", ["0x" + "0" * 40, "latest"])

            await test(f"{chain} Alchemy", alchemy)
    if not settings.ALCHEMY_API_KEY:
        skip("Alchemy (EVM trades)", "ALCHEMY_API_KEY")

    async def dexscreener():
        if not await tokens.lookup("solana", [sources.SOL_MINT]):
            raise UpstreamError("no data came back. Check your internet connection.")

    await test("DexScreener (no key needed)", dexscreener)

    if settings.X_BEARER_TOKEN:
        async def x():
            await social._search("from:zz_sntl_chk_0", None)  # matches nothing, so no posts are billed

        await test("X API", x)
    else:
        skip("X posts", "X_BEARER_TOKEN")

    if settings.GMGN_API_KEY:
        async def gmgn():
            await callouts._post("/v1/callout/global", {"chains": ["sol"], "limit": 1})

        await test("GMGN callouts", gmgn)
    else:
        skip("GMGN callouts", "GMGN_API_KEY")


if __name__ == "__main__":
    asyncio.run(main())
