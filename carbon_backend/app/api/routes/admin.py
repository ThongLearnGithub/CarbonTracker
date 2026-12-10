"""Endpoints for the web admin console. Every route requires a bearer token of a user with role "admin"."""
from typing import Annotated

from fastapi import APIRouter, Path, Query, status

from app.api.deps import AdminUser, BearerTokenDep, SessionDep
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
    CreditAdjustment,
    EmissionFactorRead,
    EmissionFactorWrite,
    MerchantCreate,
    MerchantRead,
    MerchantUpdate,
    PasswordSet,
    RedemptionRead,
)
from app.services import admin_service

router = APIRouter(prefix="/admin", tags=["admin"])

ModePath = Annotated[str, Path(min_length=1, max_length=50)]


@router.get("/overview", response_model=AdminOverview)
def overview(_admin: AdminUser, db: SessionDep):
    return admin_service.get_overview(db)


@router.get("/users", response_model=list[AdminUserRead])
def list_users(_admin: AdminUser, db: SessionDep):
    return admin_service.list_users(db)


@router.post("/users", response_model=AdminUserRead, status_code=status.HTTP_201_CREATED)
def create_user(body: AdminUserCreate, _admin: AdminUser, db: SessionDep):
    return admin_service.create_user(db, body)


@router.get("/users/{user_id}", response_model=AdminUserRead)
def get_user(user_id: int, _admin: AdminUser, db: SessionDep):
    return admin_service.get_user(db, user_id)


@router.patch("/users/{user_id}", response_model=AdminUserRead)
def update_user(user_id: int, body: AdminUserUpdate, admin: AdminUser, db: SessionDep):
    return admin_service.update_user(db, admin, user_id, body)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, admin: AdminUser, db: SessionDep) -> None:
    admin_service.delete_user(db, admin, user_id)


@router.post("/users/{user_id}/credits", response_model=AdminUserRead)
def adjust_credits(user_id: int, body: CreditAdjustment, admin: AdminUser, db: SessionDep):
    return admin_service.adjust_credits(db, admin, user_id, body)


@router.get("/users/{user_id}/wallet", response_model=AdminWallet)
def user_wallet(user_id: int, _admin: AdminUser, db: SessionDep):
    """The user's full credit ledger, newest first, with the running balance after each entry."""
    return admin_service.get_user_wallet(db, user_id)


@router.post("/users/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
def set_password(user_id: int, body: PasswordSet, admin: AdminUser, token: BearerTokenDep, db: SessionDep) -> None:
    """Set a new password (enables email + password sign-in) and sign the user out of every device."""
    admin_service.set_password(db, admin, user_id, body.password, token)


@router.get("/trips", response_model=list[AdminTripRead])
def list_trips(_admin: AdminUser, db: SessionDep, limit: Annotated[int, Query(ge=1, le=2000)] = 500):
    return admin_service.list_trips(db, limit)


@router.get("/emission-factors", response_model=list[EmissionFactorRead])
def list_emission_factors(_admin: AdminUser, db: SessionDep):
    return admin_service.list_emission_factors(db)


@router.put("/emission-factors/{mode}", response_model=EmissionFactorRead)
def upsert_emission_factor(mode: ModePath, body: EmissionFactorWrite, _admin: AdminUser, db: SessionDep):
    return admin_service.upsert_emission_factor(db, mode, body.factor)


@router.delete("/emission-factors/{mode}", status_code=status.HTTP_204_NO_CONTENT)
def delete_emission_factor(mode: ModePath, _admin: AdminUser, db: SessionDep) -> None:
    admin_service.delete_emission_factor(db, mode)


# ---------- vouchers ----------

@router.get("/vouchers", response_model=list[AdminVoucherRead])
def list_vouchers(_admin: AdminUser, db: SessionDep, include_archived: bool = True):
    return admin_service.list_vouchers(db, include_archived)


@router.post("/vouchers", response_model=AdminVoucherRead, status_code=status.HTTP_201_CREATED)
def create_voucher(body: AdminVoucherCreate, _admin: AdminUser, db: SessionDep):
    return admin_service.create_voucher(db, body)


@router.get("/vouchers/{voucher_id}", response_model=AdminVoucherRead)
def get_voucher(voucher_id: int, _admin: AdminUser, db: SessionDep):
    return admin_service.get_voucher(db, voucher_id)


@router.patch("/vouchers/{voucher_id}", response_model=AdminVoucherRead)
def update_voucher(voucher_id: int, body: AdminVoucherUpdate, _admin: AdminUser, db: SessionDep):
    return admin_service.update_voucher(db, voucher_id, body)


@router.post("/vouchers/{voucher_id}/expire", response_model=AdminVoucherRead)
def expire_voucher(voucher_id: int, _admin: AdminUser, db: SessionDep):
    return admin_service.expire_voucher(db, voucher_id)


# Soft delete (archive): users keep their redemptions and ledger entries. Restore with PATCH {"is_archived": false}.
@router.delete("/vouchers/{voucher_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_voucher(voucher_id: int, _admin: AdminUser, db: SessionDep) -> None:
    admin_service.archive_voucher(db, voucher_id)


@router.get("/redemptions", response_model=list[RedemptionRead])
def list_redemptions(
    _admin: AdminUser,
    db: SessionDep,
    voucher_id: int | None = None,
    user_id: int | None = None,
    merchant_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=2000)] = 500,
):
    """Who redeemed which voucher and when, with the code issued, newest first."""
    return admin_service.list_redemptions(db, voucher_id, user_id, limit, merchant_id)


# ---------- voucher codes (checked at the merchant's counter) ----------

CodePath = Annotated[str, Path(min_length=1, max_length=60)]


@router.get("/redemption-codes/{code}", response_model=RedemptionRead)
def lookup_code(code: CodePath, _admin: AdminUser, db: SessionDep):
    """Case and spaces are ignored. 404 if no such code was issued."""
    return admin_service.lookup_code(db, code)


@router.post("/redemption-codes/{code}/use", response_model=RedemptionRead)
def use_code(code: CodePath, admin: AdminUser, db: SessionDep):
    """Marks the code as used. 409 if it was used already."""
    return admin_service.use_code(db, admin, code)


@router.delete("/redemption-codes/{code}/use", response_model=RedemptionRead)
def undo_use_code(code: CodePath, _admin: AdminUser, db: SessionDep):
    """Marks a code as not used again (undo a mistaken click)."""
    return admin_service.undo_use_code(db, code)


# ---------- merchants ----------

@router.get("/merchants", response_model=list[MerchantRead])
def list_merchants(_admin: AdminUser, db: SessionDep):
    return admin_service.list_merchants(db)


@router.post("/merchants", response_model=MerchantRead, status_code=status.HTTP_201_CREATED)
def create_merchant(body: MerchantCreate, _admin: AdminUser, db: SessionDep):
    return admin_service.create_merchant(db, body)


@router.get("/merchants/{merchant_id}", response_model=MerchantRead)
def get_merchant(merchant_id: int, _admin: AdminUser, db: SessionDep):
    return admin_service.get_merchant(db, merchant_id)


@router.patch("/merchants/{merchant_id}", response_model=MerchantRead)
def update_merchant(merchant_id: int, body: MerchantUpdate, _admin: AdminUser, db: SessionDep):
    return admin_service.update_merchant(db, merchant_id, body)


# Only merchants without vouchers can be deleted; others are deactivated with PATCH {"is_active": false}.
@router.delete("/merchants/{merchant_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_merchant(merchant_id: int, _admin: AdminUser, db: SessionDep) -> None:
    admin_service.delete_merchant(db, merchant_id)
