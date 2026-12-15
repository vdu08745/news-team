from httpx import AsyncClient

from app.core.config import get_settings
from tests.conftest import login_and_get_headers


async def test_project_channel_crud_and_cross_project_rbac(
    client: AsyncClient,
) -> None:
    settings = get_settings()
    admin_headers = await login_and_get_headers(
        client, settings.bootstrap_admin_email, settings.bootstrap_admin_password
    )

    # Admin creates two users
    u1_resp = await client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "lead@newsroom.local",
            "full_name": "Lead Producer",
            "password": "Password123!",
        },
    )
    assert u1_resp.status_code == 201
    lead_id = u1_resp.json()["id"]

    u2_resp = await client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "email": "editor@newsroom.local",
            "full_name": "Video Editor",
            "password": "Password123!",
        },
    )
    assert u2_resp.status_code == 201
    editor_id = u2_resp.json()["id"]

    # Admin creates two projects: A and B
    proj_a = (
        await client.post(
            "/api/v1/projects",
            headers=admin_headers,
            json={"name": "Tech Daily", "slug": "tech-daily", "default_language": "en"},
        )
    ).json()
    proj_b = (
        await client.post(
            "/api/v1/projects",
            headers=admin_headers,
            json={"name": "Finance Watch", "slug": "finance-watch", "default_language": "en"},
        )
    ).json()

    # Assign lead as MANAGER in Project A, and WRITER in Project B
    assign_a = await client.post(
        f"/api/v1/projects/{proj_a['id']}/members",
        headers=admin_headers,
        json={"user_id": lead_id, "role_name": "MANAGER"},
    )
    assert assign_a.status_code == 201

    assign_b = await client.post(
        f"/api/v1/projects/{proj_b['id']}/members",
        headers=admin_headers,
        json={"user_id": lead_id, "role_name": "WRITER"},
    )
    assert assign_b.status_code == 201

    # Admin creates a channel in Project B
    chan_b = (
        await client.post(
            f"/api/v1/projects/{proj_b['id']}/channels",
            headers=admin_headers,
            json={
                "name": "Finance Shorts",
                "platform": "YOUTUBE",
                "default_aspect_ratio": "9:16",
                "default_duration_sec": 60,
            },
        )
    ).json()

    lead_headers = await login_and_get_headers(
        client, "lead@newsroom.local", "Password123!"
    )

    # Lead can manage Project A (create channel, update project, assign editor)
    assert (
        await client.patch(
            f"/api/v1/projects/{proj_a['id']}",
            headers=lead_headers,
            json={"description": "Updated Tech Daily"},
        )
    ).status_code == 200

    chan_a_resp = await client.post(
        f"/api/v1/projects/{proj_a['id']}/channels",
        headers=lead_headers,
        json={
            "name": "Tech TikTok",
            "platform": "TIKTOK",
            "default_aspect_ratio": "9:16",
            "default_duration_sec": 45,
        },
    )
    assert chan_a_resp.status_code == 201

    # Duplicate channel name in Project A returns 409
    dup_chan = await client.post(
        f"/api/v1/projects/{proj_a['id']}/channels",
        headers=lead_headers,
        json={"name": "Tech TikTok", "platform": "TIKTOK"},
    )
    assert dup_chan.status_code == 409

    assign_editor = await client.post(
        f"/api/v1/projects/{proj_a['id']}/members",
        headers=lead_headers,
        json={"user_id": editor_id, "role_name": "EDITOR"},
    )
    assert assign_editor.status_code == 201
    editor_member_id = assign_editor.json()["id"]

    # Lead is only WRITER in Project B -> forbidden from mutating Project B or its channels
    assert (
        await client.patch(
            f"/api/v1/projects/{proj_b['id']}",
            headers=lead_headers,
            json={"name": "Hijacked"},
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/projects/{proj_b['id']}/channels",
            headers=lead_headers,
            json={"name": "Rogue Channel", "platform": "YOUTUBE"},
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/channels/{chan_b['id']}",
            headers=lead_headers,
            json={"name": "Hijacked Channel"},
        )
    ).status_code == 403

    # Editor (only in Project A) cannot view Project B at all, and only sees Project A in list
    editor_headers = await login_and_get_headers(
        client, "editor@newsroom.local", "Password123!"
    )
    editor_projects = (await client.get("/api/v1/projects", headers=editor_headers)).json()
    assert editor_projects["total"] == 1
    assert editor_projects["items"][0]["id"] == proj_a["id"]
    assert (
        await client.get(f"/api/v1/projects/{proj_b['id']}", headers=editor_headers)
    ).status_code == 403
    assert (
        await client.get("/api/v1/audit-logs", headers=editor_headers)
    ).status_code == 403

    # Lead (MANAGER) can view roles & audit logs, remove member, but cannot create global users
    assert (await client.get("/api/v1/roles", headers=lead_headers)).status_code == 200
    assert (
        await client.get("/api/v1/audit-logs", headers=lead_headers)
    ).status_code == 200
    assert (
        await client.post(
            "/api/v1/users",
            headers=lead_headers,
            json={
                "email": "blocked@newsroom.local",
                "full_name": "Blocked",
                "password": "Password123!",
            },
        )
    ).status_code == 403
    assert (
        await client.delete(
            f"/api/v1/projects/{proj_a['id']}/members/{editor_member_id}",
            headers=lead_headers,
        )
    ).status_code == 204
