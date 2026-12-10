"""Voucher management by administrators, and who made each manual credit adjustment.

- vouchers: expires_at (optional expiry moment), is_archived (soft delete), created_at.
- credit_wallet: admin_id, the administrator behind a manual adjustment (SET NULL if that admin is deleted).

Revision ID: 0004_voucher_admin_wallet_audit
Revises: 0003_admin_accounts_trip_co2
Create Date: 2026-11-09
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_voucher_admin_wallet_audit"
down_revision: str | Sequence[str] | None = "0003_admin_accounts_trip_co2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ADMIN_FK = "fk_credit_wallet_admin_id_users"


def upgrade() -> None:
    with op.batch_alter_table("vouchers") as batch:
        batch.add_column(sa.Column("expires_at", sa.DateTime(), nullable=True))
        batch.add_column(sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.add_column(sa.Column("created_at", sa.DateTime(timezone=True), nullable=True, server_default=sa.func.now()))

    with op.batch_alter_table("credit_wallet") as batch:
        batch.add_column(sa.Column("admin_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(ADMIN_FK, "users", ["admin_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    with op.batch_alter_table("credit_wallet") as batch:
        batch.drop_constraint(ADMIN_FK, type_="foreignkey")
        batch.drop_column("admin_id")
    with op.batch_alter_table("vouchers") as batch:
        batch.drop_column("created_at")
        batch.drop_column("is_archived")
        batch.drop_column("expires_at")
