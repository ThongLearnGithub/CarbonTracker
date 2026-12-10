"""Partner merchants, vouchers linked by merchant code, and the codes users get when they redeem."""
import re
from datetime import date

import pytest

from app.core.enums import Role
from tests.conftest import auth_headers, make_user


@pytest.fixture
def admin(db):
    user = make_user(db, "admin@example.com")
    user.role = Role.admin
    db.commit()
    return user


@pytest.fixture
def admin_headers(db, admin):
    return auth_headers(db, admin)


def earn(client, headers, km=40):
    body = {"date": date.today().isoformat(), "distance_km": km, "transport_modes": ["Walking"]}
    assert client.post("/trips", headers=headers, json=body).status_code == 201


def create_merchant(client, admin_headers, **fields):
    body = {"code": "cf001", "name": "Green Coffee", "contact": "0901 234 567", "address": "1 Le Loi, D1"} | fields
    response = client.post("/admin/merchants", headers=admin_headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def create_voucher(client, admin_headers, **fields):
    body = {"title": "Free Latte", "credits": 4, "category": "food"} | fields
    response = client.post("/admin/vouchers", headers=admin_headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def redeem(client, headers, voucher_id):
    response = client.post(f"/vouchers/{voucher_id}/redeem", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


# ---------- merchants ----------

def test_merchant_routes_require_admin(client, headers):
    assert client.get("/admin/merchants").status_code == 401
    assert client.post("/admin/merchants", headers=headers, json={"code": "AB", "name": "X"}).status_code == 403
    assert client.get("/admin/redemption-codes/CT-ABCDEF", headers=headers).status_code == 403


def test_admin_creates_lists_and_updates_merchants(client, admin_headers):
    merchant = create_merchant(client, admin_headers)
    assert merchant["code"] == "CF001"  # stored upper-case
    assert merchant["is_active"] is True
    assert merchant["voucher_count"] == 0

    assert client.post("/admin/merchants", headers=admin_headers, json={"code": "CF001", "name": "Copy"}).status_code == 409
    assert client.post("/admin/merchants", headers=admin_headers, json={"code": "c f", "name": "Bad"}).status_code == 422
    assert client.post("/admin/merchants", headers=admin_headers, json={"code": "OK1", "name": "  "}).status_code == 400

    other = create_merchant(client, admin_headers, code="BK02", name="Bike Shop")
    assert [row["code"] for row in client.get("/admin/merchants", headers=admin_headers).json()] == ["BK02", "CF001"]

    response = client.patch(f"/admin/merchants/{other['id']}", headers=admin_headers, json={"code": "cf001"})
    assert response.status_code == 409
    response = client.patch(f"/admin/merchants/{other['id']}", headers=admin_headers, json={"name": "Bike Hub", "is_active": False})
    assert response.status_code == 200
    assert response.json()["name"] == "Bike Hub"
    assert response.json()["is_active"] is False


def test_merchant_with_vouchers_cannot_be_deleted(client, admin_headers):
    merchant = create_merchant(client, admin_headers)
    empty = create_merchant(client, admin_headers, code="EMPTY", name="Nobody")
    create_voucher(client, admin_headers, merchant_code="CF001")

    assert client.delete(f"/admin/merchants/{merchant['id']}", headers=admin_headers).status_code == 400
    assert client.delete(f"/admin/merchants/{empty['id']}", headers=admin_headers).status_code == 204
    assert client.get(f"/admin/merchants/{empty['id']}", headers=admin_headers).status_code == 404


# ---------- vouchers ----------

def test_voucher_is_linked_by_merchant_code(client, admin_headers):
    merchant = create_merchant(client, admin_headers)
    voucher = create_voucher(client, admin_headers, merchant_code=" cf001 ")
    assert voucher["merchant_id"] == merchant["id"]
    assert voucher["merchant_code"] == "CF001"
    assert voucher["merchant_name"] == "Green Coffee"

    assert client.post("/admin/vouchers", headers=admin_headers, json={"title": "X", "credits": 1, "merchant_code": "NOPE"}).status_code == 400

    # Detach with null (or ""), attach again by code.
    response = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"merchant_code": None})
    assert response.json()["merchant_id"] is None
    response = client.patch(f"/admin/vouchers/{voucher['id']}", headers=admin_headers, json={"merchant_code": "CF001"})
    assert response.json()["merchant_code"] == "CF001"
    assert client.get(f"/admin/merchants/{merchant['id']}", headers=admin_headers).json()["voucher_count"] == 1


def test_deactivated_merchant_takes_its_vouchers_out_of_the_catalog(client, admin_headers, headers):
    merchant = create_merchant(client, admin_headers)
    voucher = create_voucher(client, admin_headers, merchant_code="CF001")
    earn(client, headers)
    redeemed = create_voucher(client, admin_headers, title="Cookie", merchant_code="CF001")
    redeem(client, headers, redeemed["id"])

    client.patch(f"/admin/merchants/{merchant['id']}", headers=admin_headers, json={"is_active": False})

    # New vouchers cannot use it, and its vouchers can no longer be redeemed.
    assert client.post("/admin/vouchers", headers=admin_headers, json={"title": "X", "credits": 1, "merchant_code": "CF001"}).status_code == 400
    assert client.post(f"/vouchers/{voucher['id']}/redeem", headers=headers).status_code == 400
    # The user still sees what they redeemed; anonymous callers see neither.
    assert [row["title"] for row in client.get("/vouchers", headers=headers).json()] == ["Cookie"]
    assert client.get("/vouchers").json() == []


# ---------- codes ----------

def test_redeeming_issues_a_unique_code_with_the_merchant_prefix(client, admin_headers, headers, db):
    create_merchant(client, admin_headers)
    shop_voucher = create_voucher(client, admin_headers, merchant_code="CF001")
    own_voucher = create_voucher(client, admin_headers, title="Plant a Tree")
    earn(client, headers)

    first = redeem(client, headers, shop_voucher["id"])
    assert first["merchant_name"] == "Green Coffee"
    assert re.fullmatch(r"CF001-[2-9A-HJKMNP-Z]{6}", first["redemption_code"])
    assert first["used_at"] is None
    second = redeem(client, headers, own_voucher["id"])
    assert re.fullmatch(r"CT-[2-9A-HJKMNP-Z]{6}", second["redemption_code"])

    # The code is the caller's own: shown in their catalog, never to others.
    mine = {row["id"]: row for row in client.get("/vouchers", headers=headers).json()}
    assert mine[shop_voucher["id"]]["redemption_code"] == first["redemption_code"]
    other = auth_headers(db, make_user(db, "other@example.com"))
    assert all(row["redemption_code"] is None for row in client.get("/vouchers", headers=other).json())

    rows = client.get("/admin/redemptions", headers=admin_headers).json()
    assert {row["code"] for row in rows} == {first["redemption_code"], second["redemption_code"]}
    by_shop = client.get(f"/admin/redemptions?merchant_id={shop_voucher['merchant_id']}", headers=admin_headers).json()
    assert [row["code"] for row in by_shop] == [first["redemption_code"]]


def test_shop_checks_and_uses_a_code_once(client, admin_headers, headers, admin):
    merchant = create_merchant(client, admin_headers)
    voucher = create_voucher(client, admin_headers, merchant_code="CF001")
    earn(client, headers)
    code = redeem(client, headers, voucher["id"])["redemption_code"]

    # Case and spaces typed at the counter do not matter.
    typed = " " + code.lower().replace("-", " - ") + " "
    found = client.get(f"/admin/redemption-codes/{typed}", headers=admin_headers)
    assert found.status_code == 200
    assert found.json()["code"] == code
    assert found.json()["user_email"] == "khoa@example.com"
    assert found.json()["merchant_code"] == "CF001"
    assert found.json()["used_at"] is None
    assert client.get("/admin/redemption-codes/CF001-ZZZZZZ", headers=admin_headers).status_code == 404

    used = client.post(f"/admin/redemption-codes/{code}/use", headers=admin_headers)
    assert used.status_code == 200
    assert used.json()["used_at"] is not None
    assert used.json()["used_by_email"] == admin.email
    again = client.post(f"/admin/redemption-codes/{code}/use", headers=admin_headers)
    assert again.status_code == 409
    assert "already used" in again.json()["detail"]

    assert client.get(f"/admin/merchants/{merchant['id']}", headers=admin_headers).json()["used_count"] == 1
    assert client.get("/vouchers", headers=headers).json()[0]["used_at"] is not None

    undone = client.delete(f"/admin/redemption-codes/{code}/use", headers=admin_headers)
    assert undone.json()["used_at"] is None
    assert client.post(f"/admin/redemption-codes/{code}/use", headers=admin_headers).status_code == 200


def test_codes_of_a_deactivated_merchant_can_still_be_used(client, admin_headers, headers):
    merchant = create_merchant(client, admin_headers)
    voucher = create_voucher(client, admin_headers, merchant_code="CF001")
    earn(client, headers)
    code = redeem(client, headers, voucher["id"])["redemption_code"]
    client.patch(f"/admin/merchants/{merchant['id']}", headers=admin_headers, json={"is_active": False})
    assert client.post(f"/admin/redemption-codes/{code}/use", headers=admin_headers).status_code == 200
