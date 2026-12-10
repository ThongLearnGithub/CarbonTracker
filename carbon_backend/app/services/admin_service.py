"""Read and manage data across all accounts, for the web admin console (role "admin" only)."""
import secrets
from collections import Counter, defaultdict
from collections.abc import Sequence
from datetime import date, datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.enums import Role, VoucherStatus, WalletEntryKind
from app.core.exceptions import BusinessRuleError, ConflictError, NotFoundError
from app.core.security import hash_access_token, hash_password
from app.models import (
    AccessToken,
    CreditWalletEntry,
    EmissionFactor,
    Merchant,
    Trip,
    TripEmissionFactor,
    User,
    Voucher,
    VoucherRedemption,
)
from app.schemas.admin import (
    AdminOverview,
    AdminTripRead,
    AdminUserCreate,
    AdminUserRead,
    AdminUserUpdate,
    AdminVoucherCreate,
    AdminVoucherRead,
    AdminVoucherUpdate,
    AdminWallet,
    AdminWalletEntry,
    CategoryCount,
    CreditAdjustment,
    EmissionFactorRead,
    MerchantCreate,
    MerchantRead,
    MerchantUpdate,
    ModeCount,
    MonthPoint,
    RedemptionRead,
)
from app.services.auth_service import find_user_by_email
from app.services.carbon_metrics import DEFAULT_EMISSION_FACTORS
from app.services.trip_service import MONTH_LABELS, emission_factor_map, trip_co2_kg
from app.services.voucher_service import availability_label, catalog_status, normalize_code
from app.services.wallet_service import (
    ADMIN_NOTE_PREFIX,
    entry_kind,
    get_balance,
    history_title,
    kind_of,
    lock_user_ledger,
)

MONTHS_IN_OVERVIEW = 6


# ---------- users ----------

def _all_trips(db: Session) -> Sequence[Trip]:
    return db.scalars(select(Trip).options(selectinload(Trip.emission_factors))).all()


def _user_rows(db: Session, users: Sequence[User]) -> list[AdminUserRead]:
    ids = [user.id for user in users]
    balances = dict(
        db.execute(
            select(CreditWalletEntry.user_id, func.coalesce(func.sum(CreditWalletEntry.delta), 0))
            .where(CreditWalletEntry.user_id.in_(ids))
            .group_by(CreditWalletEntry.user_id)
        ).all()
    )
    factors = emission_factor_map(db)
    trip_count: Counter[int] = Counter()
    saved: defaultdict[int, float] = defaultdict(float)
    for trip in db.scalars(select(Trip).where(Trip.user_id.in_(ids)).options(selectinload(Trip.emission_factors))):
        trip_count[trip.user_id] += len(trip.transport_modes)
        saved[trip.user_id] += trip_co2_kg(trip, factors)[1]
    return [
        AdminUserRead(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            is_active=user.is_active,
            created_at=user.created_at,
            credits_balance=int(balances.get(user.id, 0)),
            trip_count=trip_count[user.id],
            co2_saved_kg=round(saved[user.id], 2),
        )
        for user in users
    ]


def _get_user(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found")
    return user


def _commit_unique_email(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise ConflictError("Email already registered") from error


def list_users(db: Session) -> list[AdminUserRead]:
    return _user_rows(db, db.scalars(select(User).order_by(User.id)).all())


def get_user(db: Session, user_id: int) -> AdminUserRead:
    return _user_rows(db, [_get_user(db, user_id)])[0]


def create_user(db: Session, data: AdminUserCreate) -> AdminUserRead:
    if find_user_by_email(db, data.email) is not None:
        raise ConflictError("Email already registered")
    user = User(
        email=data.email,
        full_name=data.full_name,
        role=data.role,
        is_active=data.is_active,
        # Without a password the account can only sign in through Firebase (same email).
        hashed_password=hash_password(data.password or secrets.token_urlsafe(32)),
    )
    db.add(user)
    _commit_unique_email(db)
    return get_user(db, user.id)


def update_user(db: Session, admin: User, user_id: int, data: AdminUserUpdate) -> AdminUserRead:
    user = _get_user(db, user_id)
    if user.id == admin.id and (data.role not in (None, Role.admin) or data.is_active is False):
        raise BusinessRuleError("You cannot remove your own administrator access")
    if data.email is not None and data.email.lower() != user.email.lower():
        if find_user_by_email(db, data.email) is not None:
            raise ConflictError("Email already registered")
        user.email = data.email
    if data.full_name is not None:
        user.full_name = data.full_name
    if data.role is not None:
        user.role = data.role
    if data.is_active is not None:
        user.is_active = data.is_active
    _commit_unique_email(db)
    return get_user(db, user.id)


def delete_user(db: Session, admin: User, user_id: int) -> None:
    user = _get_user(db, user_id)
    if user.id == admin.id:
        raise BusinessRuleError("You cannot delete your own account")
    # Legacy single-use column; clear it so the foreign key does not block the delete.
    db.execute(update(Voucher).where(Voucher.redeemed_by_user_id == user.id).values(redeemed_by_user_id=None))
    # Adjustments this user made as an administrator stay in the other users' ledgers, without the author.
    db.execute(update(CreditWalletEntry).where(CreditWalletEntry.admin_id == user.id).values(admin_id=None))
    # Codes this user accepted as an administrator stay used, without the author.
    db.execute(update(VoucherRedemption).where(VoucherRedemption.used_by_id == user.id).values(used_by_id=None))
    db.delete(user)  # tokens, trips, wallet entries and redemptions cascade
    db.commit()


def adjust_credits(db: Session, admin: User, user_id: int, data: CreditAdjustment) -> AdminUserRead:
    if data.amount == 0:
        raise BusinessRuleError("Amount must not be zero")
    user = _get_user(db, user_id)
    lock_user_ledger(db, user.id)
    if get_balance(db, user.id) + data.amount < 0:
        raise BusinessRuleError("The balance cannot go below zero")
    db.add(
        CreditWalletEntry(
            user_id=user.id,
            admin_id=admin.id,
            delta=data.amount,
            timestamp=datetime.now().replace(microsecond=0),
            note=f"{ADMIN_NOTE_PREFIX}: {data.reason.strip()}",
        )
    )
    db.commit()
    return get_user(db, user.id)


def set_password(db: Session, admin: User, user_id: int, password: str, current_token: str) -> None:
    """Set a new password and sign the account out everywhere (an admin changing their own keeps this session)."""
    user = _get_user(db, user_id)
    user.hashed_password = hash_password(password)
    revoke = delete(AccessToken).where(AccessToken.user_id == user.id)
    if user.id == admin.id:
        revoke = revoke.where(AccessToken.token_hash != hash_access_token(current_token))
    db.execute(revoke)
    db.commit()


# ---------- wallet ----------

def get_user_wallet(db: Session, user_id: int) -> AdminWallet:
    user = _get_user(db, user_id)
    entries = db.scalars(
        select(CreditWalletEntry)
        .where(CreditWalletEntry.user_id == user.id)
        .options(selectinload(CreditWalletEntry.voucher), selectinload(CreditWalletEntry.admin))
        .order_by(CreditWalletEntry.timestamp, CreditWalletEntry.id)
    ).all()

    rows: list[AdminWalletEntry] = []
    totals: Counter[WalletEntryKind] = Counter()
    balance = 0
    for entry in entries:  # oldest first, to build the running balance
        kind = kind_of(entry)
        balance += entry.delta
        totals[kind] += entry.delta
        rows.append(
            AdminWalletEntry(
                id=entry.id,
                kind=kind,
                date=entry.timestamp,
                title=history_title(entry),
                amount=entry.delta,
                balance_after=balance,
                trip_id=entry.trip_id,
                voucher_id=entry.voucher_id,
                admin_email=entry.admin.email if entry.admin else None,
            )
        )
    return AdminWallet(
        user_id=user.id,
        balance_credits=balance,
        credits_earned=totals[WalletEntryKind.trip_earned],
        credits_spent=-totals[WalletEntryKind.voucher_redeemed],
        credits_adjusted=totals[WalletEntryKind.admin_adjustment],
        entries=list(reversed(rows)),
    )


# ---------- vouchers ----------

def _get_voucher(db: Session, voucher_id: int) -> Voucher:
    voucher = db.get(Voucher, voucher_id)
    if voucher is None:
        raise NotFoundError("Voucher not found")
    return voucher


def _voucher_rows(db: Session, vouchers: Sequence[Voucher]) -> list[AdminVoucherRead]:
    ids = [voucher.id for voucher in vouchers]
    stats = {
        voucher_id: (int(count), int(spent))
        for voucher_id, count, spent in db.execute(
            select(
                VoucherRedemption.voucher_id,
                func.count(VoucherRedemption.id),
                func.coalesce(func.sum(VoucherRedemption.credits), 0),
            )
            .where(VoucherRedemption.voucher_id.in_(ids))
            .group_by(VoucherRedemption.voucher_id)
        )
    }
    merchant_ids = {voucher.merchant_id for voucher in vouchers if voucher.merchant_id is not None}
    merchants = {m.id: m for m in db.scalars(select(Merchant).where(Merchant.id.in_(merchant_ids)))} if merchant_ids else {}
    now = datetime.now().replace(microsecond=0)
    rows = []
    for voucher in vouchers:
        count, spent = stats.get(voucher.id, (0, 0))
        merchant = merchants.get(voucher.merchant_id) if voucher.merchant_id is not None else None
        rows.append(
            AdminVoucherRead(
                id=voucher.id,
                title=voucher.title,
                description=voucher.description,
                credits=voucher.credits,
                category=voucher.category,
                rating=voucher.rating,
                availability=voucher.availability,
                availability_label=availability_label(voucher, now),
                expires_at=voucher.expires_at,
                status=catalog_status(voucher, now),
                is_archived=voucher.is_archived,
                created_at=voucher.created_at,
                merchant_id=voucher.merchant_id,
                merchant_code=merchant.code if merchant else None,
                merchant_name=merchant.name if merchant else None,
                redemption_count=count,
                credits_spent=spent,
            )
        )
    return rows


def list_vouchers(db: Session, include_archived: bool = True) -> list[AdminVoucherRead]:
    query = select(Voucher).order_by(Voucher.id)
    if not include_archived:
        query = query.where(Voucher.is_archived.is_(False))
    return _voucher_rows(db, db.scalars(query).all())


def get_voucher(db: Session, voucher_id: int) -> AdminVoucherRead:
    return _voucher_rows(db, [_get_voucher(db, voucher_id)])[0]


def _merchant_by_code(db: Session, code: str) -> Merchant:
    merchant = db.scalar(select(Merchant).where(Merchant.code == code.strip().upper()))
    if merchant is None:
        raise BusinessRuleError(f"No merchant with code {code}")
    return merchant


def create_voucher(db: Session, data: AdminVoucherCreate) -> AdminVoucherRead:
    merchant = _merchant_by_code(db, data.merchant_code) if data.merchant_code else None
    if merchant is not None and not merchant.is_active:
        raise BusinessRuleError(f"Merchant {merchant.code} is deactivated")
    voucher = Voucher(
        title=data.title.strip(),
        description=data.description.strip(),
        credits=data.credits,
        category=data.category,
        rating=data.rating,
        availability=data.availability.strip(),
        expires_at=data.expires_at,
        status=VoucherStatus.pending,
        is_archived=False,
        merchant_id=merchant.id if merchant else None,
    )
    db.add(voucher)
    db.commit()
    return get_voucher(db, voucher.id)


# null clears these fields; for every other field null means "leave unchanged".
_CLEARABLE_VOUCHER_FIELDS = frozenset({"expires_at", "category", "merchant_code"})


def update_voucher(db: Session, voucher_id: int, data: AdminVoucherUpdate) -> AdminVoucherRead:
    voucher = _get_voucher(db, voucher_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        if value is None and field not in _CLEARABLE_VOUCHER_FIELDS:
            continue
        if field == "merchant_code":
            if value is None:
                voucher.merchant_id = None
            else:
                merchant = _merchant_by_code(db, value)
                # Keeping the current (deactivated) merchant is fine; moving to a deactivated one is not.
                if merchant.id != voucher.merchant_id and not merchant.is_active:
                    raise BusinessRuleError(f"Merchant {merchant.code} is deactivated")
                voucher.merchant_id = merchant.id
            continue
        if field == "status":
            value = VoucherStatus(value)
        elif isinstance(value, str):
            value = value.strip()
        setattr(voucher, field, value)
    if not voucher.title:
        raise BusinessRuleError("Title must not be empty")
    db.commit()
    return get_voucher(db, voucher.id)


def expire_voucher(db: Session, voucher_id: int) -> AdminVoucherRead:
    voucher = _get_voucher(db, voucher_id)
    voucher.status = VoucherStatus.expired
    db.commit()
    return get_voucher(db, voucher.id)


def archive_voucher(db: Session, voucher_id: int) -> None:
    """Soft delete: hidden from the catalog and no longer redeemable; ledger and redemption history are kept.
    Restore with PATCH {"is_archived": false}."""
    voucher = _get_voucher(db, voucher_id)
    voucher.is_archived = True
    db.commit()


def _redemption_loads():
    return (
        selectinload(VoucherRedemption.voucher).selectinload(Voucher.merchant),
        selectinload(VoucherRedemption.user),
        selectinload(VoucherRedemption.used_by),
    )


def _redemption_read(row: VoucherRedemption) -> RedemptionRead:
    merchant = row.voucher.merchant
    return RedemptionRead(
        id=row.id,
        redeemed_at=row.redeemed_at,
        credits=row.credits,
        code=row.code,
        used_at=row.used_at,
        used_by_email=row.used_by.email if row.used_by is not None else None,
        voucher_id=row.voucher_id,
        voucher_title=row.voucher.title,
        category=row.voucher.category,
        merchant_id=merchant.id if merchant else None,
        merchant_code=merchant.code if merchant else None,
        merchant_name=merchant.name if merchant else None,
        user_id=row.user_id,
        user_name=row.user.full_name,
        user_email=row.user.email,
    )


def list_redemptions(
    db: Session,
    voucher_id: int | None = None,
    user_id: int | None = None,
    limit: int = 500,
    merchant_id: int | None = None,
) -> list[RedemptionRead]:
    query = (
        select(VoucherRedemption)
        .options(*_redemption_loads())
        .order_by(VoucherRedemption.redeemed_at.desc(), VoucherRedemption.id.desc())
        .limit(limit)
    )
    if voucher_id is not None:
        query = query.where(VoucherRedemption.voucher_id == voucher_id)
    if user_id is not None:
        query = query.where(VoucherRedemption.user_id == user_id)
    if merchant_id is not None:
        query = query.join(Voucher, Voucher.id == VoucherRedemption.voucher_id).where(Voucher.merchant_id == merchant_id)
    return [_redemption_read(row) for row in db.scalars(query)]


def _redemption_by_code(db: Session, code: str, lock: bool = False) -> VoucherRedemption:
    query = select(VoucherRedemption).options(*_redemption_loads()).where(VoucherRedemption.code == normalize_code(code))
    if lock:
        # populate_existing: read used_at after the lock is taken, not from an earlier load in this session.
        query = query.with_for_update(of=VoucherRedemption).execution_options(populate_existing=True)
    row = db.scalar(query)
    if row is None:
        raise NotFoundError("No voucher code like this was issued")
    return row


def lookup_code(db: Session, code: str) -> RedemptionRead:
    """What a shop sees when it checks a code: whose it is, which voucher, and whether it was used."""
    return _redemption_read(_redemption_by_code(db, code))


def use_code(db: Session, admin: User, code: str) -> RedemptionRead:
    """Accepts a code at the shop. A code can be used once; the row lock makes two clicks race-free."""
    row = _redemption_by_code(db, code, lock=True)
    if row.used_at is not None:
        db.rollback()
        raise ConflictError(f"Code {row.code} was already used on {row.used_at:%Y-%m-%d %H:%M}")
    row.used_at = datetime.now().replace(microsecond=0)
    row.used_by_id = admin.id
    row.used_by = admin
    db.commit()
    return _redemption_read(row)


def undo_use_code(db: Session, code: str) -> RedemptionRead:
    """Marks a code as not used again, for a click made by mistake."""
    row = _redemption_by_code(db, code, lock=True)
    row.used_at = None
    row.used_by_id = None
    row.used_by = None
    db.commit()
    return _redemption_read(row)


# ---------- merchants ----------

def _get_merchant(db: Session, merchant_id: int) -> Merchant:
    merchant = db.get(Merchant, merchant_id)
    if merchant is None:
        raise NotFoundError("Merchant not found")
    return merchant


def _merchant_rows(db: Session, merchants: Sequence[Merchant]) -> list[MerchantRead]:
    ids = [merchant.id for merchant in merchants]
    vouchers: dict[int, int] = {
        merchant_id: int(count)
        for merchant_id, count in db.execute(
            select(Voucher.merchant_id, func.count(Voucher.id))
            .where(Voucher.merchant_id.in_(ids), Voucher.is_archived.is_(False))
            .group_by(Voucher.merchant_id)
        )
    }
    redemptions: dict[int, tuple[int, int]] = {
        merchant_id: (int(total), int(used))
        for merchant_id, total, used in db.execute(
            select(Voucher.merchant_id, func.count(VoucherRedemption.id), func.count(VoucherRedemption.used_at))
            .join(Voucher, Voucher.id == VoucherRedemption.voucher_id)
            .where(Voucher.merchant_id.in_(ids))
            .group_by(Voucher.merchant_id)
        )
    }
    rows = []
    for merchant in merchants:
        total, used = redemptions.get(merchant.id, (0, 0))
        rows.append(
            MerchantRead(
                id=merchant.id,
                code=merchant.code,
                name=merchant.name,
                contact=merchant.contact,
                address=merchant.address,
                is_active=merchant.is_active,
                created_at=merchant.created_at,
                voucher_count=vouchers.get(merchant.id, 0),
                redemption_count=total,
                used_count=used,
            )
        )
    return rows


def _commit_unique_merchant_code(db: Session, code: str) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise ConflictError(f"Merchant code {code} is already used") from error


def _check_code_free(db: Session, code: str, except_id: int | None = None) -> None:
    other = db.scalar(select(Merchant.id).where(Merchant.code == code))
    if other is not None and other != except_id:
        raise ConflictError(f"Merchant code {code} is already used")


def list_merchants(db: Session) -> list[MerchantRead]:
    return _merchant_rows(db, db.scalars(select(Merchant).order_by(Merchant.code)).all())


def get_merchant(db: Session, merchant_id: int) -> MerchantRead:
    return _merchant_rows(db, [_get_merchant(db, merchant_id)])[0]


def create_merchant(db: Session, data: MerchantCreate) -> MerchantRead:
    name = data.name.strip()
    if not name:
        raise BusinessRuleError("Name must not be empty")
    _check_code_free(db, data.code)
    merchant = Merchant(
        code=data.code,
        name=name,
        contact=data.contact.strip(),
        address=data.address.strip(),
        is_active=data.is_active,
    )
    db.add(merchant)
    _commit_unique_merchant_code(db, data.code)
    return get_merchant(db, merchant.id)


def update_merchant(db: Session, merchant_id: int, data: MerchantUpdate) -> MerchantRead:
    merchant = _get_merchant(db, merchant_id)
    changes = {field: value for field, value in data.model_dump(exclude_unset=True).items() if value is not None}
    if "name" in changes and not changes["name"].strip():
        raise BusinessRuleError("Name must not be empty")
    if "code" in changes:
        _check_code_free(db, changes["code"], merchant.id)
    for field, value in changes.items():
        setattr(merchant, field, value.strip() if isinstance(value, str) else value)
    _commit_unique_merchant_code(db, merchant.code)
    return get_merchant(db, merchant.id)


def delete_merchant(db: Session, merchant_id: int) -> None:
    """Only a merchant without vouchers (archived ones included) can be deleted; otherwise deactivate it."""
    merchant = _get_merchant(db, merchant_id)
    if db.scalar(select(func.count(Voucher.id)).where(Voucher.merchant_id == merchant.id)):
        raise BusinessRuleError("This merchant has vouchers. Deactivate it instead, so issued codes stay valid")
    db.delete(merchant)
    db.commit()


# ---------- trips ----------

def list_trips(db: Session, limit: int) -> list[AdminTripRead]:
    factors = emission_factor_map(db)
    trips = db.scalars(
        select(Trip)
        .options(selectinload(Trip.emission_factors), selectinload(Trip.user))
        .order_by(Trip.date.desc(), Trip.id.desc())
        .limit(limit)
    ).all()
    rows = []
    for trip in trips:
        emitted, saved = trip_co2_kg(trip, factors)
        rows.append(
            AdminTripRead(
                id=trip.id,
                user_id=trip.user_id,
                user_name=trip.user.full_name,
                user_email=trip.user.email,
                date=trip.date,
                distance_km=round(trip.distance_km, 2),
                transport_modes=trip.transport_modes,
                credits=trip.credits,
                co2_emitted_kg=round(emitted, 2),
                co2_saved_kg=round(saved, 2),
            )
        )
    return rows


# ---------- emission factors ----------

def list_emission_factors(db: Session) -> list[EmissionFactorRead]:
    custom = emission_factor_map(db)
    rows = [
        EmissionFactorRead(mode=mode, factor=custom.get(mode, factor), source="custom" if mode in custom else "default")
        for mode, factor in DEFAULT_EMISSION_FACTORS.items()
    ]
    rows += [
        EmissionFactorRead(mode=mode, factor=factor, source="custom")
        for mode, factor in sorted(custom.items())
        if mode not in DEFAULT_EMISSION_FACTORS
    ]
    return rows


def upsert_emission_factor(db: Session, mode: str, factor: float) -> EmissionFactorRead:
    mode = mode.strip()
    if not mode or len(mode) > 50:
        raise BusinessRuleError("Transport mode must be 1-50 characters")
    row = db.scalar(select(EmissionFactor).where(func.lower(EmissionFactor.mode) == mode.lower()))
    if row is None:
        row = EmissionFactor(mode=mode, factor=factor)
        db.add(row)
    else:
        row.factor = factor
    db.commit()
    return EmissionFactorRead(mode=row.mode, factor=row.factor, source="custom")


def delete_emission_factor(db: Session, mode: str) -> None:
    row = db.scalar(select(EmissionFactor).where(func.lower(EmissionFactor.mode) == mode.strip().lower()))
    if row is None:
        if mode in DEFAULT_EMISSION_FACTORS:
            raise BusinessRuleError("Built-in factors cannot be deleted; set a new value instead")
        raise NotFoundError("Emission factor not found")
    # Trips keep their modes in trips.transport_modes; only the informational link rows go.
    db.execute(delete(TripEmissionFactor).where(TripEmissionFactor.emission_factor_id == row.id))
    db.delete(row)
    db.commit()


# ---------- overview ----------

def _last_months(today: date, count: int) -> list[tuple[int, int]]:
    months = []
    year, month = today.year, today.month
    for _ in range(count):
        months.append((year, month))
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    return list(reversed(months))


def get_overview(db: Session, today: date | None = None) -> AdminOverview:
    today = today or date.today()
    factors = emission_factor_map(db)
    months = _last_months(today, MONTHS_IN_OVERVIEW)
    month_saved: defaultdict[tuple[int, int], float] = defaultdict(float)
    month_trips: Counter[tuple[int, int]] = Counter()
    month_credits: Counter[tuple[int, int]] = Counter()
    modes: Counter[str] = Counter()
    total_saved = total_emitted = total_distance = 0.0
    total_trips = 0

    for trip in _all_trips(db):
        emitted, saved = trip_co2_kg(trip, factors)
        legs = len(trip.transport_modes)
        key = (trip.date.year, trip.date.month)
        total_saved += saved
        total_emitted += emitted
        total_distance += trip.distance_km
        total_trips += legs
        month_saved[key] += saved
        month_trips[key] += legs
        modes.update(trip.transport_modes)

    # Credits issued = earned from trips. Manual admin adjustments are reported separately.
    credits_issued = credits_redeemed = credits_adjusted = 0
    for delta, timestamp, trip_id, voucher_id, note in db.execute(
        select(
            CreditWalletEntry.delta,
            CreditWalletEntry.timestamp,
            CreditWalletEntry.trip_id,
            CreditWalletEntry.voucher_id,
            CreditWalletEntry.note,
        )
    ):
        kind = entry_kind(trip_id, voucher_id, delta, note)
        if kind == WalletEntryKind.trip_earned and delta > 0:
            credits_issued += delta
            month_credits[(timestamp.year, timestamp.month)] += delta
        elif kind == WalletEntryKind.voucher_redeemed:
            credits_redeemed -= delta
        elif kind == WalletEntryKind.admin_adjustment:
            credits_adjusted += delta

    categories = db.execute(
        select(func.coalesce(Voucher.category, "other"), func.count(VoucherRedemption.id))
        .join(Voucher, Voucher.id == VoucherRedemption.voucher_id)
        .group_by(Voucher.category)
        .order_by(func.count(VoucherRedemption.id).desc())
    ).all()

    month_start = datetime(today.year, today.month, 1)
    users = db.execute(select(User.is_active, User.created_at)).all()

    return AdminOverview(
        total_users=len(users),
        active_users=sum(1 for is_active, _created in users if is_active),
        new_users_this_month=sum(
            1 for _active, created in users if created is not None and created.replace(tzinfo=None) >= month_start
        ),
        total_trips=total_trips,
        total_distance_km=round(total_distance, 2),
        co2_saved_kg=round(total_saved, 2),
        co2_emitted_kg=round(total_emitted, 2),
        credits_issued=credits_issued,
        credits_redeemed=credits_redeemed,
        credits_adjusted=credits_adjusted,
        vouchers_redeemed=db.scalar(select(func.count(VoucherRedemption.id))) or 0,
        monthly=[
            MonthPoint(
                label=MONTH_LABELS[month - 1],
                co2_saved_kg=round(month_saved[(year, month)], 2),
                credits_issued=month_credits[(year, month)],
                trips=month_trips[(year, month)],
            )
            for year, month in months
        ],
        voucher_categories=[CategoryCount(category=category, count=count) for category, count in categories],
        modes=[ModeCount(mode=mode, trips=count) for mode, count in modes.most_common()],
    )
