from datetime import UTC, datetime


def now() -> datetime:
    """Moments are stored in UTC. Browsers show them in local time."""
    return datetime.now(UTC)
