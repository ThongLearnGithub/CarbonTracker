from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.enums import WalletEntryKind
from app.models import CreditWalletEntry, User
from app.schemas.wallet import WalletHistoryItem, WalletSummary

ADMIN_NOTE_PREFIX = "Admin adjustment"


def lock_user_ledger(db: Session, user_id: int) -> None:
    """Serialise ledger writes per user (SELECT ... FOR UPDATE on the user row) until commit.

    Prevents two concurrent requests from both passing a balance check, or both creating the same day's trip.
    """
    db.execute(select(User.id).where(User.id == user_id).with_for_update())


def get_balance(db: Session, user_id: int) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(CreditWalletEntry.delta), 0)).where(CreditWalletEntry.user_id == user_id)
    )


def entry_kind(trip_id: int | None, voucher_id: int | None, delta: int, note: str | None) -> WalletEntryKind:
    """What a ledger row stands for, from what it is linked to (not from the sign of its delta)."""
    if voucher_id is not None:
        return WalletEntryKind.voucher_redeemed
    if trip_id is not None:
        return WalletEntryKind.trip_earned
    if note and note.startswith(ADMIN_NOTE_PREFIX):
        return WalletEntryKind.admin_adjustment
    # Unlinked rows from before admin adjustments existed: fall back to the old sign-based reading.
    return WalletEntryKind.trip_earned if delta >= 0 else WalletEntryKind.voucher_redeemed


def kind_of(entry: CreditWalletEntry) -> WalletEntryKind:
    return entry_kind(entry.trip_id, entry.voucher_id, entry.delta, entry.note)


def is_trip_earning(entry: CreditWalletEntry) -> bool:
    """Credits earned by travelling. Manual admin adjustments are not counted as earnings."""
    return entry.delta > 0 and kind_of(entry) == WalletEntryKind.trip_earned


def credits_earned_this_week(entries: list[CreditWalletEntry], today: date) -> int:
    """Credits earned from trips in the Monday-Sunday week containing `today`."""
    start_of_week = today - timedelta(days=today.weekday())
    return sum(
        entry.delta
        for entry in entries
        if is_trip_earning(entry) and start_of_week <= entry.timestamp.date() < start_of_week + timedelta(days=7)
    )


def history_title(entry: CreditWalletEntry) -> str:
    kind = kind_of(entry)
    if kind == WalletEntryKind.voucher_redeemed:
        fallback = f"Redeemed - {entry.voucher.title}" if entry.voucher else "Voucher redeemed"
        return entry.note or fallback
    if kind == WalletEntryKind.admin_adjustment:
        return entry.note or ADMIN_NOTE_PREFIX
    return entry.note or "Trip earned"


def _history_item(entry: CreditWalletEntry) -> WalletHistoryItem:
    return WalletHistoryItem(kind=kind_of(entry), date=entry.timestamp, title=history_title(entry), amount=entry.delta)


def ledger_entries(db: Session, user_id: int) -> list[CreditWalletEntry]:
    return list(
        db.scalars(
            select(CreditWalletEntry)
            .where(CreditWalletEntry.user_id == user_id)
            .options(selectinload(CreditWalletEntry.voucher))
        )
    )


def newest_first(entries: list[CreditWalletEntry]) -> list[CreditWalletEntry]:
    # Timestamps have one-second resolution, so ties fall back to insertion order (id).
    return sorted(entries, key=lambda entry: (entry.timestamp, entry.id), reverse=True)


def get_wallet_summary(db: Session, user: User, today: date | None = None) -> WalletSummary:
    today = today or date.today()
    entries = ledger_entries(db, user.id)
    return WalletSummary(
        user_id=user.id,
        balance_credits=sum(entry.delta for entry in entries),
        credits_this_week=credits_earned_this_week(entries, today),
        credits_this_month=sum(
            entry.delta
            for entry in entries
            if is_trip_earning(entry) and (entry.timestamp.year, entry.timestamp.month) == (today.year, today.month)
        ),
        history=[_history_item(entry) for entry in newest_first(entries)],
    )
