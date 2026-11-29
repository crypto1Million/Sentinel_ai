from __future__ import annotations

import asyncio
import logging

from config.logging import setup_logging
from config.settings import get_settings
from ingestion.dexscreener_worker import DexScreenerWorker
from ingestion.elysium_deployment_scanner import ElysiumDeploymentScanner
from ingestion.token_ingestion_engine import TokenIngestionEngine
from intelligence.worker import IntelligenceWorker
from realtime.bus import get_realtime_bus


logger = logging.getLogger("sentinel.worker")


async def main() -> None:
    setup_logging()
    settings = get_settings()

    pumpfun_worker = TokenIngestionEngine()
    dexscreener_worker = DexScreenerWorker()
    intelligence_worker = IntelligenceWorker()

    tasks: list[asyncio.Task] = [
        asyncio.create_task(
            intelligence_worker.run(),
            name="sentinel-event-pipeline",
        ),
        asyncio.create_task(
            pumpfun_worker.run_forever(),
            name="sentinel-pumpfun-ingestion",
        ),
        asyncio.create_task(
            dexscreener_worker.run_forever(),
            name="sentinel-dexscreener-market-data",
        ),
    ]

    if settings.ELYSIUM_RPC_URL:
        tasks.append(
            asyncio.create_task(
                ElysiumDeploymentScanner().run_forever(),
                name="sentinel-elysium-ingestion",
            )
        )

    logger.info(
        "SentinelAI workers started: %s",
        ", ".join(task.get_name() for task in tasks),
    )

    try:
        await asyncio.gather(*tasks)
    except asyncio.CancelledError:
        raise
    except Exception:
        logger.exception("A SentinelAI worker exited unexpectedly")
        raise
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()

        await asyncio.gather(
            *tasks,
            return_exceptions=True,
        )

        # TokenIngestionEngine closes PumpFunIngestor from run_forever.
        # DexScreenerWorker also closes its own clients in run_forever.
        try:
            await intelligence_worker.state_processor.state.close()
        except Exception:
            logger.exception("Failed to close canonical state Redis client")

        try:
            await get_realtime_bus().close()
        except Exception:
            logger.exception("Failed to close realtime event bus")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        logger.info("SentinelAI workers stopped by operator")
