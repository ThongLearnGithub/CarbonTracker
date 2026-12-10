import datetime as dt
import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, EmailStr, Field

from app.core.enums import Role, VoucherStatus, WalletEntryKind

EMISSION_UNIT = "kg CO₂/km"


class AdminUserRead(BaseModel):
    id: int
    email: str
    full_name: str
    role: Role
    is_active: bool
    created_at: dt.datetime | None
    credits_balance: int
    trip_count: int
    co2_saved_kg: float


class AdminUserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=100)
    role: Role = Role.user
    is_active: bool = True
    # Optional: mobile users sign in with Firebase; a password only enables /auth/login (e.g. for admins).
    password: str | None = Field(default=None, min_length=8, max_length=128)


class AdminUserUpdate(BaseModel):
    email: EmailStr | None = None
    full_name: str | None = Field(default=None, min_length=1, max_length=100)
    role: Role | None = None
    is_active: bool | None = None


class CreditAdjustment(BaseModel):
    amount: int = Field(ge=-100_000, le=100_000, description="Positive adds credits, negative removes them")
    reason: str = Field(min_length=1, max_length=200)


class AdminTripRead(BaseModel):
    id: int
    user_id: int
    user_name: str
    user_email: str
    date: dt.date
    distance_km: float
    transport_modes: list[str]
    credits: int
    co2_emitted_kg: float
    co2_saved_kg: float


class EmissionFactorRead(BaseModel):
    mode: str
    factor: float
    unit: str = EMISSION_UNIT
    # "custom": stored in the database (editable/deletable); "default": built-in value used when no row exists.
    source: Literal["custom", "default"]


class EmissionFactorWrite(BaseModel):
    factor: float = Field(ge=0, le=10, allow_inf_nan=False, description="kg CO2 per km")


class MonthPoint(BaseModel):
    label: str
    co2_saved_kg: float
    credits_issued: int
    trips: int


class CategoryCount(BaseModel):
    category: str
    count: int


class ModeCount(BaseModel):
    mode: str
    trips: int


class AdminOverview(BaseModel):
    total_users: int
    active_users: int
    new_users_this_month: int
    total_trips: int
    total_distance_km: float
    co2_saved_kg: float
    co2_emitted_kg: float
    credits_issued: int  # earned from trips only
    credits_redeemed: int  # spent on vouchers
    credits_adjusted: int  # net of manual admin adjustments (positive = more added than removed)
    vouchers_redeemed: int
    monthly: list[MonthPoint]
    voucher_categories: list[CategoryCount]
    modes: list[ModeCount]


# ---------- passwords ----------

class PasswordSet(BaseModel):
    password: str = Field(min_length=8, max_length=128)


# ---------- wallet ----------

class AdminWalletEntry(BaseModel):
    id: int
    kind: WalletEntryKind
    date: dt.datetime
    title: str
    amount: int
    balance_after: int
    trip_id: int | None
    voucher_id: int | None
    admin_email: str | None  # who made a manual adjustment (None if not an adjustment or that admin was deleted)


class AdminWallet(BaseModel):
    user_id: int
    balance_credits: int
    credits_earned: int  # from trips
    credits_spent: int  # on vouchers (positive number)
    credits_adjusted: int  # net of admin adjustments
    entries: list[AdminWalletEntry]  # newest first


# ---------- vouchers ----------

def _local_naive(value: dt.datetime) -> dt.datetime:
    # Timestamps are stored as local wall-clock time without a zone; convert "...Z" / "+07:00" input to that.
    if value.tzinfo is not None:
        return value.astimezone().replace(tzinfo=None)
    return value


def _clean_category(value: str) -> str | None:
    value = value.strip().lower()
    return value or None


def _clean_merchant_code(value: str) -> str:
    value = value.strip().upper()
    if not MERCHANT_CODE_PATTERN.fullmatch(value):
        raise ValueError("Merchant code must be 2-20 letters, digits, '-' or '_', starting with a letter or digit")
    return value


def _optional_merchant_code(value: str) -> str | None:
    # "" removes the merchant from a voucher, like null.
    return _clean_merchant_code(value) if value.strip() else None


MERCHANT_CODE_PATTERN = re.compile(r"[A-Z0-9][A-Z0-9_-]{1,19}")
LocalDateTime = Annotated[dt.datetime, AfterValidator(_local_naive)]
Category = Annotated[str, Field(max_length=50), AfterValidator(_clean_category)]
MerchantCode = Annotated[str, AfterValidator(_clean_merchant_code)]
VoucherMerchantCode = Annotated[str, Field(max_length=20), AfterValidator(_optional_merchant_code)]


class AdminVoucherCreate(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=500)
    credits: int = Field(ge=1, le=100_000)
    category: Category | None = None
    rating: float = Field(default=5.0, ge=0, le=5, allow_inf_nan=False)
    availability: str = Field(default="Always available", min_length=1, max_length=100)
    expires_at: LocalDateTime | None = None
    # Code of the partner shop (e.g. "CF001"); omit or null for Carbon Tracker's own reward.
    merchant_code: VoucherMerchantCode | None = None


class AdminVoucherUpdate(BaseModel):
    """Only the fields sent are changed. Send "expires_at": null to remove the expiry date,
    "merchant_code": null to detach the merchant, "status": "pending" to make an expired voucher
    available again, "is_archived": false to restore one."""

    title: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    credits: int | None = Field(default=None, ge=1, le=100_000)
    category: Category | None = None
    rating: float | None = Field(default=None, ge=0, le=5, allow_inf_nan=False)
    availability: str | None = Field(default=None, min_length=1, max_length=100)
    expires_at: LocalDateTime | None = None
    merchant_code: VoucherMerchantCode | None = None
    status: Literal["pending", "expired"] | None = None
    is_archived: bool | None = None


class AdminVoucherRead(BaseModel):
    id: int
    title: str
    description: str
    credits: int
    category: str | None
    rating: float
    availability: str  # the stored free text (what the admin typed)
    availability_label: str  # what the apps show (computed from expires_at when set)
    expires_at: dt.datetime | None
    status: VoucherStatus  # "pending" (available) or "expired"
    is_archived: bool
    created_at: dt.datetime | None
    merchant_id: int | None
    merchant_code: str | None
    merchant_name: str | None
    redemption_count: int
    credits_spent: int


class RedemptionRead(BaseModel):
    id: int
    redeemed_at: dt.datetime
    credits: int  # price paid at the time
    code: str  # what the user shows at the shop
    used_at: dt.datetime | None  # when the code was accepted (None = not used yet)
    used_by_email: str | None  # admin who marked it used (None if not used or that admin was deleted)
    voucher_id: int
    voucher_title: str
    category: str | None
    merchant_id: int | None
    merchant_code: str | None
    merchant_name: str | None
    user_id: int
    user_name: str
    user_email: str


# ---------- merchants ----------

class MerchantCreate(BaseModel):
    code: MerchantCode
    name: str = Field(min_length=1, max_length=100)
    contact: str = Field(default="", max_length=200)
    address: str = Field(default="", max_length=300)
    is_active: bool = True


class MerchantUpdate(BaseModel):
    """Only the fields sent are changed. Changing the code does not change codes already issued."""

    code: MerchantCode | None = None
    name: str | None = Field(default=None, min_length=1, max_length=100)
    contact: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=300)
    is_active: bool | None = None


class MerchantRead(BaseModel):
    id: int
    code: str
    name: str
    contact: str
    address: str
    is_active: bool
    created_at: dt.datetime | None
    voucher_count: int  # vouchers in the catalog that are not archived
    redemption_count: int
    used_count: int  # codes the shop has accepted
