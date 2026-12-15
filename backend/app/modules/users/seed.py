import asyncio

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import dispose_engine, get_session_factory
from app.core.logging import configure_logging, get_logger
from app.core.rbac import (
    PERMISSION_DEFINITIONS,
    ROLE_DESCRIPTIONS,
    ROLE_PERMISSIONS,
)
from app.core.security import hash_password
from app.core.storage import get_object_storage
from app.models.identity import Permission, Role, RolePermission, User

logger = get_logger(__name__)


async def seed_rbac_and_admin(session: AsyncSession) -> None:
    """Idempotently seed system permissions, 7 default roles, and bootstrap admin."""
    settings = get_settings()

    # 1. Seed permissions
    existing_perms = {
        perm.code: perm
        for perm in (await session.execute(select(Permission))).scalars().all()
    }
    for code, (module, description) in PERMISSION_DEFINITIONS.items():
        perm = existing_perms.get(code.value)
        if perm is None:
            perm = Permission(
                code=code.value,
                module=module,
                description=description,
            )
            session.add(perm)
            existing_perms[code.value] = perm
        else:
            perm.module = module
            perm.description = description
    await session.flush()

    # 2. Seed roles and role_permissions
    existing_roles = {
        role.name: role
        for role in (await session.execute(select(Role))).scalars().all()
    }
    existing_links = {
        (link.role_id, link.permission_id)
        for link in (await session.execute(select(RolePermission))).scalars().all()
    }

    for role_name, perm_codes in ROLE_PERMISSIONS.items():
        role = existing_roles.get(role_name.value)
        if role is None:
            role = Role(
                name=role_name.value,
                description=ROLE_DESCRIPTIONS.get(role_name),
                is_system=True,
            )
            session.add(role)
            await session.flush()
            existing_roles[role_name.value] = role
        else:
            role.description = ROLE_DESCRIPTIONS.get(role_name)
            role.is_system = True

        for perm_code in perm_codes:
            perm = existing_perms[perm_code.value]
            if (role.id, perm.id) not in existing_links:
                session.add(RolePermission(role_id=role.id, permission_id=perm.id))
                existing_links.add((role.id, perm.id))

    # 3. Seed bootstrap admin user (only when configured in environment/.env)
    admin_email = settings.bootstrap_admin_email.strip().lower()
    admin_password = settings.bootstrap_admin_password
    if not admin_email or not admin_password:
        logger.info("bootstrap_admin_skipped", reason="missing_env_credentials")
    else:
        admin_user = (
            await session.execute(select(User).where(User.email == admin_email))
        ).scalar_one_or_none()
        if admin_user is None:
            admin_user = User(
                email=admin_email,
                full_name=settings.bootstrap_admin_name,
                password_hash=hash_password(admin_password),
                is_active=True,
                is_superuser=True,
            )
            session.add(admin_user)
            logger.info("seeded_bootstrap_admin", email=admin_email)

    await session.commit()


async def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    session_factory = get_session_factory()
    async with session_factory() as session:
        await seed_rbac_and_admin(session)

    try:
        get_object_storage().ensure_bucket()
    except Exception as exc:
        logger.warning("seed_bucket_ensure_skipped", error=str(exc))

    await dispose_engine()
    logger.info("seed_completed")


if __name__ == "__main__":
    asyncio.run(main())
