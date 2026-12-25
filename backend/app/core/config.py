"""Settings, read from environment variables only."""

from functools import lru_cache
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # A demonstration is on the internet like production, with sample records instead of a company's own.
    app_env: Literal["development", "test", "demonstration", "production"]
    database_url: str
    app_origins: list[str]
    public_url: str
    cookie_secure: bool = True
    files_dir: str = "/data"

    # Only a demonstration may go without a mail service. It then says so and refuses what needs an email.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_tls: Literal["none", "starttls", "tls"] = "starttls"
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = ""

    # Without a key the assistants say that they are not set up, and everything else works as usual.
    anthropic_api_key: str = ""
    assistant_model: str = "claude-opus-5-6"
    assistant_effort: Literal["low", "medium", "high", "xhigh", "max"] = "medium"
    # Tokens per day, for one person and for the whole company. What the cache serves is not counted.
    assistant_daily_tokens: int = 500_000
    assistant_daily_tokens_all: int = 5_000_000

    @property
    def is_online(self) -> bool:
        return self.app_env in ("demonstration", "production")

    @property
    def sends_email(self) -> bool:
        return bool(self.smtp_host)

    @property
    def cookie_name(self) -> str:
        # The __Host- prefix makes browsers refuse the cookie unless it is secure and tied to this exact host.
        return "__Host-session" if self.cookie_secure else "session"

    @model_validator(mode="after")
    def refuse_unsafe_settings(self) -> Self:
        problems = []
        if not self.sends_email and self.app_env != "demonstration":
            problems.append("SMTP_HOST is missing")
        if self.is_online:
            problems += self._unsafe_online()
        if problems:
            raise ValueError(f"unsafe {self.app_env} settings: " + "; ".join(problems))
        return self

    def _unsafe_online(self) -> list[str]:
        problems = []
        if not self.cookie_secure:
            problems.append("COOKIE_SECURE must be true")
        if self.sends_email and self.smtp_tls == "none":
            problems.append("SMTP_TLS must be starttls or tls")
        if not all(url.startswith("https://") for url in [self.public_url, *self.app_origins]):
            problems.append("PUBLIC_URL and APP_ORIGINS must use https")
        if self.sends_email and (not self.mail_from or ".example" in self.mail_from):
            problems.append("MAIL_FROM is missing or still the sample address")
        return problems


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
