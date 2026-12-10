"""Admin account management, stored trip CO2, per-user voucher redemption.

- users: is_active (admins can disable accounts) and created_at.
- trips: co2_emitted_kg / co2_saved_kg accumulated at logging time, so merged days keep exact totals.
- voucher_redemptions: unique (voucher_id, user_id); vouchers become a shared catalog that every user
  can redeem once. Catalog rows marked "redeemed" by the old single-use flow go back to "pending".
- Drops leftovers that some local databases picked up outside of migrations (they were all empty/NULL):
  users.status, users.created_at (VARCHAR), trips.duration_minutes, table emission_factor_changes.

Revision ID: 0003_admin_accounts_trip_co2
Revises: 0002_secure_auth_typed_dates
Create Date: 2026-11-09
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_admin_accounts_trip_co2"
down_revision: str | Sequence[str] | None = "0002_secure_auth_typed_dates"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _columns(table: str) -> dict[str, sa.types.TypeEngine]:
    return {column["name"]: column["type"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "emission_factor_changes" in inspector.get_table_names():
        op.drop_table("emission_factor_changes")

    user_columns = _columns("users")
    with op.batch_alter_table("users") as batch:
        if "status" in user_columns:
            batch.drop_column("status")
        if "created_at" in user_columns and not isinstance(user_columns["created_at"], sa.DateTime):
            batch.drop_column("created_at")
    user_columns = _columns("users")
    with op.batch_alter_table("users") as batch:
        if "is_active" not in user_columns:
            batch.add_column(sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()))
        if "created_at" not in user_columns:
            batch.add_column(
                sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())
            )

    trip_columns = _columns("trips")
    with op.batch_alter_table("trips") as batch:
        if "duration_minutes" in trip_columns:
            batch.drop_column("duration_minutes")
        batch.add_column(sa.Column("co2_emitted_kg", sa.Float(), nullable=True))
        batch.add_column(sa.Column("co2_saved_kg", sa.Float(), nullable=True))

    vouchers = sa.table("vouchers", sa.column("status", sa.String))
    op.execute(vouchers.update().where(vouchers.c.status == "redeemed").values(status="pending"))

    # Keep the earliest redemption if a user somehow redeemed the same voucher twice.
    op.execute(
        "DELETE FROM voucher_redemptions WHERE id NOT IN "
        "(SELECT MIN(id) FROM voucher_redemptions GROUP BY voucher_id, user_id)"
    )
    with op.batch_alter_table("voucher_redemptions") as batch:
        batch.create_unique_constraint("uq_voucher_redemptions_voucher_user", ["voucher_id", "user_id"])


def downgrade() -> None:
    with op.batch_alter_table("voucher_redemptions") as batch:
        batch.drop_constraint("uq_voucher_redemptions_voucher_user", type_="unique")
    with op.batch_alter_table("trips") as batch:
        batch.drop_column("co2_saved_kg")
        batch.drop_column("co2_emitted_kg")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("created_at")
        batch.drop_column("is_active")
