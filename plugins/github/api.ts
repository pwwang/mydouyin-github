// api.ts — Pure-TS GitHub REST API, raw/doc fetcher, trending HTML scraper,
// Markdown-to-ReaderChapter converter, caching, auth & prefs for moejs.

declare const host: {
  nowMillis(): number;
  kvGet(key: string): string | undefined;
  kvSet(key: string, value: string | null | undefined): void;
  secretGet?(key: string): string | undefined;
  secretSet?(key: string, value: string | null | undefined): void;
  secretDelete?(key: string): void;
  cacheGet?(key: string, reserve?: boolean): string;
  cacheSet?(key: string, value: string): void;
  importCookie(rawCookie: string, targetUrl?: string): void;
  clearCookies(): void;
};

export const SITE_ORIGIN = "https://github.com";
export const API_ORIGIN = "https://api.github.com";
export const RAW_ORIGIN = "https://raw.githubusercontent.com";
export const OPENGRAPH_ORIGIN = "https://opengraph.githubassets.com";
export const USER_AGENT = "MyDouyin-MyGitHub/0.1.0";

const TTL_TRENDING_MS = 20 * 60 * 1000;
const TTL_SEARCH_MS = 15 * 60 * 1000;
const TTL_META_MS = 30 * 60 * 1000;
const TTL_RAW_MS = 60 * 60 * 1000;
const TTL_USER_MS = 20 * 60 * 1000;
const TTL_AUTH_MS = 10 * 60 * 1000;
const TTL_ISSUES_MS = 10 * 60 * 1000;

const KV_PREFS = "gh_prefs";
const KV_CACHE_GEN = "gh_cache_gen";
const KV_RATE_LIMIT = "gh_ratelimit";
const KV_AUTH_CACHE = "gh_auth_user";
const SEC_TOKEN = "github_token";

const MAX_IMAGES = 50;
const MAX_PARAGRAPHS = 600;
const MAX_CODE_LINES = 120;

const RESERVED_OWNERS: Record<string, boolean> = {
  trending: true,
  explore: true,
  topics: true,
  collections: true,
  events: true,
  sponsors: true,
  settings: true,
  notifications: true,
  marketplace: true,
  features: true,
  pricing: true,
  login: true,
  signup: true,
  search: true,
  orgs: true,
  apps: true,
  users: true,
  issues: true,
  pulls: true,
  new: true,
  about: true,
  security: true,
  enterprise: true,
  site: true,
  "customer-stories": true,
  readme: true,
  advisories: true,
  dashboard: true,
  account: true,
  contact: true,
  codespaces: true,
  copilot: true,
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  copy: "©",
  reg: "®",
  trade: "™",
  times: "×",
  divide: "÷",
  plusmn: "±",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
};

export interface ChapterImage {
  index: number;
  url: string;
  ratio?: number;
  inline?: boolean;
}

export interface ParsedMarkdown {
  paragraphs: string[];
  images: ChapterImage[];
}

export type CoverStyle = "opengraph" | "avatar";

export interface GitHubPrefs {
  coverStyle: CoverStyle;
  defaultLang: string;
}

export interface RateLimitState {
  remaining: number;
  limit: number;
  reset: number;
  updatedAt: number;
}

export interface RepoRef {
  owner: string;
  repo: string;
  fullName: string;
}

export interface TrendingRepo {
  owner: string;
  repo: string;
  full_name: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  stars_in_period: number;
  period_label: string;
  built_by: string[];
}

export interface GhUser {
  login: string;
  id?: number;
  name?: string | null;
  avatar_url?: string;
  html_url?: string;
  bio?: string | null;
  company?: string | null;
  blog?: string | null;
  location?: string | null;
  public_repos?: number;
  followers?: number;
  following?: number;
}

export interface GhLicense {
  key?: string;
  name?: string;
  spdx_id?: string | null;
}

export interface GhRepo {
  id?: number;
  name: string;
  full_name: string;
  owner: { login: string; avatar_url?: string; type?: string };
  html_url?: string;
  clone_url?: string;
  description?: string | null;
  homepage?: string | null;
  language?: string | null;
  topics?: string[];
  stargazers_count?: number;
  forks_count?: number;
  watchers_count?: number;
  subscribers_count?: number;
  open_issues_count?: number;
  default_branch?: string;
  created_at?: string;
  updated_at?: string;
  pushed_at?: string;
  archived?: boolean;
  fork?: boolean;
  license?: GhLicense | null;
}

export interface GhSearchReposResponse {
  total_count?: number;
  incomplete_results?: boolean;
  items?: GhRepo[];
}

export interface GhReleaseAsset {
  name: string;
  size?: number;
  download_count?: number;
  browser_download_url?: string;
}

export interface GhRelease {
  id?: number;
  tag_name: string;
  name?: string | null;
  body?: string | null;
  prerelease?: boolean;
  draft?: boolean;
  published_at?: string | null;
  created_at?: string | null;
  author?: { login?: string } | null;
  assets?: GhReleaseAsset[];
}

export interface GhContentEntry {
  name: string;
  path: string;
  type: string;
  size?: number;
}

export interface GhIssue {
  id?: number;
  number: number;
  title: string;
  state?: string;
  body?: string | null;
  comments?: number;
  created_at?: string;
  updated_at?: string;
  user?: { login?: string; avatar_url?: string } | null;
  reactions?: { total_count?: number } | null;
  labels?: Array<{ name?: string }>;
  pull_request?: unknown;
}

export interface GhIssueComment {
  id: number;
  body?: string | null;
  created_at?: string;
  updated_at?: string;
  user?: { login?: string; avatar_url?: string } | null;
  reactions?: { total_count?: number } | null;
  author_association?: string;
}

export interface GhEvent {
  id?: string;
  type?: string;
  created_at?: string;
  actor?: { login?: string; avatar_url?: string };
  repo?: { name?: string };
  payload?: {
    action?: string;
    description?: string;
  };
}

export class GitHubApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "GitHubApiError";
    this.status = status;
  }
}

// ---------- Storage & Caching ----------

const memCache = new Map<string, string>();
let memRateLimit: RateLimitState | null = null;

function parseJSON<T>(raw: string | undefined | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function cacheGeneration(): number {
  const n = Number(host.kvGet(KV_CACHE_GEN) || "1");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
}

function scopedCacheKey(key: string): string {
  return `gh_v1:${cacheGeneration()}:${key}`;
}

function rawCacheGet(key: string): string {
  const full = scopedCacheKey(key);
  if (typeof host.cacheGet === "function") {
    try {
      const val = host.cacheGet(full);
      if (val) return val;
    } catch {
      // fall back to in-memory cache
    }
  }
  return memCache.get(full) || "";
}

function rawCacheSet(key: string, value: string): void {
  const full = scopedCacheKey(key);
  memCache.set(full, value);
  if (typeof host.cacheSet === "function") {
    try {
      host.cacheSet(full, value);
    } catch {
      // keep in-memory entry
    }
  }
}

function cacheReadTimed<T>(key: string, ttlMs: number): T | null {
  const wrapped = parseJSON<{ ts: number; data: T }>(rawCacheGet(key));
  if (!wrapped || typeof wrapped.ts !== "number") return null;
  if (host.nowMillis() - wrapped.ts >= ttlMs) return null;
  return wrapped.data;
}

function cacheWriteTimed<T>(key: string, data: T): void {
  rawCacheSet(key, JSON.stringify({ ts: host.nowMillis(), data }));
}

export function clearAllCache(): void {
  memCache.clear();
  host.kvSet(KV_CACHE_GEN, String(cacheGeneration() + 1));
  host.kvSet(KV_AUTH_CACHE, null);
}

function secretRead(key: string): string {
  if (typeof host.secretGet === "function") {
    return (host.secretGet(key) || "").trim();
  }
  return (host.kvGet("secret:" + key) || "").trim();
}

function secretWrite(key: string, value: string | null): void {
  if (typeof host.secretSet === "function") {
    host.secretSet(key, value);
    return;
  }
  host.kvSet("secret:" + key, value);
}

function secretRemove(key: string): void {
  if (typeof host.secretDelete === "function") {
    host.secretDelete(key);
    return;
  }
  host.kvSet("secret:" + key, null);
}

export function getToken(): string {
  return secretRead(SEC_TOKEN);
}

export function setToken(token: string | null): void {
  const clean = (token || "").trim();
  if (!clean) {
    secretRemove(SEC_TOKEN);
  } else {
    secretWrite(SEC_TOKEN, clean);
  }
  host.kvSet(KV_AUTH_CACHE, null);
  clearAllCache();
}

export function isLikelyGitHubToken(raw: string): boolean {
  const s = (raw || "").trim();
  return /^(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})$/.test(s);
}

export function getPrefs(): GitHubPrefs {
  const saved = parseJSON<Partial<GitHubPrefs>>(host.kvGet(KV_PREFS)) || {};
  const coverStyle: CoverStyle = saved.coverStyle === "avatar" ? "avatar" : "opengraph";
  const defaultLang = typeof saved.defaultLang === "string" ? saved.defaultLang.trim() : "";
  return { coverStyle, defaultLang };
}

export function setPrefs(prefs: GitHubPrefs): void {
  host.kvSet(KV_PREFS, JSON.stringify(prefs));
}

export function getRateLimit(): RateLimitState | null {
  if (memRateLimit) return memRateLimit;
  const saved = parseJSON<RateLimitState>(host.kvGet(KV_RATE_LIMIT));
  if (saved && typeof saved.limit === "number" && saved.limit > 0) {
    memRateLimit = saved;
    return saved;
  }
  return null;
}

function readHeader(resp: Response, name: string): string {
  try {
    const lower = resp.headers?.get?.(name.toLowerCase());
    if (lower) return lower;
    const exact = resp.headers?.get?.(name);
    if (exact) return exact;
  } catch {
    // ignore missing headers API in constrained runtimes
  }
  return "";
}

function captureRateLimit(resp: Response): void {
  const remRaw = readHeader(resp, "X-RateLimit-Remaining");
  const limRaw = readHeader(resp, "X-RateLimit-Limit");
  const rstRaw = readHeader(resp, "X-RateLimit-Reset");
  if (!limRaw && !remRaw) return;
  const limit = parseInt(limRaw, 10);
  const remaining = parseInt(remRaw, 10);
  const reset = parseInt(rstRaw, 10);
  if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(remaining)) return;
  const state: RateLimitState = {
    remaining: Math.max(0, remaining),
    limit,
    reset: Number.isFinite(reset) && reset > 0 ? reset : 0,
    updatedAt: host.nowMillis(),
  };
  memRateLimit = state;
  host.kvSet(KV_RATE_LIMIT, JSON.stringify(state));
}

// ---------- URL & Formatting Helpers ----------

export function buildQueryString(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const k of Object.keys(params)) {
    const v = params[k];
    if (v === undefined || v === null || v === "") continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.join("&");
}

export function openGraphUrl(owner: string, repo: string): string {
  return `${OPENGRAPH_ORIGIN}/1/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

export function ownerAvatarUrl(owner: string): string {
  return `${SITE_ORIGIN}/${encodeURIComponent(owner)}.png?size=96`;
}

export function formatCount(n?: number | null): string {
  const v = Number(n || 0);
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(Math.floor(v));
}

export function formatDateYmd(iso?: string | null): string {
  const s = (iso || "").trim();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : "";
}

export function parseYear(iso?: string | null): number | undefined {
  const m = /^(\d{4})/.exec((iso || "").trim());
  if (!m) return undefined;
  const y = parseInt(m[1], 10);
  return y > 1990 && y < 2200 ? y : undefined;
}

export function daysAgoYmd(days: number): string {
  const ms = host.nowMillis() - Math.max(1, days) * 86_400_000;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function formatBytes(bytes?: number | null): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${Math.round(n)} B`;
}

export function parseRepoRef(raw: string): RepoRef | null {
  const s = (raw || "").trim();
  if (!s || /\s/.test(s)) return null;
  let owner = "";
  let repo = "";
  const urlMatch = /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#]|$)/i.exec(s);
  if (urlMatch) {
    owner = urlMatch[1];
    repo = urlMatch[2];
  } else {
    const bareMatch = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#]|$)/.exec(s);
    if (!bareMatch) return null;
    owner = bareMatch[1];
    repo = bareMatch[2];
  }
  if (!owner || !repo) return null;
  if (RESERVED_OWNERS[owner.toLowerCase()]) return null;
  if (owner === "." || owner === ".." || repo === "." || repo === "..") return null;
  return { owner, repo, fullName: `${owner}/${repo}` };
}

export function decodeHtmlEntities(input: string): string {
  if (!input || input.indexOf("&") < 0) return input;
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, body: string) => {
    if (body.charCodeAt(0) === 35) {
      const isHex = body.charCodeAt(1) === 120 || body.charCodeAt(1) === 88;
      const code = parseInt(isHex ? body.slice(2) : body.slice(1), isHex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return full;
      try {
        return String.fromCodePoint(code);
      } catch {
        return full;
      }
    }
    const mapped = NAMED_ENTITIES[body.toLowerCase()];
    return mapped !== undefined ? mapped : full;
  });
}

function stripTagsText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function parseIntComma(raw: string): number {
  const cleaned = raw.replace(/[^\d]/g, "");
  if (!cleaned) return 0;
  const n = parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : 0;
}

// ---------- Trending HTML Scraper (Zero API Quota) ----------

function periodLabelFromSince(since: string): string {
  if (since === "weekly") return "this week";
  if (since === "monthly") return "this month";
  return "today";
}

export function parseTrendingHtml(html: string, fallbackPeriod = "today"): TrendingRepo[] {
  if (!html) return [];
  const out: TrendingRepo[] = [];
  const articleRe = /<article\b[^>]*class="[^"]*\bBox-row\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
  let match: RegExpExecArray | null;
  while ((match = articleRe.exec(html)) !== null) {
    const block = match[1];
    const h2Match = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(block);
    if (!h2Match) continue;
    const hrefMatch = /<a\b[^>]*href="\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)"/i.exec(h2Match[1]);
    if (!hrefMatch) continue;
    const owner = hrefMatch[1];
    const repo = hrefMatch[2];

    const descMatch = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    const description = descMatch ? stripTagsText(descMatch[1]) : "";

    const langMatch = /<span\b[^>]*itemprop="programmingLanguage"[^>]*>([\s\S]*?)<\/span>/i.exec(block);
    const language = langMatch ? stripTagsText(langMatch[1]) : "";

    const starsMatch = /<a\b[^>]*href="\/[^"]+\/stargazers"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const stars = starsMatch ? parseIntComma(stripTagsText(starsMatch[1])) : 0;

    const forksMatch = /<a\b[^>]*href="\/[^"]+\/forks"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const forks = forksMatch ? parseIntComma(stripTagsText(forksMatch[1])) : 0;

    const periodMatch = /([\d,]+)\s+stars?\s+(today|this week|this month)/i.exec(block);
    const starsInPeriod = periodMatch ? parseIntComma(periodMatch[1]) : 0;
    const periodLabel = periodMatch ? periodMatch[2].toLowerCase() : fallbackPeriod;

    const builtByUsers: string[] = [];
    const builtByAll: string[] = [];
    const imgRe = /<img\b[^>]*>/gi;
    let im: RegExpExecArray | null;
    while ((im = imgRe.exec(block)) !== null) {
      const tag = im[0];
      const srcMatch = /\bsrc="([^"]+)"/i.exec(tag);
      if (!srcMatch) continue;
      let src = decodeHtmlEntities(srcMatch[1]).trim();
      if (!src) continue;
      src = src.replace(/([?&]s=)40\b/i, "$196");
      builtByAll.push(src);
      if (/\bavatar-user\b/i.test(tag)) {
        builtByUsers.push(src);
      }
    }

    out.push({
      owner,
      repo,
      full_name: `${owner}/${repo}`,
      description,
      language,
      stars,
      forks,
      stars_in_period: starsInPeriod,
      period_label: periodLabel,
      built_by: builtByUsers.length > 0 ? builtByUsers : builtByAll,
    });
  }
  return out;
}

export async function fetchTrending(language = "", since = "daily"): Promise<TrendingRepo[]> {
  const normSince = since === "weekly" || since === "monthly" ? since : "daily";
  const langSlug = language.trim().toLowerCase();
  const cacheKey = `trending:${normSince}:${langSlug}`;
  const cached = cacheReadTimed<TrendingRepo[]>(cacheKey, TTL_TRENDING_MS);
  if (cached) return cached;

  const langPart = langSlug ? `/${encodeURIComponent(langSlug)}` : "";
  const url = `${SITE_ORIGIN}/trending${langPart}?since=${encodeURIComponent(normSince)}`;
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml",
    },
  });
  if (!resp.ok) {
    throw new GitHubApiError(resp.status, `GitHub 趋势页面请求失败（HTTP ${resp.status}）`);
  }
  const html = await resp.text();
  const rows = parseTrendingHtml(html, periodLabelFromSince(normSince));
  if (rows.length > 0) {
    cacheWriteTimed(cacheKey, rows);
  }
  return rows;
}

// ---------- GitHub REST API Helper ----------

export async function ghApi<T>(
  path: string,
  opts?: {
    method?: string;
    accept?: string;
    raw?: boolean;
    withAuth?: boolean;
    cacheKey?: string;
    cacheTtlMs?: number;
  },
): Promise<T> {
  const method = (opts?.method || "GET").toUpperCase();
  if (method === "GET" && opts?.cacheKey && opts?.cacheTtlMs) {
    const cached = cacheReadTimed<T>(opts.cacheKey, opts.cacheTtlMs);
    if (cached !== null) return cached;
  }

  const token = opts?.withAuth === false ? "" : getToken();
  const headers: Record<string, string> = {
    Accept: opts?.accept || (opts?.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json"),
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": USER_AGENT,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url = path.startsWith("http") ? path : API_ORIGIN + path;
  const resp = await fetch(url, { method, headers });
  captureRateLimit(resp);

  if (resp.status === 204) {
    return null as T;
  }

  if (!resp.ok) {
    const bodyText = await resp.text().catch(() => "");
    const rlRem = readHeader(resp, "X-RateLimit-Remaining");
    if (resp.status === 401) {
      throw new GitHubApiError(
        401,
        token
          ? "GitHub Token 无效或已过期，请在插件设置中更新或清除 Personal Access Token（401 Unauthorized）"
          : "此操作需要 GitHub Personal Access Token 登录（401 Unauthorized）",
      );
    }
    if (
      resp.status === 429 ||
      (resp.status === 403 && (rlRem === "0" || /rate limit/i.test(bodyText)))
    ) {
      throw new GitHubApiError(
        resp.status,
        "已触发 GitHub API 速率限制（rate limit exceeded）。请在插件设置中添加 GitHub Personal Access Token 以将配额提升至 5000 次/小时。",
      );
    }
    if (resp.status === 404) {
      throw new GitHubApiError(404, "未找到对应的 GitHub 资源（404 Not Found）");
    }
    const parsedErr = parseJSON<{ message?: string }>(bodyText);
    const detailMsg = parsedErr?.message ? `：${parsedErr.message}` : "";
    throw new GitHubApiError(resp.status, `GitHub API 请求失败（HTTP ${resp.status}）${detailMsg}`);
  }

  if (opts?.raw) {
    const text = await resp.text();
    if (method === "GET" && opts?.cacheKey && opts?.cacheTtlMs) {
      cacheWriteTimed(opts.cacheKey, text);
    }
    return text as unknown as T;
  }

  const text = await resp.text();
  if (!text) return null as T;
  const data = JSON.parse(text) as T;
  if (method === "GET" && opts?.cacheKey && opts?.cacheTtlMs) {
    cacheWriteTimed(opts.cacheKey, data);
  }
  return data;
}

export async function fetchRepo(owner: string, repo: string): Promise<GhRepo> {
  const full = `${owner}/${repo}`.toLowerCase();
  return ghApi<GhRepo>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    { cacheKey: `repo:${full}`, cacheTtlMs: TTL_META_MS },
  );
}

export async function searchRepositories(
  q: string,
  opts?: { sort?: string; order?: string; perPage?: number; page?: number },
): Promise<GhSearchReposResponse> {
  const qs = buildQueryString({
    q,
    sort: opts?.sort || "",
    order: opts?.sort ? opts?.order || "desc" : "",
    per_page: opts?.perPage || 20,
    page: opts?.page || 1,
  });
  return ghApi<GhSearchReposResponse>(`/search/repositories?${qs}`, {
    cacheKey: `search:${qs}`,
    cacheTtlMs: TTL_SEARCH_MS,
  });
}

export async function fetchReleases(owner: string, repo: string, perPage = 6): Promise<GhRelease[]> {
  const key = `releases:${owner}/${repo}`.toLowerCase();
  const list = await ghApi<GhRelease[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=${perPage}`,
    { cacheKey: key, cacheTtlMs: TTL_META_MS },
  );
  return Array.isArray(list) ? list : [];
}

export async function fetchReleaseByTag(owner: string, repo: string, tag: string): Promise<GhRelease> {
  const key = `rel:${owner}/${repo}:${tag}`.toLowerCase();
  return ghApi<GhRelease>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tags/${encodeURIComponent(tag)}`,
    { cacheKey: key, cacheTtlMs: TTL_META_MS },
  );
}

export async function fetchLanguages(owner: string, repo: string): Promise<Record<string, number>> {
  const key = `langs:${owner}/${repo}`.toLowerCase();
  const data = await ghApi<Record<string, number>>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`,
    { cacheKey: key, cacheTtlMs: TTL_META_MS },
  );
  return data && typeof data === "object" ? data : {};
}

export async function fetchRootContents(owner: string, repo: string): Promise<GhContentEntry[]> {
  const key = `contents:${owner}/${repo}`.toLowerCase();
  const data = await ghApi<GhContentEntry[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`,
    { cacheKey: key, cacheTtlMs: TTL_META_MS },
  );
  return Array.isArray(data) ? data : [];
}

export async function fetchIssues(
  owner: string,
  repo: string,
  page = 1,
  perPage = 20,
): Promise<GhIssue[]> {
  const qs = buildQueryString({
    state: "all",
    sort: "comments",
    direction: "desc",
    per_page: perPage,
    page,
  });
  const key = `issues:${owner}/${repo}:${qs}`.toLowerCase();
  const data = await ghApi<GhIssue[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?${qs}`,
    { cacheKey: key, cacheTtlMs: TTL_ISSUES_MS },
  );
  return Array.isArray(data) ? data : [];
}

export async function fetchIssueComments(
  owner: string,
  repo: string,
  issueNumber: number,
  page = 1,
  perPage = 20,
): Promise<GhIssueComment[]> {
  const qs = buildQueryString({ per_page: perPage, page });
  const key = `icmt:${owner}/${repo}:${issueNumber}:${qs}`.toLowerCase();
  const data = await ghApi<GhIssueComment[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/comments?${qs}`,
    { cacheKey: key, cacheTtlMs: TTL_ISSUES_MS },
  );
  return Array.isArray(data) ? data : [];
}

export async function fetchUser(login: string): Promise<GhUser> {
  const key = `user:${login}`.toLowerCase();
  return ghApi<GhUser>(`/users/${encodeURIComponent(login)}`, {
    cacheKey: key,
    cacheTtlMs: TTL_USER_MS,
  });
}

export async function fetchAuthUser(forceRefresh = false): Promise<GhUser | null> {
  const token = getToken();
  if (!token) return null;
  if (!forceRefresh) {
    const cached = parseJSON<{ ts: number; user: GhUser }>(host.kvGet(KV_AUTH_CACHE));
    if (cached && cached.user?.login && host.nowMillis() - cached.ts < TTL_AUTH_MS) {
      return cached.user;
    }
  }
  const user = await ghApi<GhUser>("/user", { withAuth: true });
  if (user && user.login) {
    host.kvSet(KV_AUTH_CACHE, JSON.stringify({ ts: host.nowMillis(), user }));
    return user;
  }
  return null;
}

export async function checkIsStarred(owner: string, repo: string): Promise<boolean> {
  if (!getToken()) return false;
  try {
    await ghApi<null>(
      `/user/starred/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { withAuth: true },
    );
    return true;
  } catch (e) {
    if (e instanceof GitHubApiError && e.status === 404) return false;
    return false;
  }
}

export async function checkIsFollowing(owner: string): Promise<boolean> {
  if (!getToken()) return false;
  try {
    await ghApi<null>(`/user/following/${encodeURIComponent(owner)}`, { withAuth: true });
    return true;
  } catch (e) {
    if (e instanceof GitHubApiError && e.status === 404) return false;
    return false;
  }
}

// ---------- Raw README & Doc Fetcher (Raw First = 0 API Quota) ----------

function encodeRepoPath(path: string): string {
  return path
    .split("/")
    .filter((seg) => seg !== "")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export async function fetchDocRaw(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
): Promise<string> {
  const ref = branch.trim() || "HEAD";
  const cleanPath = filePath.replace(/^\/+/, "");
  const cacheKey = `raw:${owner}/${repo}:${ref}:${cleanPath}`.toLowerCase();
  const cached = cacheReadTimed<string>(cacheKey, TTL_RAW_MS);
  if (cached !== null) return cached;

  const url = `${RAW_ORIGIN}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/${encodeRepoPath(cleanPath)}`;
  const resp = await fetch(url, {
    method: "GET",
    headers: { "User-Agent": USER_AGENT },
  });
  if (resp.status === 404) {
    throw new GitHubApiError(404, `未找到文档 ${cleanPath}`);
  }
  if (!resp.ok) {
    throw new GitHubApiError(resp.status, `读取文档失败（HTTP ${resp.status}）`);
  }
  const text = await resp.text();
  cacheWriteTimed(cacheKey, text);
  return text;
}

export async function fetchReadmeRaw(owner: string, repo: string, branch = ""): Promise<string> {
  const ref = branch.trim() || "HEAD";
  const cacheKey = `readme:${owner}/${repo}:${ref}`.toLowerCase();
  const cached = cacheReadTimed<string>(cacheKey, TTL_RAW_MS);
  if (cached !== null) return cached;

  // Try raw.githubusercontent.com FIRST to avoid consuming GitHub REST API quota.
  const rawUrl = `${RAW_ORIGIN}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/README.md`;
  try {
    const resp = await fetch(rawUrl, {
      method: "GET",
      headers: { "User-Agent": USER_AGENT },
    });
    if (resp.ok) {
      const text = await resp.text();
      cacheWriteTimed(cacheKey, text);
      return text;
    }
    if (resp.status !== 404) {
      throw new GitHubApiError(resp.status, `README 读取失败（HTTP ${resp.status}）`);
    }
  } catch (e) {
    if (e instanceof GitHubApiError && e.status !== 404) {
      throw e;
    }
  }

  // Fallback to GitHub REST API (handles readme.md, README.rst, README.adoc, etc.)
  const text = await ghApi<string>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
    {
      raw: true,
      accept: "application/vnd.github.raw+json",
      cacheKey,
      cacheTtlMs: TTL_RAW_MS,
    },
  );
  return text || "";
}

// ---------- Markdown + Inline HTML -> ReaderChapter ----------

export function isBadgeImageUrl(url: string): boolean {
  const u = url.toLowerCase();
  if (
    u.includes("shields.io") ||
    u.includes("badgen.net") ||
    u.includes("codecov.io") ||
    u.includes("travis-ci.org") ||
    u.includes("travis-ci.com") ||
    u.includes("coveralls.io") ||
    u.includes("circleci.com") ||
    u.includes("ci.appveyor.com") ||
    u.includes("badge.fury.io") ||
    u.includes("pepy.tech/badge") ||
    u.includes("forthebadge.com") ||
    u.includes("hits.seeyoufarm.com") ||
    u.includes("komarev.com/ghpvc") ||
    /actions\/workflows\/[^?#]+\/badge\.svg/.test(u) ||
    /\/workflows\/[^?#]+\/badge\.svg/.test(u)
  ) {
    return true;
  }
  if (/\.svg(?:[?#]|$)/.test(u) && (u.includes("badge") || u.includes("shield"))) {
    return true;
  }
  return false;
}

export function resolveRepoAssetUrl(
  rawUrl: string,
  ctx: { owner: string; repo: string; branch: string },
): string {
  let u = decodeHtmlEntities((rawUrl || "").trim());
  if (!u || /^data:/i.test(u) || /^mailto:/i.test(u) || /^javascript:/i.test(u) || u.startsWith("#")) {
    return "";
  }
  if (u.startsWith("//")) u = "https:" + u;

  // Rewrite GitHub blob/raw links to raw.githubusercontent.com
  const blobMatch = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^/]+)\/([^?#]+)(?:\?[^#]*)?(?:#.*)?$/i.exec(u);
  if (blobMatch) {
    return `${RAW_ORIGIN}/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}/${blobMatch[4]}`;
  }

  if (/^https?:\/\//i.test(u)) {
    return u;
  }

  // Relative repo path -> raw.githubusercontent.com
  const cleaned = u.replace(/^\.\//, "").replace(/^\/+/, "");
  const parts: string[] = [];
  for (const seg of cleaned.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (parts.length > 0) parts.pop();
      continue;
    }
    parts.push(seg);
  }
  if (parts.length === 0) return "";
  const branch = ctx.branch.trim() || "HEAD";
  return `${RAW_ORIGIN}/${ctx.owner}/${ctx.repo}/${branch}/${parts.join("/")}`;
}

function getHtmlAttr(tag: string, name: string): string {
  const re = new RegExp(
    "(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'=<>`]+))",
    "i",
  );
  const m = re.exec(tag);
  return m ? decodeHtmlEntities((m[1] ?? m[2] ?? m[3] ?? "").trim()) : "";
}

function cleanInlineMarkdown(text: string): string {
  let s = text;
  // Convert inline HTML anchors keeping text
  s = s.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, "$1");
  // Convert inline HTML breaks
  s = s.replace(/<br\s*\/?>/gi, " ");
  // Strip remaining inline HTML tags
  s = s.replace(/<[^>]+>/g, "");
  // Strip Markdown links [label](url) keeping label
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  // Strip reference links [label][ref]
  s = s.replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");
  // Strip emphasis/code/strikethrough delimiters
  s = s.replace(/`([^`]+)`/g, "$1");
  s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
  s = s.replace(/__([^_]+)__/g, "$1");
  s = s.replace(/~~([^~]+)~~/g, "$1");
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1$2");
  return decodeHtmlEntities(s).replace(/[ \t]+/g, " ").trim();
}

function frameHeading(level: number, text: string): string {
  if (level <= 1) return `【${text}】`;
  if (level === 2) return `◆ ${text}`;
  return `▸ ${text}`;
}

export function markdownToChapter(
  md: string,
  ctx: { owner: string; repo: string; branch: string },
): ParsedMarkdown {
  const paragraphs: string[] = [];
  const images: ChapterImage[] = [];
  if (!md || !md.trim()) return { paragraphs, images };

  let truncated = false;
  const pushPara = (text: string): boolean => {
    if (paragraphs.length >= MAX_PARAGRAPHS - 1) {
      truncated = true;
      return false;
    }
    paragraphs.push(text);
    return true;
  };

  const pushImage = (rawUrl: string): boolean => {
    if (images.length >= MAX_IMAGES) return false;
    const url = resolveRepoAssetUrl(rawUrl, ctx);
    if (!url || isBadgeImageUrl(url)) return false;
    if (paragraphs.length >= MAX_PARAGRAPHS - 1) {
      truncated = true;
      return false;
    }
    const idx = paragraphs.length;
    paragraphs.push("");
    images.push({ index: idx, url });
    return true;
  };

  // Pre-clean HTML comments, scripts, styles, and normalize line endings
  let source = md
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

  // Convert HTML <pre> blocks into fenced code blocks before line-by-line scan
  source = source.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_full, inner: string) => {
    const code = decodeHtmlEntities(inner.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""));
    return `\n\`\`\`\n${code}\n\`\`\`\n`;
  });

  const lines = source.split("\n");
  let inCode = false;
  let codeFence = "";
  let codeCount = 0;
  let codeOmitted = 0;

  for (let i = 0; i < lines.length && !truncated; i++) {
    const rawLine = lines[i];

    // Inside fenced code block
    if (inCode) {
      const closeRe = new RegExp(`^ {0,3}${codeFence[0]}{${codeFence.length},}\\s*$`);
      if (closeRe.test(rawLine)) {
        if (codeOmitted > 0) {
          pushPara(`    ...（代码块过长，已省略剩余 ${codeOmitted} 行）`);
        }
        inCode = false;
        codeFence = "";
        codeCount = 0;
        codeOmitted = 0;
      } else {
        if (codeCount < MAX_CODE_LINES) {
          pushPara(rawLine.trimEnd() ? `    ${rawLine.trimEnd()}` : "    ");
        } else {
          codeOmitted++;
        }
        codeCount++;
      }
      continue;
    }

    // Opening fenced code block
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/.exec(rawLine);
    if (fenceMatch) {
      inCode = true;
      codeFence = fenceMatch[1];
      codeCount = 0;
      codeOmitted = 0;
      const lang = fenceMatch[2].trim().split(/\s+/)[0] || "";
      if (lang) pushPara(`[${lang}]`);
      continue;
    }

    let line = rawLine.trim();
    if (!line) continue;

    // Strip HTML details/summary wrappers gracefully
    const summaryMatch = /<summary\b[^>]*>([\s\S]*?)<\/summary>/i.exec(line);
    if (summaryMatch) {
      const sText = cleanInlineMarkdown(summaryMatch[1]);
      if (sText) pushPara(frameHeading(3, sText));
      continue;
    }
    if (/^<\/?(?:details|div|p|center|section|article|header|footer|table|thead|tbody|tfoot|tr|td|th|picture|source|figure|figcaption|ul|ol)\b[^>]*>$/i.test(line)) {
      continue;
    }

    // Extract HTML <img ...> tags (preserving surrounding text if any)
    const imgSrcs: string[] = [];
    line = line.replace(/<a\b[^>]*>\s*(<img\b[^>]*>)\s*<\/a>/gi, (_full, imgTag: string) => {
      const src = getHtmlAttr(imgTag, "src") || getHtmlAttr(imgTag, "data-src");
      if (src) imgSrcs.push(src);
      return " ";
    });
    line = line.replace(/<img\b[^>]*>/gi, (imgTag: string) => {
      const src = getHtmlAttr(imgTag, "src") || getHtmlAttr(imgTag, "data-src");
      if (src) imgSrcs.push(src);
      return " ";
    });

    // Extract linked Markdown images [![alt](imgUrl)](linkUrl) and plain ![alt](imgUrl)
    line = line.replace(/\[!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)\]\([^)]*\)/g, (_full, imgUrl: string) => {
      imgSrcs.push(imgUrl);
      return " ";
    });
    line = line.replace(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_full, imgUrl: string) => {
      imgSrcs.push(imgUrl);
      return " ";
    });

    for (const src of imgSrcs) {
      if (!truncated) pushImage(src);
    }

    line = line.trim();
    if (!line || truncated) continue;

    // HTML headings <h1>-<h6>
    const htmlH = /^<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>$/i.exec(line);
    if (htmlH) {
      const level = parseInt(htmlH[1], 10);
      const t = cleanInlineMarkdown(htmlH[2]);
      if (t) pushPara(frameHeading(level, t));
      continue;
    }

    // Horizontal rule
    if (/^(?:[-*_]\s*){3,}$/.test(line) || /^<hr\b[^>]*\/?>$/i.test(line)) {
      pushPara("────────");
      continue;
    }

    // Markdown heading
    const mdH = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (mdH) {
      const t = cleanInlineMarkdown(mdH[2]);
      if (t) pushPara(frameHeading(mdH[1].length, t));
      continue;
    }

    // Skip Markdown table separator row
    if (/^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(line) || /^\|?\s*:?-{3,}:?\s*\|$/.test(line)) {
      continue;
    }

    // Markdown table row
    if (line.includes("|") && (/^\|.*\|$/.test(line) || line.split("|").length >= 3)) {
      const trimmedRow = line.replace(/^\|/, "").replace(/\|$/, "");
      const cells = trimmedRow.split("|").map((c) => cleanInlineMarkdown(c));
      if (cells.some((c) => c !== "")) {
        pushPara(cells.join(" | "));
      }
      continue;
    }

    // Blockquote
    if (line.startsWith(">")) {
      const quoteText = cleanInlineMarkdown(line.replace(/^(?:>\s*)+/, ""));
      if (quoteText) pushPara(`「${quoteText}」`);
      continue;
    }

    // List items (bullet, numbered, task)
    const taskMatch = /^[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (taskMatch) {
      const mark = taskMatch[1].toLowerCase() === "x" ? "☑" : "☐";
      const t = cleanInlineMarkdown(taskMatch[2]);
      if (t) pushPara(`• ${mark} ${t}`);
      continue;
    }
    const listMatch = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (listMatch) {
      const t = cleanInlineMarkdown(listMatch[1]);
      if (t) pushPara(`• ${t}`);
      continue;
    }

    const cleaned = cleanInlineMarkdown(line);
    if (cleaned) {
      pushPara(cleaned);
    }
  }

  if (inCode && codeOmitted > 0 && !truncated) {
    pushPara(`    ...（代码块过长，已省略剩余 ${codeOmitted} 行）`);
  }
  if (truncated) {
    paragraphs.push(
      `……（内容较长，已截断至前 ${MAX_PARAGRAPHS} 段，完整内容请访问 https://github.com/${ctx.owner}/${ctx.repo}）`,
    );
  }

  return { paragraphs, images };
}
