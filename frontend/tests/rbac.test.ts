import assert from "node:assert/strict";
import test from "node:test";

import {
  getEffectivePermissions,
  hasAnyPermission,
  hasPermission,
  PERMISSIONS,
  ROLE_PERMISSIONS,
} from "../src/lib/rbac.ts";
import type { UserMeResponse } from "../src/types/api.ts";

function makeUser(overrides: Partial<UserMeResponse> = {}): UserMeResponse {
  return {
    id: "user-1",
    email: "user@newsroom.local",
    full_name: "Newsroom User",
    is_active: true,
    is_superuser: false,
    created_at: "2026-12-15T00:00:00Z",
    updated_at: "2026-12-15T00:00:00Z",
    global_roles: [],
    projects: [],
    ...overrides,
  };
}

test("superuser receives all permissions regardless of project membership", () => {
  const superuser = makeUser({ is_superuser: true });
  assert.equal(hasPermission(superuser, PERMISSIONS.USERS_WRITE), true);
  assert.equal(
    hasPermission(superuser, PERMISSIONS.PUBLISHING_EXECUTE, "proj-999"),
    true
  );
});

test("project-scoped permissions override global union when activeProjectId matches", () => {
  const user = makeUser({
    global_roles: ["WRITER", "REVIEWER"],
    projects: [
      {
        project_id: "proj-a",
        project_name: "Tech Daily",
        project_slug: "tech-daily",
        roles: ["WRITER"],
        permissions: [...ROLE_PERMISSIONS.WRITER],
      },
      {
        project_id: "proj-b",
        project_name: "Finance Watch",
        project_slug: "finance-watch",
        roles: ["REVIEWER"],
        permissions: [...ROLE_PERMISSIONS.REVIEWER],
      },
    ],
  });

  assert.equal(
    hasPermission(user, PERMISSIONS.SCRIPTS_WRITE, "proj-a"),
    true
  );
  assert.equal(
    hasPermission(user, PERMISSIONS.REVIEWS_DECIDE, "proj-a"),
    false
  );

  assert.equal(
    hasPermission(user, PERMISSIONS.REVIEWS_DECIDE, "proj-b"),
    true
  );
  assert.equal(
    hasPermission(user, PERMISSIONS.SCRIPTS_WRITE, "proj-b"),
    false
  );
});

test("MANAGER has all permissions except users:write", () => {
  assert.equal(ROLE_PERMISSIONS.MANAGER.has(PERMISSIONS.USERS_WRITE), false);
  assert.equal(ROLE_PERMISSIONS.MANAGER.has(PERMISSIONS.PROJECTS_WRITE), true);
  assert.equal(
    ROLE_PERMISSIONS.MANAGER.has(PERMISSIONS.REVIEWS_FINAL_APPROVE),
    true
  );
});

test("hasAnyPermission returns true for empty requirement list and checks union", () => {
  const writer = makeUser({ global_roles: ["WRITER"] });
  assert.equal(hasAnyPermission(writer, []), true);
  assert.equal(
    hasAnyPermission(writer, [
      PERMISSIONS.USERS_WRITE,
      PERMISSIONS.SCRIPTS_WRITE,
    ]),
    true
  );
  assert.equal(getEffectivePermissions(null).size, 0);
});
