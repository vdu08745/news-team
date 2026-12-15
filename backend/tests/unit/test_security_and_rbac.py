from datetime import UTC, datetime, timedelta

from cryptography.fernet import Fernet
import jwt
import pytest

from app.core.config import get_settings
from app.core.exceptions import AuthenticationError
from app.core.rbac import (
    ALL_PERMISSIONS,
    PERMISSION_DEFINITIONS,
    ROLE_PERMISSIONS,
    PermissionCode,
    RoleName,
    roles_have_permission,
)
from app.core.security import (
    create_access_token,
    decode_access_token,
    decrypt_secret,
    encrypt_secret,
    hash_password,
    verify_password,
)


def test_argon2id_password_hashing_and_verification() -> None:
    hashed = hash_password("StrongPassword!234")
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPassword!234", hashed) is True
    assert verify_password("WrongPassword", hashed) is False
    assert verify_password("StrongPassword!234", "corrupted-hash") is False


def test_jwt_create_decode_and_expiration() -> None:
    token, expires_in = create_access_token(
        user_id="11111111-1111-1111-1111-111111111111",
        email="writer@newsroom.local",
        is_superuser=False,
        expires_minutes=5,
    )
    assert expires_in == 300
    payload = decode_access_token(token)
    assert payload["sub"] == "11111111-1111-1111-1111-111111111111"
    assert payload["email"] == "writer@newsroom.local"
    assert payload["is_superuser"] is False

    settings = get_settings()
    expired_token = jwt.encode(
        {
            "sub": "11111111-1111-1111-1111-111111111111",
            "type": "access",
            "exp": int((datetime.now(UTC) - timedelta(minutes=1)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    with pytest.raises(AuthenticationError) as exc_info:
        decode_access_token(expired_token)
    assert exc_info.value.code == "TOKEN_EXPIRED"

    with pytest.raises(AuthenticationError):
        decode_access_token("not.a.valid.jwt")


def test_fernet_secret_encryption_roundtrip(monkeypatch: pytest.MonkeyPatch) -> None:
    key = Fernet.generate_key().decode("utf-8")
    monkeypatch.setenv("ENCRYPTION_KEY", key)
    get_settings.cache_clear()
    try:
        ciphertext = encrypt_secret("oauth-refresh-secret-value")
        assert ciphertext != "oauth-refresh-secret-value"
        assert decrypt_secret(ciphertext) == "oauth-refresh-secret-value"
    finally:
        get_settings.cache_clear()


def test_rbac_permission_matrix_for_all_seven_roles() -> None:
    assert set(ROLE_PERMISSIONS.keys()) == set(RoleName)
    assert set(PERMISSION_DEFINITIONS.keys()) == set(ALL_PERMISSIONS)

    # ADMIN holds every permission
    assert ROLE_PERMISSIONS[RoleName.ADMIN] == ALL_PERMISSIONS

    # MANAGER holds all except global user mutation
    assert PermissionCode.USERS_WRITE not in ROLE_PERMISSIONS[RoleName.MANAGER]
    assert PermissionCode.PROJECTS_WRITE in ROLE_PERMISSIONS[RoleName.MANAGER]
    assert PermissionCode.PROJECTS_MANAGE_MEMBERS in ROLE_PERMISSIONS[RoleName.MANAGER]

    # Role-specific boundary checks
    assert roles_have_permission({RoleName.RESEARCHER}, PermissionCode.EVENTS_VERIFY)
    assert not roles_have_permission({RoleName.RESEARCHER}, PermissionCode.SCRIPTS_WRITE)

    assert roles_have_permission({RoleName.WRITER}, PermissionCode.SCRIPTS_WRITE)
    assert not roles_have_permission({RoleName.WRITER}, PermissionCode.REVIEWS_DECIDE)

    assert roles_have_permission({RoleName.EDITOR}, PermissionCode.VIDEOS_WRITE)
    assert not roles_have_permission({RoleName.EDITOR}, PermissionCode.REVIEWS_FINAL_APPROVE)

    assert roles_have_permission({RoleName.REVIEWER}, PermissionCode.REVIEWS_FINAL_APPROVE)
    assert not roles_have_permission({RoleName.REVIEWER}, PermissionCode.PUBLISHING_EXECUTE)

    assert roles_have_permission({RoleName.PUBLISHER}, PermissionCode.PUBLISHING_EXECUTE)
    assert not roles_have_permission({RoleName.PUBLISHER}, PermissionCode.SCRIPTS_WRITE)
