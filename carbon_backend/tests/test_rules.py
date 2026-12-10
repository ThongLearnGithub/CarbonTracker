"""Business rules added after the first review: limits on self-reported trips, stored CO2, per-user vouchers."""
from datetime import date, timedelta

from sqlalchemy import delete

from app.core.enums import VoucherStatus
from app.models import EmissionFactor, Voucher
from tests.conftest import auth_headers, make_user


def log_trip(client, headers, km=None, modes=("Walking",), day=None, **extra):
    body = {"date": (day or date.today()).isoformat(), "transport_modes": list(modes), **extra}
    if km is not None:
        body["distance_km"] = km
    return client.post("/trips", headers=headers, json=body)


def test_private_petrol_vehicles_earn_no_credits(client, headers):
    body = log_trip(client, headers, 10, ["Petrol Car"]).json()
    assert body["credits_earned"] == 0
    assert body["co2_saved_kg"] == 0
    assert body["co2_emitted_kg"] == 1.13
    assert log_trip(client, headers, 10, ["Motorbike"]).json()["credits_earned"] == 0  # alias of Petrol Motorbike
    assert log_trip(client, headers, 10, ["E-Motorbike"]).json()["credits_earned"] > 0


def test_future_and_old_dates_are_rejected(client, headers):
    assert log_trip(client, headers, 1, day=date.today() + timedelta(days=2)).status_code == 422
    assert log_trip(client, headers, 1, day=date.today() - timedelta(days=8)).status_code == 422
    assert log_trip(client, headers, 1, day=date.today() - timedelta(days=7)).status_code == 201


def test_distance_limits(client, headers):
    assert log_trip(client, headers, 61, ["Walking"]).status_code == 422
    assert log_trip(client, headers, 0, ["Walking"]).status_code == 422
    assert log_trip(client, headers, 200, ["E-Bus"]).status_code == 201
    response = log_trip(client, headers, 150, ["E-Bus"])  # 350 km in one day
    assert response.status_code == 422
    assert "Daily distance limit" in response.json()["detail"]


def test_empty_gps_route_is_rejected(client, headers):
    assert log_trip(client, headers, gps_points=[]).status_code == 422


def test_modes_without_factor_rows_are_kept(client, db, headers):
    db.execute(delete(EmissionFactor).where(EmissionFactor.mode == "Walking"))
    db.commit()

    body = log_trip(client, headers, 10, ["Walking", "E-Bus"]).json()
    assert body["transport_modes"] == ["Walking", "E-Bus"]
    assert client.get(f"/trips/{body['id']}", headers=headers).json()["transport_modes"] == ["Walking", "E-Bus"]


def test_merged_day_keeps_exact_co2(client, headers):
    a = log_trip(client, headers, 2, ["Bicycle"]).json()
    b = log_trip(client, headers, 30, ["E-Bus"]).json()

    stats = client.get("/trips/stats", headers=headers).json()
    assert stats["total_co2_kg"] == round(a["co2_emitted_kg"] + b["co2_emitted_kg"], 2)
    home = client.get("/homepage/summary", headers=headers).json()
    assert home["co2_saved_kg"] == round(a["co2_saved_kg"] + b["co2_saved_kg"], 2)


def test_each_user_can_redeem_a_voucher_once(client, db, headers):
    voucher = Voucher(title="Coffee", description="d", credits=1, status=VoucherStatus.pending, rating=5, availability="a")
    db.add(voucher)
    db.commit()
    other_headers = auth_headers(db, make_user(db, "other@example.com"))
    log_trip(client, headers, 10)
    log_trip(client, other_headers, 10)

    assert client.post(f"/vouchers/{voucher.id}/redeem", headers=headers).status_code == 200
    assert client.post(f"/vouchers/{voucher.id}/redeem", headers=other_headers).status_code == 200
    again = client.post(f"/vouchers/{voucher.id}/redeem", headers=headers)
    assert again.json() == {"detail": "Voucher already redeemed"}

    # Status is personal, and nobody learns who else redeemed it.
    assert client.get("/vouchers", headers=headers).json()[0]["status"] == "redeemed"
    public = client.get("/vouchers").json()[0]
    assert public["status"] == "pending"
    assert "redeemed_by_user_id" not in public


def test_homepage_and_wallet_agree_on_weekly_credits(client, headers):
    log_trip(client, headers, 10, day=date.today() - timedelta(days=7))

    home = client.get("/homepage/summary", headers=headers).json()
    wallet = client.get("/wallet/summary", headers=headers).json()
    assert home["credits_this_week"] == wallet["credits_this_week"]
    assert home["balance_credits"] == wallet["balance_credits"]


def test_health_reports_database_outage(client, monkeypatch):
    from sqlalchemy.exc import OperationalError
    from sqlalchemy.orm import Session

    def broken(*_args, **_kwargs):
        raise OperationalError("SELECT 1", {}, Exception("down"))

    monkeypatch.setattr(Session, "execute", broken)
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json()["status"] == "error"
