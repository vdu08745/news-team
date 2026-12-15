from httpx import AsyncClient

from app.core.config import get_settings
from tests.conftest import login_and_get_headers


async def test_health_live(client: AsyncClient) -> None:
    resp = await client.get("/health/live")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


async def test_login_refresh_rotation_reuse_detection_and_logout(
    client: AsyncClient,
) -> None:
    settings = get_settings()

    # Invalid password rejected
    bad_resp = await client.post(
        "/api/v1/auth/login",
        json={
            "email": settings.bootstrap_admin_email,
            "password": "WrongPassword123",
        },
    )
    assert bad_resp.status_code == 401
    assert bad_resp.json()["error"]["code"] == "INVALID_CREDENTIALS"

    # Valid login
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={
            "email": settings.bootstrap_admin_email,
            "password": settings.bootstrap_admin_password,
        },
    )
    assert login_resp.status_code == 200
    tokens = login_resp.json()
    assert tokens["token_type"] == "bearer"
    assert tokens["access_token"]
    assert tokens["refresh_token"]

    # /auth/me works
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    me_resp = await client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == settings.bootstrap_admin_email
    assert "ADMIN" in me_resp.json()["global_roles"]

    # Rotate refresh token
    refresh_resp = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refresh_resp.status_code == 200
    rotated = refresh_resp.json()
    assert rotated["refresh_token"] != tokens["refresh_token"]

    # Reusing already-rotated refresh token triggers revocation of all sessions
    reuse_resp = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert reuse_resp.status_code == 401
    assert reuse_resp.json()["error"]["code"] == "REFRESH_TOKEN_REVOKED"

    # Previously rotated token should now also be revoked
    post_reuse_resp = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": rotated["refresh_token"]},
    )
    assert post_reuse_resp.status_code == 401

    # Fresh login & logout revokes refresh token
    login2 = await client.post(
        "/api/v1/auth/login",
        json={
            "email": settings.bootstrap_admin_email,
            "password": settings.bootstrap_admin_password,
        },
    )
    t2 = login2.json()
    logout_resp = await client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {t2['access_token']}"},
        json={"refresh_token": t2["refresh_token"]},
    )
    assert logout_resp.status_code == 204
    after_logout = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": t2["refresh_token"]},
    )
    assert after_logout.status_code == 401


async def test_user_crud_and_deactivation(client: AsyncClient) -> None:
    settings = get_settings()
    admin_headers = await login_and_get_headers(
        client, settings.bootstrap_admin_email, settings.bootstrap_admin_password
    )

    # Create user
    create_resp = await client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "writer@newsroom.local",
            "full_name": "Alex Writer",
            "password": "WriterPass123!",
        },
    )
    assert create_resp.status_code == 201
    writer_id = create_resp.json()["id"]

    # Duplicate email returns 409
    dup_resp = await client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "WRITER@newsroom.local",
            "full_name": "Duplicate Writer",
            "password": "WriterPass123!",
        },
    )
    assert dup_resp.status_code == 409

    # Non-admin writer cannot list or create users
    writer_headers = await login_and_get_headers(
        client, "writer@newsroom.local", "WriterPass123!"
    )
    assert (await client.get("/api/v1/users", headers=writer_headers)).status_code == 403
    assert (
        await client.post(
            "/api/v1/users",
            headers=writer_headers,
            json={
                "email": "other@newsroom.local",
                "full_name": "Other",
                "password": "Password123!",
            },
        )
    ).status_code == 403

    # Deactivate writer
    patch_resp = await client.patch(
        f"/api/v1/users/{writer_id}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["is_active"] is False

    # Disabled user cannot log in or use old JWT
    assert (
        await client.post(
            "/api/v1/auth/login",
            json={"email": "writer@newsroom.local", "password": "WriterPass123!"},
        )
    ).status_code == 401
    assert (await client.get("/api/v1/auth/me", headers=writer_headers)).status_code == 401
