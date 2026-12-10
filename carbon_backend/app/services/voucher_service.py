import secrets
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import VoucherStatus
from app.core.exceptions import BusinessRuleError, NotFoundError
from app.models import CreditWalletEntry, User, Voucher, VoucherRedemption
from app.schemas.voucher import VoucherRead
from app.services.wallet_service import get_balance, lock_user_ledger


# Codes are read out or typed at a shop counter: no 0/O, 1/I/L.
CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
CODE_LENGTH = 6
OWN_CODE_PREFIX = "CT"  # vouchers without a merchant


def _now() -> datetime:
    return datetime.now().replace(microsecond=0)


def normalize_code(code: str) -> str:
    """What a person typed ("cf001 - 7kq2m9") to the stored form ("CF001-7KQ2M9")."""
    return "".join(code.split()).upper()


def new_redemption_code(db: Session, voucher: Voucher) -> str:
    prefix = voucher.merchant.code if voucher.merchant is not None else OWN_CODE_PREFIX
    while True:
        code = f"{prefix}-{''.join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))}"
        # 31^6 ≈ 900 million codes per prefix, so a retry is rare; the unique index is the final guard.
        if db.scalar(select(VoucherRedemption.id).where(VoucherRedemption.code == code)) is None:
            return code


def is_redeemable_merchant(voucher: Voucher) -> bool:
    return voucher.merchant is None or voucher.merchant.is_active


def is_expired(voucher: Voucher, now: datetime | None = None) -> bool:
    """Expired by hand (status) or because its expiry moment has passed."""
    if voucher.status == VoucherStatus.expired:
        return True
    return voucher.expires_at is not None and voucher.expires_at <= (now or _now())


def catalog_status(voucher: Voucher, now: datetime | None = None) -> VoucherStatus:
    # "redeemed" is personal (see VoucherRedemption); for the catalog a voucher is either available or expired.
    return VoucherStatus.expired if is_expired(voucher, now) else VoucherStatus.pending


def availability_label(voucher: Voucher, now: datetime | None = None) -> str:
    """The text the apps show. Computed from expires_at when there is one, else the stored free text."""
    now = now or _now()
    if is_expired(voucher, now):
        return "Expired"
    if voucher.expires_at is None:
        return voucher.availability
    days = (voucher.expires_at.date() - now.date()).days
    if days <= 0:
        return "Expires today"
    return "1 day left" if days == 1 else f"{days} days left"


def _read(voucher: Voucher, redemption: VoucherRedemption | None, now: datetime) -> VoucherRead:
    return VoucherRead(
        id=voucher.id,
        title=voucher.title,
        description=voucher.description,
        credits=voucher.credits,
        status=VoucherStatus.redeemed if redemption is not None else catalog_status(voucher, now),
        category=voucher.category,
        rating=voucher.rating,
        availability=availability_label(voucher, now),
        expires_at=voucher.expires_at,
        merchant_name=voucher.merchant.name if voucher.merchant is not None else None,
        redeemed_at=redemption.redeemed_at if redemption is not None else None,
        redemption_code=redemption.code if redemption is not None else None,
        used_at=redemption.used_at if redemption is not None else None,
    )


def _redemptions_of(db: Session, user: User | None) -> dict[int, VoucherRedemption]:
    if user is None:
        return {}
    rows = db.scalars(select(VoucherRedemption).where(VoucherRedemption.user_id == user.id))
    return {row.voucher_id: row for row in rows}


def list_vouchers(db: Session, user: User | None = None) -> list[VoucherRead]:
    """Public catalog. Archived vouchers and those of deactivated merchants are hidden,
    except from users who redeemed them (their own history)."""
    redeemed = _redemptions_of(db, user)
    now = _now()
    return [
        _read(voucher, redeemed.get(voucher.id), now)
        for voucher in db.scalars(select(Voucher).order_by(Voucher.id))
        if (not voucher.is_archived and is_redeemable_merchant(voucher)) or voucher.id in redeemed
    ]


def _get_voucher(db: Session, voucher_id: int) -> Voucher:
    voucher = db.get(Voucher, voucher_id)
    if voucher is None:
        raise NotFoundError("Voucher not found")
    return voucher


def get_voucher(db: Session, voucher_id: int, user: User | None = None) -> VoucherRead:
    voucher = _get_voucher(db, voucher_id)
    redemption = _redemptions_of(db, user).get(voucher.id)
    if (voucher.is_archived or not is_redeemable_merchant(voucher)) and redemption is None:
        raise NotFoundError("Voucher not found")
    return _read(voucher, redemption, _now())


def redeem_voucher(db: Session, user: User, voucher_id: int) -> VoucherRead:
    # The per-user ledger lock serialises this user's redemptions, so the duplicate and balance checks are race-free.
    lock_user_ledger(db, user.id)
    voucher = _get_voucher(db, voucher_id)
    now = _now()

    if voucher.is_archived or not is_redeemable_merchant(voucher):
        raise BusinessRuleError("Voucher is no longer available")
    if is_expired(voucher, now):
        raise BusinessRuleError("Voucher expired")
    already = db.scalar(
        select(VoucherRedemption.id).where(VoucherRedemption.voucher_id == voucher.id, VoucherRedemption.user_id == user.id)
    )
    if already is not None:
        raise BusinessRuleError("Voucher already redeemed")
    if get_balance(db, user.id) < voucher.credits:
        raise BusinessRuleError("Not enough credits")

    redemption = VoucherRedemption(
        voucher_id=voucher.id,
        user_id=user.id,
        redeemed_at=now,
        credits=voucher.credits,
        code=new_redemption_code(db, voucher),
    )
    db.add_all(
        [
            redemption,
            CreditWalletEntry(
                user_id=user.id,
                voucher_id=voucher.id,
                delta=-voucher.credits,
                timestamp=now,
                note=f"Redeemed - {voucher.title}",
            ),
        ]
    )
    db.commit()
    return _read(voucher, redemption, now)
