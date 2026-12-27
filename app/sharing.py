"""Order slips by email and read-only tracking links for the people an order is for.

Nothing here can place, change or cancel an order. A tracking link shows one order's status and
dishes and nothing private (no address, phone or email). Mail goes out only when the server has
SMTP settings; without them every function says "not_configured" and nothing is sent.
"""
import hashlib
import hmac
import html
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage

from sqlalchemy import select

from . import orders as order_store
from .migrations import orders, saved_recipients, transaction, users

log = logging.getLogger("twiggy.share")
SIGNATURE_CHARS = 32       # 128 bits of the HMAC, hex
SMTP_TIMEOUT_S = 10
PROCESS_KEY = os.urandom(32)   # used only when no secret is configured: links then last until a restart


def _key():
    secret = os.getenv("PREVIEW_SECRET", "").strip() or os.getenv("SESSION_SECRET", "").strip()
    return hashlib.sha256(("track/v1/" + secret).encode()).digest() if secret else PROCESS_KEY


def track_token(order_id):
    """`<order id>.<signature>`: only this server can make one, and it names exactly one order."""
    return order_id + "." + hmac.new(_key(), order_id.encode(), hashlib.sha256).hexdigest()[:SIGNATURE_CHARS]


def order_for_token(token):
    order_id, _, signature = str(token or "").rpartition(".")
    if not order_id or not hmac.compare_digest(track_token(order_id), order_id + "." + signature):
        return None
    with transaction() as db:
        uid = db.scalar(select(orders.c.user_id).where(orders.c.id == order_id))
        return order_store.reconcile(db, uid, order_id).order if uid else None


def public_view(order):
    """What a tracking link may show. The address, phone and email of anyone are deliberately absent."""
    band = order.cart.eta_band or {}
    return dict(
        order_id=order.order_id, status=order.status, simulated=True, placed_at=order.created,
        for_name=(order.recipient_name or "").split(" ")[0] or None, city=order.delivery_city,
        items=[dict(name=d.name, quantity=d.quantity, price=d.price) for d in order.cart.lines],
        total=order.cart.total, eta_low=band.get("eta_low", order.cart.eta_min), eta_high=band.get("eta_high", order.cart.eta_min),
        timeline=[dict(status=e.status, at=e.at) for e in order.events])


def render_page(view):
    """A small self-refreshing page. Every value is escaped: dish and kitchen text is untrusted data."""
    e = lambda v: html.escape(str(v))
    rows = "".join(f"<li>{e(i['quantity'])} × {e(i['name'])} <span>₹{e(i['price'])}</span></li>" for i in view["items"])
    steps = "".join(f"<li>{e(s['status'].replace('_', ' ').title())}</li>" for s in view["timeline"])
    who = f" for {e(view['for_name'])}" if view.get("for_name") else ""
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="20">
<meta name="robots" content="noindex"><title>Twiggy order {e(view['order_id'])}</title>
<style>body{{font:16px/1.5 system-ui,sans-serif;margin:0;background:#1b1622;color:#f4eef8}}
main{{max-width:520px;margin:0 auto;padding:24px 16px}}h1{{font-size:1.25rem;margin:0 0 4px}}
.status{{display:inline-block;padding:6px 12px;border-radius:999px;background:#ff733d;color:#1b1622;font-weight:700}}
ul{{padding-left:18px}}li span{{opacity:.75;margin-left:6px}}small{{opacity:.7}}</style></head><body><main>
<h1>Twiggy order{who}</h1><p><span class="status">{e(view['status'].replace('_', ' '))}</span></p>
<p>Expected in {e(view['eta_low'])} to {e(view['eta_high'])} minutes from ordering{', ' + e(view['city']) if view.get('city') else ''}.</p>
<ul>{rows}</ul><p>Total ₹{e(view['total'])}</p><p>So far:</p><ul>{steps}</ul>
<small>Simulated delivery for a contest demo. This page refreshes every 20 seconds and shows no address or phone number.</small>
</main></body></html>"""


def base_url(request):
    """Where a recipient's browser can reach this app: PUBLIC_BASE_URL when set, else the address this request used."""
    fixed = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    if fixed:
        return fixed
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    scheme = request.headers.get("x-forwarded-proto") or request.url.scheme
    return f"{scheme.split(',')[0].strip()}://{host.split(',')[0].strip()}"


def track_link(request, order_id):
    # Under /api/ on purpose: a front end that forwards only /api and /mcp to this server still reaches it.
    return f"{base_url(request)}/api/track/{track_token(order_id)}"


def mail_configured():
    return all(os.getenv(k, "").strip() for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"))


def send_mail(to, subject, body):
    """Returns "sent", "not_configured" or "failed". Never raises, and never reports success it did not see."""
    if not mail_configured():
        return "not_configured"
    message = EmailMessage()
    message["From"] = os.getenv("MAIL_FROM", "").strip() or os.environ["SMTP_USER"]
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    try:
        with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "587") or 587), timeout=SMTP_TIMEOUT_S) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            smtp.send_message(message)
        return "sent"
    except (smtplib.SMTPException, OSError, ValueError) as exc:
        log.warning("mail_failed type=%s", type(exc).__name__)     # the type only: no address, no content
        return "failed"


def owner_email(uid):
    with transaction() as db:
        return db.scalar(select(users.c.email).where(users.c.id == uid))


def recipient_email(uid, name):
    with transaction() as db:
        return db.scalar(select(saved_recipients.c.email).where(
            saved_recipients.c.user_id == uid, saved_recipients.c.recipient_name == name))


def slip_text(order, link, owner):
    lines = "\n".join(f"  {d.quantity} x {d.name}  Rs {d.price}" for d in order.cart.lines)
    return (f"Hello {order.recipient_name or ''},\n\n{owner or 'Someone'} ordered food for you on Twiggy Genie.\n\n"
            f"{lines}\n  Total Rs {order.cart.total}\n\nTrack it here (no sign-in needed):\n{link}\n\n"
            "This is a simulated order from a contest demo. No money was charged.\n")


def saved_notice_text(name, owner, relation, city):
    return (f"Hello {name},\n\n{owner or 'A Twiggy Genie user'} saved you as a recipient"
            f"{' (' + relation + ')' if relation else ''} on Twiggy Genie, so they can order food for you in {city}.\n\n"
            "Only your name, city and the details they typed are stored on their account. If this was a mistake, "
            "ask them to remove you from their saved recipients.\n\nThis is a contest demo; no real orders or payments happen.\n")


def install(app):
    from fastapi import HTTPException, Request
    from fastapi.responses import HTMLResponse
    from starlette.concurrency import run_in_threadpool

    @app.get("/api/track/{token}")
    async def track(request: Request, token: str):
        order = await run_in_threadpool(order_for_token, token)
        if not order:
            raise HTTPException(404, "This tracking link is not valid.")
        view = public_view(order)
        if "text/html" in request.headers.get("accept", ""):
            return HTMLResponse(render_page(view), headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
        return view
