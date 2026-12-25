"""Plain-text email over SMTP."""

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import get_settings
from app.core.errors import AppError

log = logging.getLogger("corbel.mail")


def require_email() -> None:
    """For everything that is useless without the message it sends."""
    if not get_settings().sends_email:
        raise AppError(503, "NO_EMAIL", "This demonstration sends no emails, so this does not work here.")


def _send(message: EmailMessage) -> None:
    s = get_settings()
    context = ssl.create_default_context()
    if s.smtp_tls == "tls":
        server: smtplib.SMTP = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=20, context=context)
    else:
        server = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=20)
    with server:
        if s.smtp_tls == "starttls":
            server.starttls(context=context)
        if s.smtp_user:
            server.login(s.smtp_user, s.smtp_password)
        server.send_message(message)


async def send_email(to: str, subject: str, body: str) -> None:
    if not get_settings().sends_email:
        log.info("Not sent, this demonstration has no mail service: %s", subject)
        return
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = get_settings().mail_from, to, subject
    message.set_content(body)
    await asyncio.to_thread(_send, message)
