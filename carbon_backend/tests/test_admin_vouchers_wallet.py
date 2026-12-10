"""Admin voucher management (soft delete, expiry), redemption history, per-user wallet and passwords."""
from datetime import date, datetime, timedelta

import pytest

from app.core.enums import Role
from app.models import User, Voucher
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


def earn(client, headers, km):
    response = client.post(
        "/trips", headers=headers, json={"date": date.today().isoformat(), "distance_km": km, "transport_modes": ["Walking"]}
    )
    assert response.status_code == 201


def create_voucher(client, admin_headers, **fields):
    body = {"title": "Free Bus Ticket", "credits": 4, "category": "transport"} | fields
    response = client.post("/admin/vouchers", headers=admin_headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()


# ---------- vouchers ----------

def test_voucher_routes_require_admin(client, headers):
    assert client.get("/admin/vouchers").status_code == 401
    assert client.post("/admin/vouchers", headers=headers, json={"title": "X", "credits": 1}).status_code == 403
    assert client.get("/admin/redemptions", headers=headers).status_code == 403


def test_admin_creates_and_updates_a_voucher(client, admin_headers):
    voucher = create_voucher(client, admin_headers, title="  Plant a Tree ", category=" Green ", rating=4.5)
    assert voucher["title"] == "Plant a Tree"
    assert voucher["category"] == "green"
    assert voucher["status"] == "pending"
    assert voucher["availability_label"] == "Always available"
    assert voucher["is_archived"] is False
    assert voucher["redemption_count"] == 0

    # Shows up in the public catalog right away.
    assert [row["title"] for row in client.get("/vouchers").json()] == ["Plant a Tree"]

    updated = client.patch(
        f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"credits": 10, "description": "We plant one"}
    )
    assert updated.status_code == 200
    assert updated.json()["credits"] == 10
    assert updated.json()["description"] == "We plant one"
    assert updated.json()["title"] == "Plant a Tree"  # untouched fields stay

    cleared = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"category": None})
    assert cleared.json()["category"] is None


@pytest.mark.parametrize(
    "body",
    [
        {"title": "", "credits": 1},
        {"title": "X", "credits": 0},
        {"title": "X", "credits": -5},
        {"title": "X", "credits": 1, "rating": 6},
        {"title": "X"},
    ],
)
def test_voucher_validation(client, admin_headers, body):
    assert client.post("/admin/vouchers", headers=admin_headers, json=body).status_code == 422


def test_unknown_voucher_is_404(client, admin_headers):
    assert client.get("/admin/vouchers/999", headers=admin_headers).status_code == 404
    assert client.patch("/admin/vouchers/999", headers=admin_headers, json={"credits": 2}).status_code == 404
    assert client.delete("/admin/vouchers/999", headers=admin_headers).status_code == 404


def test_voucher_expiry_date(client, headers, admin_headers):
    earn(client, headers, km=20)  # 10 credits
    expires = datetime.now().replace(microsecond=0) + timedelta(days=5, hours=1)
    days_left = (expires.date() - date.today()).days
    voucher = create_voucher(client, admin_headers, expires_at=expires.isoformat(), availability="ignored text")

    assert voucher["availability_label"] == f"{days_left} days left"
    assert client.get("/vouchers").json()[0]["availability"] == f"{days_left} days left"

    # Move the expiry into the past: the voucher is expired for everyone and cannot be redeemed.
    past = (datetime.now() - timedelta(minutes=1)).isoformat()
    expired = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"expires_at": past})
    assert expired.json()["status"] == "expired"
    assert expired.json()["availability_label"] == "Expired"
    assert client.get("/vouchers").json()[0]["status"] == "expired"
    redeem = client.post(f"/vouchers/{voucher['id']}/redeem", headers=headers)
    assert redeem.status_code == 400
    assert redeem.json() == {"detail": "Voucher expired"}

    # Removing the expiry date makes it available again, with the stored availability text.
    reopened = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"expires_at": None})
    assert reopened.json()["status"] == "pending"
    assert reopened.json()["availability_label"] == "ignored text"
    assert client.post(f"/vouchers/{voucher['id']}/redeem", headers=headers).status_code == 200


def test_expiry_with_timezone_is_stored_as_local_time(client, admin_headers):
    expires = (datetime.now().astimezone() + timedelta(days=3)).replace(microsecond=0)
    voucher = create_voucher(client, admin_headers, expires_at=expires.isoformat())
    assert voucher["expires_at"] == expires.replace(tzinfo=None).isoformat()


def test_admin_expires_and_reactivates_a_voucher(client, headers, admin_headers):
    earn(client, headers, km=20)
    voucher = create_voucher(client, admin_headers)

    expired = client.post(f"/admin/vouchers/{voucher['id']}/expire", headers=admin_headers)
    assert expired.status_code == 200
    assert expired.json()["status"] == "expired"
    assert client.post(f"/vouchers/{voucher['id']}/redeem", headers=headers).json() == {"detail": "Voucher expired"}

    active = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"status": "pending"})
    assert active.json()["status"] == "pending"
    assert client.post(f"/vouchers/{voucher['id']}/redeem", headers=headers).status_code == 200

    bad = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"status": "redeemed"})
    assert bad.status_code == 422


def test_deleting_a_voucher_archives_it_and_keeps_history(client, db, user, headers, admin_headers):
    earn(client, headers, km=20)  # 10 credits
    voucher = create_voucher(client, admin_headers)
    assert client.post(f"/vouchers/{voucher['id']}/redeem", headers=headers).status_code == 200
    other = make_user(db, "other@example.com")
    other_headers = auth_headers(db, other)

    assert client.delete(f"/admin/vouchers/{voucher['id']}", headers=admin_headers).status_code == 204

    # The row and everything that references it are still there; nobody gets their credits back.
    db.expire_all()
    assert db.get(Voucher, voucher["id"]).is_archived is True
    wallet = client.get("/wallet/summary", headers=headers).json()
    assert wallet["balance_credits"] == 6
    assert wallet["history"][0]["kind"] == "voucher_redeemed"
    assert len(client.get("/admin/redemptions", headers=admin_headers).json()) == 1
    assert client.get("/admin/overview", headers=admin_headers).json()["vouchers_redeemed"] == 1

    # Hidden from the catalog, except in the redeemer's own list.
    assert client.get("/vouchers").json() == []
    assert client.get("/vouchers", headers=other_headers).json() == []
    assert client.get(f"/vouchers/{voucher['id']}").status_code == 404
    mine = client.get("/vouchers", headers=headers).json()
    assert [(row["id"], row["status"]) for row in mine] == [(voucher["id"], "redeemed")]

    # No longer redeemable.
    client.post(
        f"/admin/users/{other.id}/credits", headers=admin_headers, json={"amount": 100, "reason": "test"}
    )
    blocked = client.post(f"/vouchers/{voucher['id']}/redeem", headers=other_headers)
    assert blocked.status_code == 400
    assert blocked.json() == {"detail": "Voucher is no longer available"}

    # Admins still see it (unless they filter it out) and can restore it.
    assert client.get("/admin/vouchers", headers=admin_headers).json()[0]["is_archived"] is True
    assert client.get("/admin/vouchers?include_archived=false", headers=admin_headers).json() == []
    restored = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"is_archived": False})
    assert restored.json()["is_archived"] is False
    assert client.post(f"/vouchers/{voucher['id']}/redeem", headers=other_headers).status_code == 200


# ---------- redemption history ----------

def test_redemption_history(client, db, user, headers, admin_headers):
    other = make_user(db, "other@example.com")
    other_headers = auth_headers(db, other)
    earn(client, headers, km=20)
    earn(client, other_headers, km=20)
    bus = create_voucher(client, admin_headers, title="Bus", credits=3)
    tree = create_voucher(client, admin_headers, title="Tree", credits=2, category="green")
    client.post(f"/vouchers/{bus['id']}/redeem", headers=headers)
    client.post(f"/vouchers/{tree['id']}/redeem", headers=headers)
    client.post(f"/vouchers/{bus['id']}/redeem", headers=other_headers)

    rows = client.get("/admin/redemptions", headers=admin_headers).json()
    assert len(rows) == 3
    assert rows[0]["user_email"] == "other@example.com"  # newest first
    assert {"voucher_title", "category", "credits", "redeemed_at", "user_name"} <= rows[0].keys()

    by_voucher = client.get(f"/admin/redemptions?voucher_id={bus['id']}", headers=admin_headers).json()
    assert sorted(row["user_email"] for row in by_voucher) == ["khoa@example.com", "other@example.com"]
    by_user = client.get(f"/admin/redemptions?user_id={user.id}", headers=admin_headers).json()
    assert sorted(row["voucher_title"] for row in by_user) == ["Bus", "Tree"]

    listed = {row["title"]: row for row in client.get("/admin/vouchers", headers=admin_headers).json()}
    assert listed["Bus"]["redemption_count"] == 2
    assert listed["Bus"]["credits_spent"] == 6
    assert listed["Tree"]["redemption_count"] == 1

    # The price paid is kept even if the voucher's price changes later.
    client.patch(f"/admin/vouchers/{bus['id']}", headers=admin_headers, json={"credits": 9})
    again = client.get(f"/admin/redemptions?voucher_id={bus['id']}", headers=admin_headers).json()
    assert {row["credits"] for row in again} == {3}


# ---------- wallet ----------

def test_admin_sees_a_users_wallet(client, user, headers, admin, admin_headers):
    earn(client, headers, km=10)  # +5
    client.post(f"/admin/users/{user.id}/credits", headers=admin_headers, json={"amount": 50, "reason": "Event bonus"})
    voucher = create_voucher(client, admin_headers, credits=4)
    client.post(f"/vouchers/{voucher['id']}/redeem", headers=headers)  # -4
    client.post(f"/admin/users/{user.id}/credits", headers=admin_headers, json={"amount": -10, "reason": "Correction"})

    response = client.get(f"/admin/users/{user.id}/wallet", headers=admin_headers)
    assert response.status_code == 200
    wallet = response.json()
    assert wallet["balance_credits"] == 41
    assert wallet["credits_earned"] == 5
    assert wallet["credits_spent"] == 4
    assert wallet["credits_adjusted"] == 40

    entries = wallet["entries"]  # newest first
    assert [entry["kind"] for entry in entries] == [
        "admin_adjustment",
        "voucher_redeemed",
        "admin_adjustment",
        "trip_earned",
    ]
    assert [entry["amount"] for entry in entries] == [-10, -4, 50, 5]
    assert [entry["balance_after"] for entry in entries] == [41, 51, 55, 5]
    assert entries[0]["title"] == "Admin adjustment: Correction"
    assert entries[0]["admin_email"] == "admin@example.com"
    assert entries[1]["voucher_id"] == voucher["id"]
    assert entries[1]["admin_email"] is None
    assert entries[3]["trip_id"] is not None

    assert client.get("/admin/users/999/wallet", headers=admin_headers).status_code == 404


def test_admin_adjustments_are_not_counted_as_earned(client, user, headers, admin_headers):
    earn(client, headers, km=10)  # +5 from a trip
    client.post(f"/admin/users/{user.id}/credits", headers=admin_headers, json={"amount": 50, "reason": "Bonus"})
    client.post(f"/admin/users/{user.id}/credits", headers=admin_headers, json={"amount": -3, "reason": "Fix"})

    wallet = client.get("/wallet/summary", headers=headers).json()
    assert wallet["balance_credits"] == 52
    assert wallet["credits_this_week"] == 5
    assert wallet["credits_this_month"] == 5
    # The mobile app shows both directions as admin adjustments, not as trips or voucher redemptions.
    assert [item["kind"] for item in wallet["history"]] == ["admin_adjustment", "admin_adjustment", "trip_earned"]

    home = client.get("/homepage/summary", headers=headers).json()
    assert home["balance_credits"] == 52
    assert home["credits_this_week"] == 5

    overview = client.get("/admin/overview", headers=admin_headers).json()
    assert overview["credits_issued"] == 5
    assert overview["credits_adjusted"] == 47
    assert overview["credits_redeemed"] == 0
    assert overview["monthly"][-1]["credits_issued"] == 5


def test_deleting_an_admin_keeps_their_adjustments(client, db, user, headers, admin_headers):
    second = make_user(db, "second-admin@example.com")
    second.role = Role.admin
    db.commit()
    client.post(
        f"/admin/users/{user.id}/credits", headers=auth_headers(db, second), json={"amount": 20, "reason": "Gift"}
    )

    assert client.delete(f"/admin/users/{second.id}", headers=admin_headers).status_code == 204

    entries = client.get(f"/admin/users/{user.id}/wallet", headers=admin_headers).json()["entries"]
    assert [(entry["amount"], entry["admin_email"]) for entry in entries] == [(20, None)]
    assert client.get("/wallet/summary", headers=headers).json()["balance_credits"] == 20


# ---------- passwords ----------

def test_admin_creates_a_user_with_a_password(client, admin_headers):
    created = client.post(
        "/admin/users",
        headers=admin_headers,
        json={"email": "boss@example.com", "full_name": "Boss", "role": "admin", "password": "first-password"},
    )
    assert created.status_code == 201
    login = client.post("/auth/login", json={"email": "boss@example.com", "password": "first-password"})
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "admin"


def test_admin_sets_a_users_password(client, db, user, headers, admin_headers):
    response = client.post(f"/admin/users/{user.id}/password", headers=admin_headers, json={"password": "brand-new-pass"})
    assert response.status_code == 204

    # Every existing session of that user is signed out.
    assert client.get("/auth/me", headers=headers).status_code == 401
    assert client.post("/auth/login", json={"email": user.email, "password": PASSWORD}).status_code == 401
    assert client.post("/auth/login", json={"email": user.email, "password": "brand-new-pass"}).status_code == 200


def test_password_rules(client, user, admin_headers, headers):
    too_short = client.post(f"/admin/users/{user.id}/password", headers=admin_headers, json={"password": "short"})
    assert too_short.status_code == 422
    assert client.post("/admin/users/999/password", headers=admin_headers, json={"password": "long-enough"}).status_code == 404
    forbidden = client.post(f"/admin/users/{user.id}/password", headers=headers, json={"password": "long-enough"})
    assert forbidden.status_code == 403


def test_admin_changing_own_password_keeps_current_session(client, db, admin, admin_headers):
    other_session = auth_headers(db, admin)

    response = client.post(f"/admin/users/{admin.id}/password", headers=admin_headers, json={"password": "new-admin-pass"})
    assert response.status_code == 204

    assert client.get("/auth/me", headers=admin_headers).status_code == 200
    assert client.get("/auth/me", headers=other_session).status_code == 401
    db.expire_all()
    assert db.get(User, admin.id) is not None
    assert client.post("/auth/login", json={"email": admin.email, "password": "new-admin-pass"}).status_code == 200
