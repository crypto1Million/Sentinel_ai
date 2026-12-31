"""Where each piece of Trackers data comes from."""

from __future__ import annotations

from config.settings import get_settings

settings = get_settings()

EVM_CHAINS = ("base", "ethereum", "bnb", "robinhood")

DEXSCREENER_CHAIN = {"solana": "solana", "base": "base", "ethereum": "ethereum", "bnb": "bsc", "robinhood": "robinhood"}
GMGN_CHAIN = {"solana": "sol", "base": "base", "ethereum": "eth", "bnb": "bsc", "robinhood": "robinhood"}
ALCHEMY_NETWORK = {"base": "base-mainnet", "ethereum": "eth-mainnet", "bnb": "bnb-mainnet", "robinhood": "robinhood-mainnet"}
EXPLORER_TX = {
    "solana": "https://solscan.io/tx/",
    "base": "https://basescan.org/tx/",
    "ethereum": "https://etherscan.io/tx/",
    "bnb": "https://bscscan.com/tx/",
    "robinhood": "https://robinhoodchain.blockscout.com/tx/",
}

# Free public endpoints, used when you have not set your own. They are rate limited.
PUBLIC_RPC = {
    "solana": "https://api.mainnet-beta.solana.com",
    "base": "https://mainnet.base.org",
    "ethereum": "https://ethereum-rpc.publicnode.com",
    "bnb": "https://bsc-dataseed.bnbchain.org",
    "robinhood": "https://rpc.mainnet.chain.robinhood.com",
}

ALCHEMY_URL = "https://{network}.g.alchemy.com/v2/{key}"
X_API_URL = "https://api.x.com"
GMGN_API_URL = "https://openapi.gmgn.ai"

# Tokens that count as "money" in a swap rather than as the thing being traded.
SOL_MINT = "So11111111111111111111111111111111111111112"
SOLANA_STABLES = {
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",  # USDC
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",  # USDT
}
EVM_WRAPPED = {
    "ethereum": "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    "base": "0x4200000000000000000000000000000000000006",
    "bnb": "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",
}
EVM_STABLES = {
    "ethereum": {"0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", "0xdac17f958d2ee523a2206206994597c13d831ec7"},
    "base": {"0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"},
    "bnb": {"0x55d398326f99059ff775485246999027b3197955", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"},
}
# No verified contract list for Robinhood Chain yet, so it is matched by symbol.
ROBINHOOD_WRAPPED_SYMBOLS = {"WETH"}
ROBINHOOD_STABLE_SYMBOLS = {"USDG", "USDC"}


def dexscreener_url() -> str:
    return settings.DEXSCREENER_API_URL.rstrip("/").removesuffix("/latest")


def solana_rpc() -> tuple[str, str]:
    """Returns (url, kind) where kind is custom, helius or public."""
    if settings.SOLANA_RPC_URL:
        return settings.SOLANA_RPC_URL, "custom"
    if settings.HELIUS_API_KEY:
        return f"{settings.HELIUS_HTTP_URL.rstrip('/')}/?api-key={settings.HELIUS_API_KEY}", "helius"
    return PUBLIC_RPC["solana"], "public"


def evm_rpc(chain: str) -> str:
    own = {
        "base": settings.BASE_RPC_URL,
        "ethereum": settings.ETHEREUM_RPC_URL,
        "bnb": settings.BNB_RPC_URL,
        "robinhood": settings.ROBINHOOD_RPC_URL,
    }[chain]
    return own or PUBLIC_RPC[chain]


def alchemy_url(chain: str) -> str | None:
    if not settings.ALCHEMY_API_KEY:
        return None
    return ALCHEMY_URL.format(network=ALCHEMY_NETWORK[chain], key=settings.ALCHEMY_API_KEY)
