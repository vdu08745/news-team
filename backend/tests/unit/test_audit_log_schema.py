from datetime import UTC, datetime
from ipaddress import IPv4Address, IPv6Address
from uuid import uuid4

from app.modules.users.schemas import AuditLogRead


def _audit_log(ip_address: object) -> AuditLogRead:
    return AuditLogRead(
        id=uuid4(),
        action="project.created",
        resource_type="project",
        ip_address=ip_address,
        created_at=datetime.now(UTC),
    )


def test_audit_log_read_stringifies_postgres_inet_values() -> None:
    """asyncpg hands back ipaddress objects for INET columns, not strings."""
    ipv4 = _audit_log(IPv4Address("172.19.0.1"))
    assert ipv4.ip_address == "172.19.0.1"
    assert ipv4.model_dump(mode="json")["ip_address"] == "172.19.0.1"

    ipv6 = _audit_log(IPv6Address("2001:db8::1"))
    assert ipv6.ip_address == "2001:db8::1"


def test_audit_log_read_keeps_null_and_plain_string_ip_addresses() -> None:
    assert _audit_log(None).ip_address is None
    assert _audit_log("10.0.0.5").ip_address == "10.0.0.5"
