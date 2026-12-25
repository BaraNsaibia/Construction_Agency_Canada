import asyncio
import logging

from app.worker.queue import queue


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    async with queue.open_async():
        await queue.run_worker_async(concurrency=4)


asyncio.run(main())
