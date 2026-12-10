from datetime import date

import pytest
from sqlalchemy import select

from app.core.enums import Role, VoucherStatus
from app.models import EmissionFactor, User, Voucher
from tests.conftest import PASSWORD, auth_headers, make_user


@pytest.fixture
def admin(db):
    user = make_user(db, "admin@example.com")
    user.role = Role.admin
    db.commit()
    return user


@pytest.fixture
def admin_headers(db, admin):
    return auth_headers(db, admin)


def log_trip(client, headers, km, modes):
    return client.post(
        "/trips", headers=headers, json={"date": date.today().isoformat(), "distance_km": km, "transport_modes": modes}
    )


def test_admin_routes_require_admin_role(client, headers):
    assert client.get("/admin/users").status_code == 401
    response = client.get("/admin/users", headers=headers)
    assert response.status_code == 403
    assert response.json() == {"detail": "Administrator access required"}


def test_admin_lists_users_with_totals(client, user, headers, admin_headers):
    log_trip(client, headers, 10, ["Walking"])  # 5 credits, 5 kg saved

    rows = {row["email"]: row for row in client.get("/admin/users", headers=admin_headers).json()}
    assert rows["khoa@example.com"]["credits_balance"] == 5
    assert rows["khoa@example.com"]["trip_count"] == 1
    assert rows["khoa@example.com"]["co2_saved_kg"] == 5.0
    assert rows["khoa@example.com"]["is_active"] is True
    assert rows["admin@example.com"]["role"] == "admin"


def test_admin_creates_updates_and_deletes_a_user(client, db, admin_headers):
    created = client.post("/admin/users", headers=admin_headers, json={"email": "new@example.com", "full_name": "New"})
    assert created.status_code == 201
    user_id = created.json()["id"]

    duplicate = client.post("/admin/users", headers=admin_headers, json={"email": "NEW@example.com", "full_name": "X"})
    assert duplicate.status_code == 409

    updated = client.patch(
        f"/admin/users/{user_id}", headers=admin_headers, json={"full_name": "Renamed", "is_active": False}
    )
    assert updated.status_code == 200
    assert updated.json()["full_name"] == "Renamed"
    assert updated.json()["is_active"] is False

    assert client.delete(f"/admin/users/{user_id}", headers=admin_headers).status_code == 204
    db.expire_all()
    assert db.get(User, user_id) is None
    assert client.get(f"/admin/users/{user_id}", headers=admin_headers).status_code == 404


def test_deleting_a_user_removes_their_data(client, db, user, headers, admin_headers):
    log_trip(client, headers, 10, ["Walking"])
    voucher = Voucher(title="T", description="d", credits=1, status=VoucherStatus.pending, rating=5, availability="a")
    db.add(voucher)
    db.commit()
    assert client.post(f"/vouchers/{voucher.id}/redeem", headers=headers).status_code == 200

    assert client.delete(f"/admin/users/{user.id}", headers=admin_headers).status_code == 204
    assert client.get("/admin/trips", headers=admin_headers).json() == []
    assert client.get("/admin/overview", headers=admin_headers).json()["vouchers_redeemed"] == 0


def test_disabled_user_is_locked_out(client, user, headers, admin_headers):
    client.patch(f"/admin/users/{user.id}", headers=admin_headers, json={"is_active": False})

    assert client.get("/auth/me", headers=headers).status_code == 403
    login = client.post("/auth/login", json={"email": "khoa@example.com", "password": PASSWORD})
    assert login.status_code == 403


def test_admin_cannot_lock_themselves_out(client, admin, admin_headers):
    assert client.patch(f"/admin/users/{admin.id}", headers=admin_headers, json={"role": "user"}).status_code == 400
    assert client.patch(f"/admin/users/{admin.id}", headers=admin_headers, json={"is_active": False}).status_code == 400
    assert client.delete(f"/admin/users/{admin.id}", headers=admin_headers).status_code == 400


def test_admin_adjusts_credits(client, user, headers, admin_headers):
    response = client.post(
        f"/admin/users/{user.id}/credits", headers=admin_headers, json={"amount": 50, "reason": "Event bonus"}
    )
    assert response.status_code == 200
    assert response.json()["credits_balance"] == 50

    wallet = client.get("/wallet/summary", headers=headers).json()
    assert wallet["balance_credits"] == 50
    assert wallet["history"][0]["title"] == "Admin adjustment: Event bonus"

    too_much = client.post(f"/admin/users/{user.id}/credits", headers=admin_headers, json={"amount": -51, "reason": "x"})
    assert too_much.status_code == 400


def test_admin_trips_list(client, headers, admin_headers):
    log_trip(client, headers, 4, ["Bicycle"])

    trips = client.get("/admin/trips", headers=admin_headers).json()
    assert len(trips) == 1
    assert trips[0]["user_email"] == "khoa@example.com"
    assert trips[0]["transport_modes"] == ["Bicycle"]
    assert trips[0]["co2_saved_kg"] == 2.0


def test_emission_factor_management(client, db, headers, admin_headers):
    factors = {row["mode"]: row for row in client.get("/admin/emission-factors", headers=admin_headers).json()}
    assert factors["Walking"]["unit"] == "kg CO₂/km"

    # A new mode becomes usable for trips right away.
    assert log_trip(client, headers, 5, ["Metro"]).status_code == 422
    created = client.put("/admin/emission-factors/Metro", headers=admin_headers, json={"factor": 0.03})
    assert created.status_code == 200
    assert created.json()["source"] == "custom"
    assert log_trip(client, headers, 5, ["Metro"]).status_code == 201

    assert client.put("/admin/emission-factors/Metro", headers=admin_headers, json={"factor": -1}).status_code == 422
    assert client.delete("/admin/emission-factors/Metro", headers=admin_headers).status_code == 204
    assert db.scalar(select(EmissionFactor).where(EmissionFactor.mode == "Metro")) is None
    assert client.delete("/admin/emission-factors/Nope", headers=admin_headers).status_code == 404


def test_admin_overview(client, db, user, headers, admin_headers):
    log_trip(client, headers, 10, ["Walking"])
    log_trip(client, headers, 10, ["Petrol Car"])
    voucher = Voucher(
        title="T", description="d", credits=2, status=VoucherStatus.pending, category="green", rating=5, availability="a"
    )
    db.add(voucher)
    db.commit()
    client.post(f"/vouchers/{voucher.id}/redeem", headers=headers)

    body = client.get("/admin/overview", headers=admin_headers).json()
    assert body["total_users"] == 2
    assert body["active_users"] == 2
    assert body["total_trips"] == 2
    assert body["co2_saved_kg"] == 5.0
    assert body["credits_issued"] == 5
    assert body["credits_redeemed"] == 2
    assert body["vouchers_redeemed"] == 1
    assert body["voucher_categories"] == [{"category": "green", "count": 1}]
    assert len(body["monthly"]) == 6
    assert body["monthly"][-1]["trips"] == 2
