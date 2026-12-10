from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, String, UniqueConstraint, false, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import VoucherStatus
from app.db.base import Base

if TYPE_CHECKING:
    from app.models.merchant import Merchant
    from app.models.user import User
    from app.models.wallet import CreditWalletEntry


class Voucher(Base):
    """A reward in the shared catalog. `status` is catalog-wide (pending = available, expired);
    whether a given user has redeemed it lives in VoucherRedemption. redeemed_at/redeemed_by_user_id
    are legacy columns from the single-use design and are no longer written.

    Vouchers are never hard-deleted: "deleting" one archives it, so users' ledger entries and
    redemption history stay intact.
    """

    __tablename__ = "vouchers"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String)
    description: Mapped[str] = mapped_column(String)
    credits: Mapped[int]
    status: Mapped[VoucherStatus] = mapped_column(
        Enum(VoucherStatus, native_enum=False, length=20, validate_strings=True),
        default=VoucherStatus.pending,
    )
    category: Mapped[str | None] = mapped_column(String)
    rating: Mapped[float] = mapped_column(Float)
    # Free text shown when there is no expiry date ("Always available"); with expires_at it is computed.
    availability: Mapped[str] = mapped_column(String)
    # Local wall-clock time, like the other timestamps. Past this moment the voucher counts as expired.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    # Archived vouchers are hidden from the public catalog (except for users who already redeemed them).
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())
    redeemed_at: Mapped[datetime | None] = mapped_column(DateTime)
    redeemed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # The partner shop that honours this voucher (None = Carbon Tracker's own reward).
    merchant_id: Mapped[int | None] = mapped_column(ForeignKey("merchants.id"), index=True)

    merchant: Mapped[Merchant | None] = relationship(back_populates="vouchers")

    redeemed_by: Mapped[User | None] = relationship(foreign_keys=[redeemed_by_user_id])
    # No delete cascade: removing a voucher must never remove the credits users spent on it.
    redemptions: Mapped[list[VoucherRedemption]] = relationship(back_populates="voucher")
    wallet_entries: Mapped[list[CreditWalletEntry]] = relationship(back_populates="voucher")


class VoucherRedemption(Base):
    """One row per user per voucher: each user can redeem a catalog voucher once."""

    __tablename__ = "voucher_redemptions"
    __table_args__ = (UniqueConstraint("voucher_id", "user_id", name="uq_voucher_redemptions_voucher_user"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    voucher_id: Mapped[int] = mapped_column(ForeignKey("vouchers.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    redeemed_at: Mapped[datetime] = mapped_column(DateTime)
    credits: Mapped[int]  # price at the time of redemption
    # Unique code the user shows at the shop, e.g. "CF001-7KQ2M9" (merchant code + random part).
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    # Set when the shop (via the admin console) accepts the code; a code can be used once.
    used_at: Mapped[datetime | None] = mapped_column(DateTime)
    used_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    voucher: Mapped[Voucher] = relationship(back_populates="redemptions")
    user: Mapped[User] = relationship(back_populates="redemptions", foreign_keys=[user_id])
    used_by: Mapped[User | None] = relationship(foreign_keys=[used_by_id])
