from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, String, func, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.voucher import Voucher


class Merchant(Base):
    """A partner shop that honours vouchers. Admins type its `code` (e.g. "CF001") when creating a voucher,
    and the codes users receive on redemption start with it.

    A merchant with vouchers cannot be deleted, only deactivated: its vouchers then leave the public
    catalog and cannot be redeemed, while codes already issued can still be checked and used.
    """

    __tablename__ = "merchants"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)  # stored upper-case
    name: Mapped[str] = mapped_column(String(100))
    contact: Mapped[str] = mapped_column(String(200), default="", server_default="")
    address: Mapped[str] = mapped_column(String(300), default="", server_default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())

    vouchers: Mapped[list[Voucher]] = relationship(back_populates="merchant")
