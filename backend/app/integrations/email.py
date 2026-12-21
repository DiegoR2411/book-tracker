from email.message import EmailMessage
import json
import logging
import smtplib
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import settings

logger = logging.getLogger("book_tracker.email")
RESEND_API_URL = "https://api.resend.com/emails"


def build_password_reset_url(raw_token: str) -> str:
    base = settings.frontend_base_url.rstrip("/")
    return f"{base}/?{urlencode({'reset_token': raw_token})}"


def _send_via_resend(recipient_email: str, subject: str, body_text: str) -> None:
    sender = settings.smtp_from_email or "BookTracker <onboarding@resend.dev>"
    payload = json.dumps(
        {
            "from": sender,
            "to": [recipient_email],
            "subject": subject,
            "text": body_text,
        }
    ).encode("utf-8")
    request = Request(
        RESEND_API_URL,
        data=payload,
        headers={
            "Authorization": f"Bearer {settings.resend_api_key}",
            "Content-Type": "application/json",
            "User-Agent": "BookTracker/1.0",
        },
        method="POST",
    )
    with urlopen(request, timeout=10) as response:
        response.read()


def send_password_reset_email(recipient_email: str, raw_token: str) -> None:
    reset_url = build_password_reset_url(raw_token)
    subject = "BookTracker — Password Reset"
    body_text = (
        "You requested a password reset for your BookTracker account.\n\n"
        f"Open this link to choose a new password (expires in {settings.password_reset_expire_minutes} minutes):\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email.\n"
    )

    if settings.resend_api_key:
        _send_via_resend(recipient_email, subject, body_text)
        return

    if not settings.smtp_host:
        logger.info(
            "Email provider not configured; password reset link for %s: %s",
            recipient_email,
            reset_url,
        )
        return

    sender = settings.smtp_from_email or settings.smtp_user or "no-reply@booktracker.local"
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = sender
    message["To"] = recipient_email
    message.set_content(body_text)

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as client:
        if settings.smtp_use_tls:
            client.starttls()
        if settings.smtp_user and settings.smtp_password:
            client.login(settings.smtp_user, settings.smtp_password)
        client.send_message(message)
