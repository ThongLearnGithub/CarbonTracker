from datetime import datetime

from pydantic import BaseModel

from app.core.enums import VoucherStatus


class VoucherRead(BaseModel):
    """A catalog voucher as seen by one caller.

    `status` is "redeemed" (with `redeemed_at`) only when the signed-in caller has redeemed it;
    anonymous callers see the catalog status. Who else redeemed a voucher is never exposed.
    """

    id: int
    title: str
    description: str
    credits: int
    status: VoucherStatus
    category: str | None = None
    rating: float
    availability: str
    expires_at: datetime | None = None
    merchant_name: str | None = None  # the partner shop that honours it
    redeemed_at: datetime | None = None
    # Only for the caller's own redemption: the code to show at the shop, and when the shop accepted it.
    redemption_code: str | None = None
    used_at: datetime | None = None
