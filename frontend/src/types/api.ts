export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  has_next: boolean;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details: Record<string, unknown>;
  request_id?: string | null;
}

export interface ApiErrorEnvelope {
  error: ApiErrorDetail;
}

export interface HealthStatus {
  status: string;
  checks: Record<string, string>;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface PermissionRead {
  id: string;
  code: string;
  module: string;
  description?: string | null;
}

export interface RoleRead {
  id: string;
  name: string;
  description?: string | null;
  is_system: boolean;
  permissions: PermissionRead[];
}

export interface UserRead {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  is_superuser: boolean;
  last_login_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectRoleSummary {
  project_id: string;
  project_name: string;
  project_slug: string;
  roles: string[];
  permissions: string[];
}

export interface UserMeResponse extends UserRead {
  global_roles: string[];
  projects: ProjectRoleSummary[];
}

export interface UserCreate {
  email: string;
  full_name: string;
  password: string;
  is_active?: boolean;
  is_superuser?: boolean;
}

export interface UserUpdate {
  full_name?: string | null;
  password?: string | null;
  is_active?: boolean | null;
  is_superuser?: boolean | null;
}

export interface AuditLogRead {
  id: string;
  actor_id?: string | null;
  project_id?: string | null;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  ip_address?: string | null;
  request_id?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export type ChannelPlatform =
  | "YOUTUBE"
  | "TIKTOK"
  | "FACEBOOK"
  | "INSTAGRAM"
  | "GENERIC";

export type AspectRatio = "9:16" | "16:9" | "1:1";

export interface ProjectRead {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  default_language: string;
  settings: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProjectCreate {
  name: string;
  slug: string;
  description?: string | null;
  default_language?: string;
  settings?: Record<string, unknown>;
}

export interface ProjectUpdate {
  name?: string | null;
  description?: string | null;
  default_language?: string | null;
  settings?: Record<string, unknown> | null;
  is_active?: boolean | null;
}

export interface ProjectMemberRead {
  id: string;
  project_id: string;
  user_id: string;
  user_email: string;
  user_full_name: string;
  role_id: string;
  role_name: string;
  created_at: string;
}

export interface ProjectMemberAssign {
  user_id: string;
  role_name: string;
}

export interface ChannelRead {
  id: string;
  project_id: string;
  name: string;
  platform: ChannelPlatform;
  default_aspect_ratio: AspectRatio;
  default_duration_sec: number;
  brand_config: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChannelCreate {
  name: string;
  platform: ChannelPlatform;
  default_aspect_ratio?: AspectRatio;
  default_duration_sec?: number;
  brand_config?: Record<string, unknown>;
}

export interface ChannelUpdate {
  name?: string | null;
  platform?: ChannelPlatform | null;
  default_aspect_ratio?: AspectRatio | null;
  default_duration_sec?: number | null;
  brand_config?: Record<string, unknown> | null;
  is_active?: boolean | null;
}
