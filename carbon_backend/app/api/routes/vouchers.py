from fastapi import APIRouter

from app.api.deps import CurrentUser, OptionalUser, SessionDep
from app.schemas.voucher import VoucherRead
from app.services import voucher_service

router = APIRouter(prefix="/vouchers", tags=["vouchers"])


# Public catalog. With a valid bearer token, vouchers the caller already redeemed show status "redeemed".
@router.get("", response_model=list[VoucherRead])
def list_vouchers(db: SessionDep, user: OptionalUser):
    return voucher_service.list_vouchers(db, user)


@router.get("/{voucher_id}", response_model=VoucherRead)
def get_voucher(voucher_id: int, db: SessionDep, user: OptionalUser):
    return voucher_service.get_voucher(db, voucher_id, user)


@router.post("/{voucher_id}/redeem", response_model=VoucherRead)
def redeem_voucher(voucher_id: int, user: CurrentUser, db: SessionDep):
    return voucher_service.redeem_voucher(db, user, voucher_id)
