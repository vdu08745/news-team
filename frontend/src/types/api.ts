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

export type SourcePlatform =
  | "WEB"
  | "RSS"
  | "TIKTOK"
  | "FACEBOOK"
  | "X"
  | "YOUTUBE";

/** Who the source is; how it is collected is `CollectionMethod`. */
export type SourceType =
  | "NEWS_WEBSITE"
  | "TIKTOK_ACCOUNT"
  | "FACEBOOK_PAGE"
  | "PUBLIC_FIGURE"
  | "KOL_KOC_ACCOUNT";

export type CollectionMethod =
  | "RSS"
  | "OFFICIAL_API"
  | "AUTHORIZED_INTEGRATION"
  | "SITEMAP"
  | "MANUAL_IMPORT";

export type AccessStatus =
  | "ACTIVE"
  | "RATE_LIMITED"
  | "AUTH_REQUIRED"
  | "DISABLED"
  | "ERROR"
  | "UNSUPPORTED";

export type VerificationStatus =
  | "UNVERIFIED"
  | "CORROBORATED"
  | "CONFIRMED"
  | "DISPUTED";

export interface NewsSourceRead {
  id: string;
  project_id?: string | null;
  name: string;
  url: string;
  platform: SourcePlatform;
  source_type: SourceType;
  collection_method: CollectionMethod;
  enabled: boolean;
  polling_interval_sec: number;
  access_status: AccessStatus;
  reliability_score: string | number;
  has_auth_config: boolean;
  last_polled_at?: string | null;
  next_poll_at?: string | null;
  consecutive_failures: number;
  last_error?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewsSourceCreate {
  project_id?: string | null;
  name: string;
  url: string;
  platform: SourcePlatform;
  source_type: SourceType;
  collection_method: CollectionMethod;
  enabled?: boolean;
  polling_interval_sec?: number;
  reliability_score?: number;
}

export interface NewsSourceUpdate {
  name?: string | null;
  url?: string | null;
  platform?: SourcePlatform | null;
  source_type?: SourceType | null;
  collection_method?: CollectionMethod | null;
  enabled?: boolean | null;
  polling_interval_sec?: number | null;
  access_status?: AccessStatus | null;
  reliability_score?: number | null;
}

export interface CollectionRunRead {
  id: string;
  source_id: string;
  status: string;
  started_at: string;
  finished_at?: string | null;
  items_fetched: number;
  items_created: number;
  items_deduplicated: number;
  error_message?: string | null;
  celery_task_id?: string | null;
  created_at: string;
}

export type DiscoveredSourceKind =
  | "RSS"
  | "ATOM"
  | "RDF"
  | "SITEMAP"
  | "JSON_API"
  | "SOCIAL";

export interface DiscoveredPreviewItem {
  title: string;
  url: string;
  published_at?: string | null;
  image_url?: string | null;
}

export interface DiscoveredSourceCandidate {
  url: string;
  kind: DiscoveredSourceKind;
  title?: string | null;
  suggested_name: string;
  platform: SourcePlatform;
  source_type: SourceType;
  collection_method: CollectionMethod;
  polling_interval_sec: number;
  item_count: number;
  latest_published_at?: string | null;
  auto_collect: boolean;
  already_added: boolean;
  preview: DiscoveredPreviewItem[];
  warnings: string[];
}

export interface SourceDiscoverResponse {
  input_url: string;
  site_name?: string | null;
  candidates: DiscoveredSourceCandidate[];
  notes: string[];
}

export interface SourcePollResponse {
  source_id: string;
  mode: string;
  queued: boolean;
  task_id?: string | null;
  run?: CollectionRunRead | null;
}

export interface ArticleRead {
  id: string;
  source_id: string;
  source_name?: string | null;
  external_id?: string | null;
  canonical_url: string;
  url_hash: string;
  content_hash: string;
  title: string;
  excerpt?: string | null;
  ai_summary?: string | null;
  author?: string | null;
  language?: string | null;
  image_url?: string | null;
  published_at?: string | null;
  fetched_at: string;
  raw_metadata: Record<string, unknown>;
  embedding_model?: string | null;
  has_embedding: boolean;
  created_at: string;
  updated_at: string;
}

export interface SocialPostRead {
  id: string;
  source_id: string;
  source_name?: string | null;
  platform: string;
  external_post_id: string;
  post_url: string;
  author_handle: string;
  text_excerpt?: string | null;
  media_thumbnail_url?: string | null;
  engagement_metrics: {
    views?: number;
    likes?: number;
    comments?: number;
    shares?: number;
  };
  published_at?: string | null;
  fetched_at: string;
  has_embedding: boolean;
  created_at: string;
  updated_at: string;
}

export interface SocialPostImportRequest {
  source_id: string;
  posts: Array<{
    platform?: SourcePlatform | null;
    external_post_id: string;
    post_url: string;
    author_handle: string;
    text_excerpt?: string | null;
    engagement_metrics?: {
      views: number;
      likes: number;
      comments: number;
      shares: number;
    };
    published_at?: string | null;
  }>;
}

export interface SocialPostImportResponse {
  created: number;
  deduplicated: number;
  items: SocialPostRead[];
}

export interface EventEntity {
  name: string;
  type: string;
  salience: number;
}

export interface TrendSnapshot {
  ts: string;
  score: number;
  count: number;
}

export interface EventRead {
  id: string;
  project_id?: string | null;
  title: string;
  summary?: string | null;
  category?: string | null;
  entities: EventEntity[];
  first_detected_at: string;
  latest_updated_at: string;
  trend_score: string | number;
  verification_status: VerificationStatus;
  article_count: number;
  social_post_count: number;
  created_at: string;
  updated_at: string;
}

export interface EventArticleItemRead {
  article_id: string;
  source_id: string;
  source_name?: string | null;
  title: string;
  canonical_url: string;
  excerpt?: string | null;
  published_at?: string | null;
  similarity_score: string | number;
  added_at: string;
}

export interface EventSocialPostItemRead {
  social_post_id: string;
  source_id: string;
  source_name?: string | null;
  platform: string;
  author_handle: string;
  post_url: string;
  text_excerpt?: string | null;
  engagement_metrics: Record<string, number>;
  published_at?: string | null;
  similarity_score: string | number;
  added_at: string;
}

export interface EventDetailRead extends EventRead {
  trend_history: TrendSnapshot[];
  articles: EventArticleItemRead[];
  social_posts: EventSocialPostItemRead[];
}

export interface ReclusterResponse {
  embedded_articles: number;
  embedded_social_posts: number;
  clustered_articles: number;
  clustered_social_posts: number;
  events_created: number;
  events_updated: number;
}
