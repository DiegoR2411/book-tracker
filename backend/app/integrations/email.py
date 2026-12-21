from email.message import EmailMessage
import logging
import smtplib
from urllib.parse import urlencode

from app.core.config import settings

logger = logging.getLogger("book_tracker.email")


def build_password_reset_url(raw_token: str) -> str:
    base = settings.frontend_base_url.rstrip("/")
    return f"{base}/?{urlencode({'reset_token': raw_token})}"


def send_password_reset_email(recipient_email: str, raw_token: str) -> None:
    reset_url = build_password_reset_url(raw_token)

    if not settings.smtp_host:
        logger.info(
            "SMTP not configured; password reset link for %s: %s",
            recipient_email,
            reset_url,
        )
        return

    sender = settings.smtp_from_email or settings.smtp_user or "no-reply@booktracker.local"
    message = EmailMessage()
    message["Subject"] = "BookTracker — Password Reset"
    message["From"] = sender
    message["To"] = recipient_email
    message.set_content(
        "You requested a password reset for your BookTracker account.\n\n"
        f"Open this link to choose a new password (expires in {settings.password_reset_expire_minutes} minutes):\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email.\n"
    )

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as client:
        if settings.smtp_use_tls:
            client.starttls()
        if settings.smtp_user and settings.smtp_password:
            client.login(settings.smtp_user, settings.smtp_password)
        client.send_message(message)
