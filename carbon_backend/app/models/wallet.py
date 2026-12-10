from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.trip import Trip
    from app.models.user import User
    from app.models.voucher import Voucher


class CreditWalletEntry(Base):
    """Credit ledger: one row per change. Linked to a trip (earned), a voucher (spent),
    or neither (manual adjustment by an administrator, who is recorded in admin_id)."""

    __tablename__ = "credit_wallet"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id"))
    voucher_id: Mapped[int | None] = mapped_column(ForeignKey("vouchers.id"))
    # The administrator who made a manual adjustment. NULL for trips/vouchers, or if that admin was deleted.
    admin_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    delta: Mapped[int]
    timestamp: Mapped[datetime] = mapped_column(DateTime)
    note: Mapped[str | None] = mapped_column(String)

    user: Mapped[User] = relationship(back_populates="wallet_entries", foreign_keys=[user_id])
    admin: Mapped[User | None] = relationship(foreign_keys=[admin_id])
    trip: Mapped[Trip | None] = relationship(back_populates="wallet_entries")
    voucher: Mapped[Voucher | None] = relationship(back_populates="wallet_entries")
