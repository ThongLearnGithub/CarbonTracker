"""Partner merchants and per-redemption voucher codes.

- merchants: partner shops (code such as "CF001", name, contact, address, is_active).
- vouchers.merchant_id: the shop that honours the voucher (NULL = Carbon Tracker's own reward).
- voucher_redemptions.code: unique code the user shows at the shop; existing rows get one here.
- voucher_redemptions.used_at / used_by_id: when and by which admin the code was accepted.

Revision ID: 0005_merchants_redemption_codes
Revises: 0004_voucher_admin_wallet_audit
Create Date: 2026-11-16
"""
import secrets
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_merchants_redemption_codes"
down_revision: str | Sequence[str] | None = "0004_voucher_admin_wallet_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

VOUCHER_MERCHANT_FK = "fk_vouchers_merchant_id_merchants"
USED_BY_FK = "fk_voucher_redemptions_used_by_id_users"
# Same alphabet as app/services/voucher_service.py (no 0/O/1/I/L, easy to read out at a counter).
ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"


def upgrade() -> None:
    op.create_table(
        "merchants",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(20), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("contact", sa.String(200), nullable=False, server_default=""),
        sa.Column("address", sa.String(300), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True, server_default=sa.func.now()),
    )
    op.create_index("ix_merchants_id", "merchants", ["id"])
    op.create_index("ix_merchants_code", "merchants", ["code"], unique=True)

    with op.batch_alter_table("vouchers") as batch:
        batch.add_column(sa.Column("merchant_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(VOUCHER_MERCHANT_FK, "merchants", ["merchant_id"], ["id"])
        batch.create_index("ix_vouchers_merchant_id", ["merchant_id"])

    with op.batch_alter_table("voucher_redemptions") as batch:
        batch.add_column(sa.Column("code", sa.String(40), nullable=True))
        batch.add_column(sa.Column("used_at", sa.DateTime(), nullable=True))
        batch.add_column(sa.Column("used_by_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(USED_BY_FK, "users", ["used_by_id"], ["id"], ondelete="SET NULL")

    # Redemptions made before codes existed get one too, so every row can be checked at a shop.
    connection = op.get_bind()
    taken: set[str] = set()
    for (redemption_id,) in connection.execute(sa.text("SELECT id FROM voucher_redemptions")).all():
        code = ""
        while not code or code in taken:
            code = "CT-" + "".join(secrets.choice(ALPHABET) for _ in range(6))
        taken.add(code)
        connection.execute(
            sa.text("UPDATE voucher_redemptions SET code = :code WHERE id = :id"), {"code": code, "id": redemption_id}
        )

    with op.batch_alter_table("voucher_redemptions") as batch:
        batch.alter_column("code", existing_type=sa.String(40), nullable=False)
        batch.create_index("ix_voucher_redemptions_code", ["code"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("voucher_redemptions") as batch:
        batch.drop_index("ix_voucher_redemptions_code")
        batch.drop_constraint(USED_BY_FK, type_="foreignkey")
        batch.drop_column("used_by_id")
        batch.drop_column("used_at")
        batch.drop_column("code")
    with op.batch_alter_table("vouchers") as batch:
        batch.drop_index("ix_vouchers_merchant_id")
        batch.drop_constraint(VOUCHER_MERCHANT_FK, type_="foreignkey")
        batch.drop_column("merchant_id")
    op.drop_index("ix_merchants_code", table_name="merchants")
    op.drop_index("ix_merchants_id", table_name="merchants")
    op.drop_table("merchants")
