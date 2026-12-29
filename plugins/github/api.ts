// api.ts — Pure-TS GitHub REST API, raw/doc fetcher, trending HTML scraper,
// Markdown-to-ReaderChapter converter, caching, auth & prefs for moejs.

import { t } from "./i18n.ts";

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
export const USER_AGENT = "MyDouyin-MyGitHub/0.3.0";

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
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  bull: "•",
  laquo: "«",
  raquo: "»",
  larr: "←",
  rarr: "→",
  uarr: "↑",
  darr: "↓",
  harr: "↔",
  le: "≤",
  ge: "≥",
  ne: "≠",
  infin: "∞",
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
    throw new GitHubApiError(resp.status, t("errTrendingHttp", { status: resp.status }));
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
          ? t("err401BadToken")
          : t("err401NoToken"),
      );
    }
    if (
      resp.status === 429 ||
      (resp.status === 403 && (rlRem === "0" || /rate limit/i.test(bodyText)))
    ) {
      throw new GitHubApiError(
        resp.status,
        t("errRateLimit"),
      );
    }
    if (resp.status === 404) {
      throw new GitHubApiError(404, t("err404"));
    }
    const parsedErr = parseJSON<{ message?: string }>(bodyText);
    const msg = parsedErr?.message
      ? t("errApiHttpDetail", { status: resp.status, detail: parsedErr.message })
      : t("errApiHttp", { status: resp.status });
    throw new GitHubApiError(resp.status, msg);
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
    throw new GitHubApiError(404, t("errDocNotFound", { path: cleanPath }));
  }
  if (!resp.ok) {
    throw new GitHubApiError(resp.status, t("errDocHttp", { status: resp.status }));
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
      throw new GitHubApiError(resp.status, t("errReadmeHttp", { status: resp.status }));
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

// ---------- Native Markdown Preparation (#1786 / desktop 0.3.44) ----------

const MD_READER_MAX_CHARS = 400000;
const MD_ESCAPABLE_PUNCT = /^[!"#$%&'()*+,\-.\/:;<=>?@\[\\\]^_`{|}~]$/;

interface MarkdownContext {
  owner: string;
  repo: string;
  branch: string;
  file?: string;
}

type MdUrlRole = "link" | "image";

function mdIsHexChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
}

function encodeMdPathSegment(seg: string): string {
  let out = "";
  let start = 0;
  for (let i = 0; i < seg.length; i++) {
    if (
      seg.charAt(i) === "%" &&
      i + 2 < seg.length &&
      mdIsHexChar(seg.charAt(i + 1)) &&
      mdIsHexChar(seg.charAt(i + 2))
    ) {
      if (i > start) out += encodeURIComponent(seg.slice(start, i));
      out += seg.slice(i, i + 3);
      i += 2;
      start = i + 1;
    }
  }
  if (start < seg.length) out += encodeURIComponent(seg.slice(start));
  return out;
}

function mdFileInfo(ctx: MarkdownContext): { dir: string[]; path: string[] } {
  const file = (ctx.file || "README.md").trim().replace(/^\/+/, "") || "README.md";
  const resolved: string[] = [];
  for (const seg of file.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (resolved.length > 0) resolved.pop();
      continue;
    }
    resolved.push(seg);
  }
  if (resolved.length === 0) resolved.push("README.md");
  return { dir: resolved.slice(0, -1), path: resolved };
}

function mdEncodeRepoPath(segs: string[]): string {
  return segs.map(encodeMdPathSegment).join("/");
}

function mdResolveRepoPath(
  pathPart: string,
  info: { dir: string[]; path: string[] },
): string[] {
  if (pathPart === "") return info.path.slice();
  const fromRoot = pathPart.charAt(0) === "/";
  const segs = fromRoot ? [] : info.dir.slice();
  for (const part of pathPart.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (segs.length > 0) segs.pop();
      continue;
    }
    segs.push(part);
  }
  return segs;
}

function rewriteMdUrl(raw: string, role: MdUrlRole, ctx: MarkdownContext): string {
  let u = raw.trim();
  if (u.charAt(0) === "<" && u.charAt(u.length - 1) === ">") {
    u = u.slice(1, -1).trim();
  }
  if (!u) return "";

  const owner = ctx.owner.trim();
  const repo = ctx.repo.trim();
  const branch = ctx.branch.trim() || "HEAD";
  const info = mdFileInfo(ctx);

  if (u.startsWith("//")) {
    u = `https:${u}`;
  }

  if (u.charAt(0) === "#") {
    if (role === "image") return u;
    return `${SITE_ORIGIN}/${owner}/${repo}/blob/${branch}/${mdEncodeRepoPath(info.path)}${u}`;
  }

  if (/^https?:\/\//i.test(u)) {
    if (role === "image") {
      const gh = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^/?#]+)\/([^?#]+)(?:[?#].*)?$/i.exec(
        u,
      );
      if (gh) {
        return `${RAW_ORIGIN}/${gh[1]}/${gh[2]}/${gh[3]}/${gh[4]}`;
      }
    }
    return u;
  }

  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(u)) {
    return u;
  }

  let pathPart = u;
  let query = "";
  let fragment = "";
  const hashIdx = pathPart.indexOf("#");
  if (hashIdx >= 0) {
    fragment = pathPart.slice(hashIdx);
    pathPart = pathPart.slice(0, hashIdx);
  }
  const qIdx = pathPart.indexOf("?");
  if (qIdx >= 0) {
    query = pathPart.slice(qIdx);
    pathPart = pathPart.slice(0, qIdx);
  }
  const resolved = mdResolveRepoPath(pathPart, info);
  const encodedPath = mdEncodeRepoPath(resolved);
  if (role === "image") {
    return `${RAW_ORIGIN}/${owner}/${repo}/${branch}/${encodedPath}${query}`;
  }
  return `${SITE_ORIGIN}/${owner}/${repo}/blob/${branch}/${encodedPath}${query}${fragment}`;
}

function mdCodeSpanEnd(s: string, start: number): number {
  let runEnd = start + 1;
  while (runEnd < s.length && s.charAt(runEnd) === "`") runEnd++;
  const runLen = runEnd - start;
  let search = runEnd;
  while (search < s.length) {
    if (s.charAt(search) === "`") {
      let k = search + 1;
      while (k < s.length && s.charAt(k) === "`") k++;
      if (k - search === runLen) return k;
      search = k;
    } else {
      search++;
    }
  }
  return runEnd;
}

function mdFindMatchingBracket(s: string, open: number): number {
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    const c = s.charAt(j);
    if (c === "\\" && j + 1 < s.length) {
      j++;
      continue;
    }
    if (c === "`") {
      const end = mdCodeSpanEnd(s, j);
      if (end > j) {
        j = end - 1;
        continue;
      }
    }
    if (c === "[") {
      depth++;
    } else if (c === "]") {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}

function mdParseInlineParen(
  s: string,
  open: number,
): { inner: string; end: number } | null {
  if (s.charAt(open) !== "(") return null;
  let depth = 1;
  let quote = "";
  let angle = false;
  let destPending = true;
  let k = open + 1;
  while (k < s.length) {
    const c = s.charAt(k);
    if (c === "\n" || c === "\r") return null;
    if (quote) {
      if (c === quote) quote = "";
      k++;
      continue;
    }
    if (angle) {
      if (c === ">") angle = false;
      k++;
      continue;
    }
    if (c === "\\" && k + 1 < s.length) {
      k += 2;
      continue;
    }
    if (destPending) {
      if (/\s/.test(c)) {
        k++;
        continue;
      }
      if (c === "<") {
        angle = true;
        destPending = false;
        k++;
        continue;
      }
      destPending = false;
    }
    if ((c === '"' || c === "'") && k > open + 1 && /\s/.test(s.charAt(k - 1))) {
      quote = c;
      k++;
      continue;
    }
    if (c === "(") {
      depth++;
      k++;
      continue;
    }
    if (c === ")") {
      depth--;
      if (depth === 0) return { inner: s.slice(open + 1, k), end: k + 1 };
      k++;
      continue;
    }
    k++;
  }
  return null;
}

function mdRewriteInlineTarget(inner: string, role: MdUrlRole, ctx: MarkdownContext): string {
  let p = 0;
  while (p < inner.length && /\s/.test(inner.charAt(p))) p++;
  if (p >= inner.length) return inner;
  let target = "";
  let restStart = p;
  if (inner.charAt(p) === "<") {
    const gt = inner.indexOf(">", p + 1);
    if (gt >= 0) {
      target = inner.slice(p + 1, gt);
      restStart = gt + 1;
    } else {
      target = inner.slice(p);
      restStart = inner.length;
    }
  } else {
    let depth = 0;
    let q = p;
    while (q < inner.length) {
      const c = inner.charAt(q);
      if (c === "\\" && q + 1 < inner.length) {
        q += 2;
        continue;
      }
      if (c === "(") {
        depth++;
      } else if (c === ")" && depth > 0) {
        depth--;
      } else if (depth === 0 && /\s/.test(c)) {
        break;
      }
      q++;
    }
    target = inner.slice(p, q);
    restStart = q;
  }
  if (!target) return inner;
  const rewritten = rewriteMdUrl(target, role, ctx);
  return inner.slice(0, p) + rewritten + inner.slice(restStart);
}

function mdTagNameLength(s: string, pos: number): number {
  if (s.charAt(pos) !== "<") return 0;
  if (!/[A-Za-z]/.test(s.charAt(pos + 1))) return 0;
  let j = pos + 1;
  while (j < s.length && /[A-Za-z0-9-]/.test(s.charAt(j))) j++;
  const after = s.charAt(j);
  if (after === ">" || after === "/" || /\s/.test(after)) return j - pos - 1;
  return 0;
}

function mdFindTagEnd(s: string, pos: number): number {
  let quote = "";
  for (let j = pos + 1; j < s.length; j++) {
    const c = s.charAt(j);
    if (quote) {
      if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    if (c === "\n" || c === "\r") return -1;
    if (c === ">") return j;
  }
  return -1;
}

function mdRewriteHtmlTag(tag: string, ctx: MarkdownContext): string {
  let i = 1;
  while (i < tag.length && /[A-Za-z0-9:-]/.test(tag.charAt(i))) i++;
  let out = tag.slice(0, i);
  while (i < tag.length) {
    const ch = tag.charAt(i);
    if (ch === ">") {
      out += tag.slice(i);
      break;
    }
    if (/\s/.test(ch) || ch === "/") {
      out += ch;
      i++;
      continue;
    }
    const nameStart = i;
    let j = i;
    while (j < tag.length && /[A-Za-z0-9_:.-]/.test(tag.charAt(j))) j++;
    if (j === nameStart) {
      out += ch;
      i++;
      continue;
    }
    const name = tag.slice(nameStart, j);
    let k = j;
    while (k < tag.length && /\s/.test(tag.charAt(k))) k++;
    if (k >= tag.length || tag.charAt(k) !== "=") {
      out += name;
      i = j;
      continue;
    }
    k++;
    while (k < tag.length && /\s/.test(tag.charAt(k))) k++;
    let value = "";
    let valueEnd = k;
    if (k < tag.length && (tag.charAt(k) === '"' || tag.charAt(k) === "'")) {
      const quote = tag.charAt(k);
      let v = k + 1;
      while (v < tag.length && tag.charAt(v) !== quote) v++;
      value = tag.slice(k + 1, v);
      valueEnd = v < tag.length ? v + 1 : v;
    } else {
      let v = k;
      while (v < tag.length) {
        const c = tag.charAt(v);
        if (/\s/.test(c) || c === ">" || (c === "/" && tag.charAt(v + 1) === ">")) break;
        v++;
      }
      value = tag.slice(k, v);
      valueEnd = v;
    }
    const lower = name.toLowerCase();
    if (lower === "href" || lower === "src") {
      const role: MdUrlRole = lower === "src" ? "image" : "link";
      const rewritten = rewriteMdUrl(value, role, ctx).replace(/"/g, "&quot;");
      out += `${name}="${rewritten}"`;
    } else {
      out += tag.slice(nameStart, valueEnd);
    }
    i = valueEnd;
  }
  return out;
}

function rewriteMdInline(text: string, ctx: MarkdownContext): string {
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text.charAt(i);
    if (ch === "\\" && i + 1 < n && MD_ESCAPABLE_PUNCT.test(text.charAt(i + 1))) {
      out += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === "`") {
      const end = mdCodeSpanEnd(text, i);
      out += text.slice(i, end);
      i = end;
      continue;
    }
    if (ch === "<") {
      if (text.slice(i, i + 4) === "<!--") {
        const end = text.indexOf("-->", i + 4);
        if (end >= 0) {
          out += text.slice(i, end + 3);
          i = end + 3;
          continue;
        }
      }
      const nameLen = mdTagNameLength(text, i);
      if (nameLen > 0) {
        const end = mdFindTagEnd(text, i);
        if (end >= 0) {
          out += mdRewriteHtmlTag(text.slice(i, end + 1), ctx);
          i = end + 1;
          continue;
        }
      }
      out += ch;
      i++;
      continue;
    }
    if (ch === "!" && text.charAt(i + 1) === "[") {
      const close = mdFindMatchingBracket(text, i + 1);
      if (close < 0) {
        out += ch;
        i++;
        continue;
      }
      const labelRaw = text.slice(i + 2, close);
      const next = text.charAt(close + 1);
      if (next === "(") {
        const parsed = mdParseInlineParen(text, close + 1);
        if (!parsed) {
          out += text.slice(i, close + 1);
          i = close + 1;
          continue;
        }
        const newInner = mdRewriteInlineTarget(parsed.inner, "image", ctx);
        out += `![${labelRaw}](${newInner})`;
        i = parsed.end;
        continue;
      }
      if (next === "[") {
        const refClose = mdFindMatchingBracket(text, close + 1);
        if (refClose >= 0) {
          out += text.slice(i, refClose + 1);
          i = refClose + 1;
          continue;
        }
      }
      out += text.slice(i, close + 1);
      i = close + 1;
      continue;
    }
    if (ch === "[") {
      const close = mdFindMatchingBracket(text, i);
      if (close < 0) {
        out += ch;
        i++;
        continue;
      }
      const labelRaw = text.slice(i + 1, close);
      const next = text.charAt(close + 1);
      if (next === "(") {
        const parsed = mdParseInlineParen(text, close + 1);
        if (!parsed) {
          out += `[${rewriteMdInline(labelRaw, ctx)}]`;
          i = close + 1;
          continue;
        }
        const newLabel = rewriteMdInline(labelRaw, ctx);
        const newInner = mdRewriteInlineTarget(parsed.inner, "link", ctx);
        out += `[${newLabel}](${newInner})`;
        i = parsed.end;
        continue;
      }
      if (next === "[") {
        const refClose = mdFindMatchingBracket(text, close + 1);
        if (refClose >= 0) {
          const newLabel = rewriteMdInline(labelRaw, ctx);
          out += `[${newLabel}]${text.slice(close + 1, refClose + 1)}`;
          i = refClose + 1;
          continue;
        }
      }
      out += `[${rewriteMdInline(labelRaw, ctx)}]`;
      i = close + 1;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function normalizeMdRefId(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

function collectMdImageRefIds(md: string): Record<string, boolean> {
  const found: Record<string, boolean> = {};
  const mark = (raw: string): void => {
    const id = normalizeMdRefId(raw);
    if (id) found[id] = true;
  };
  let pos = 0;
  while (pos < md.length) {
    const lineEnd = md.indexOf("\n", pos);
    const line = md.slice(pos, lineEnd < 0 ? md.length : lineEnd).replace(/\r$/, "");
    const nextPos = lineEnd < 0 ? md.length : lineEnd + 1;
    const fenceM = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceM) {
      const fenceChar = fenceM[1].charAt(0);
      const fenceLen = fenceM[1].length;
      pos = nextPos;
      while (pos < md.length) {
        const e = md.indexOf("\n", pos);
        const l = md.slice(pos, e < 0 ? md.length : e).replace(/\r$/, "");
        pos = e < 0 ? md.length : e + 1;
        const closeM = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l);
        if (closeM && closeM[1].charAt(0) === fenceChar && closeM[1].length >= fenceLen) {
          break;
        }
      }
      continue;
    }
    let i = 0;
    while (i < line.length) {
      const ch = line.charAt(i);
      if (ch === "\\" && i + 1 < line.length && MD_ESCAPABLE_PUNCT.test(line.charAt(i + 1))) {
        i += 2;
        continue;
      }
      if (ch === "`") {
        i = mdCodeSpanEnd(line, i);
        continue;
      }
      if (ch === "!" && line.charAt(i + 1) === "[") {
        const close = mdFindMatchingBracket(line, i + 1);
        if (close < 0) {
          i++;
          continue;
        }
        const label = line.slice(i + 2, close);
        const next = line.charAt(close + 1);
        if (next === "(") {
          i = close + 1;
          continue;
        }
        if (next === "[") {
          const refClose = mdFindMatchingBracket(line, close + 1);
          if (refClose >= 0) {
            mark(line.slice(close + 2, refClose) || label);
            i = refClose + 1;
            continue;
          }
        }
        mark(label);
        i = close + 1;
        continue;
      }
      i++;
    }
    pos = nextPos;
  }
  return found;
}

export function prepareChapterMarkdown(
  md: string,
  ctx: { owner: string; repo: string; branch: string; file?: string },
): string {
  if (!md) return md;
  const fullCtx: MarkdownContext = {
    owner: (ctx.owner || "").trim(),
    repo: (ctx.repo || "").trim(),
    branch: (ctx.branch || "").trim() || "HEAD",
    file: (ctx.file || "README.md").trim() || "README.md",
  };
  let source = md;
  if (source.length > MD_READER_MAX_CHARS) {
    const repoUrl = `${SITE_ORIGIN}/${fullCtx.owner}/${fullCtx.repo}`;
    source =
      source.slice(0, MD_READER_MAX_CHARS) +
      "\n\n" +
      t("mdReaderTooLong", { url: repoUrl });
  }
  const imageRefIds = collectMdImageRefIds(source);
  let out = "";
  let pending = "";
  const flushInline = (): void => {
    if (!pending) return;
    out += rewriteMdInline(pending, fullCtx);
    pending = "";
  };
  let pos = 0;
  while (pos < source.length) {
    const lineEnd = source.indexOf("\n", pos);
    const nextPos = lineEnd < 0 ? source.length : lineEnd + 1;
    const lineWithEol = source.slice(pos, nextPos);
    let line = lineWithEol;
    let eol = "";
    if (line.endsWith("\n")) {
      eol = "\n";
      line = line.slice(0, -1);
    }
    if (line.endsWith("\r")) {
      eol = `\r${eol}`;
      line = line.slice(0, -1);
    }
    const fenceM = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceM) {
      flushInline();
      const fenceChar = fenceM[1].charAt(0);
      const fenceLen = fenceM[1].length;
      let block = lineWithEol;
      pos = nextPos;
      while (pos < source.length) {
        const e = source.indexOf("\n", pos);
        const np = e < 0 ? source.length : e + 1;
        const raw = source.slice(pos, np);
        let l = raw;
        if (l.endsWith("\n")) l = l.slice(0, -1);
        if (l.endsWith("\r")) l = l.slice(0, -1);
        block += raw;
        pos = np;
        const closeM = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l);
        if (closeM && closeM[1].charAt(0) === fenceChar && closeM[1].length >= fenceLen) {
          break;
        }
      }
      out += block;
      continue;
    }
    const defM = /^([ \t]*)\[([^\]\n]+)\]:([ \t]*)(?:<([^>\n]*)>|(\S+))(.*)$/.exec(line);
    if (defM) {
      flushInline();
      const id = normalizeMdRefId(defM[2]);
      const role: MdUrlRole = imageRefIds[id] ? "image" : "link";
      const target = defM[4] !== undefined ? defM[4] : defM[5] || "";
      const newTarget = target ? rewriteMdUrl(target, role, fullCtx) : target;
      out += `${defM[1]}[${defM[2]}]:${defM[3]}${newTarget}${defM[6]}${eol}`;
      pos = nextPos;
      continue;
    }
    pending += lineWithEol;
    pos = nextPos;
  }
  flushInline();
  return out;
}

function getHtmlAttr(tag: string, name: string): string {
  const re = new RegExp(
    "(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'=<>`]+))",
    "i",
  );
  const m = re.exec(tag);
  return m ? decodeHtmlEntities((m[1] ?? m[2] ?? m[3] ?? "").trim()) : "";
}

type RefMap = Record<string, string>;

function isCjkChar(ch: string): boolean {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return (
    (c >= 0x3000 && c <= 0x30ff) ||
    (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0x4e00 && c <= 0x9fff) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xff00 && c <= 0xffef)
  );
}

function joinSoftLines(lines: string[]): string {
  let out = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!out) {
      out = line;
      continue;
    }
    const prev = out.charAt(out.length - 1);
    const next = line.charAt(0);
    out += isCjkChar(prev) && isCjkChar(next) ? line : ` ${line}`;
  }
  return out;
}

function protectInlineCode(input: string, protect: (value: string) => string): string {
  let out = "";
  let i = 0;
  const n = input.length;
  while (i < n) {
    const ch = input.charAt(i);
    if (ch !== "`") {
      out += ch;
      i++;
      continue;
    }
    let runEnd = i + 1;
    while (runEnd < n && input.charAt(runEnd) === "`") runEnd++;
    const runLen = runEnd - i;
    let search = runEnd;
    let close = -1;
    while (search < n) {
      if (input.charAt(search) === "`") {
        let k = search + 1;
        while (k < n && input.charAt(k) === "`") k++;
        if (k - search === runLen) {
          close = search;
          break;
        }
        search = k;
      } else {
        search++;
      }
    }
    if (close >= 0) {
      let inner = input.slice(runEnd, close);
      if (
        inner.length >= 2 &&
        inner.charAt(0) === " " &&
        inner.charAt(inner.length - 1) === " " &&
        /[^ ]/.test(inner)
      ) {
        inner = inner.slice(1, inner.length - 1);
      }
      out += protect(inner);
      i = close + runLen;
    } else {
      out += input.slice(i, runEnd);
      i = runEnd;
    }
  }
  return out;
}

function protectIntrawordUnderscores(input: string, protect: (value: string) => string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input.charAt(i);
    if (ch === "_" && i > 0 && i + 1 < input.length) {
      const prev = input.charAt(i - 1);
      const next = input.charAt(i + 1);
      if (/[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next)) {
        out += protect("_");
        continue;
      }
    }
    out += ch;
  }
  return out;
}

function stripEmphasis(input: string): string {
  let s = input;
  s = s.replace(/~~([^~\n]+)~~/g, "$1");
  s = s.replace(/\*\*([^\n]*?)\*\*/g, "$1");
  s = s.replace(/(^|[^A-Za-z0-9_])__([^\n]*?)__(?=[^A-Za-z0-9_]|$)/g, "$1$2");
  s = s.replace(/\*([^\s*\n](?:[^*\n]*[^\s*\n])?)\*/g, "$1");
  s = s.replace(/(^|[^A-Za-z0-9_])_([^\s_\n](?:[^_\n]*[^\s_\n])?)_(?=[^A-Za-z0-9_]|$)/g, "$1$2");
  return s;
}

function extractLinkDestination(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  if (t.charAt(0) === "<") {
    const end = t.indexOf(">");
    if (end > 0) return decodeHtmlEntities(t.slice(1, end).trim());
  }
  let sp = -1;
  for (let p = 0; p < t.length; p++) {
    if (/\s/.test(t.charAt(p))) {
      sp = p;
      break;
    }
  }
  const url = sp >= 0 ? t.slice(0, sp) : t;
  return decodeHtmlEntities(url.trim());
}

function isBareUrlValue(value: string): boolean {
  return /^(?:https?:\/\/|ftp:\/\/|mailto:|www\.)\S+$/i.test(value);
}

function renderLinkLabel(
  labelRaw: string,
  url: string,
  protect: (value: string) => string,
): string {
  const label = labelRaw.trim();
  if (!label) {
    return url ? protect(decodeHtmlEntities(url)) : "";
  }
  if (isBareUrlValue(label)) {
    return protect(decodeHtmlEntities(label));
  }
  return labelRaw;
}

function processMarkdownLinks(
  input: string,
  refs: RefMap,
  protect: (value: string) => string,
): string {
  let out = "";
  let i = 0;
  const n = input.length;
  while (i < n) {
    const ch = input.charAt(i);
    if (ch !== "[") {
      out += ch;
      i++;
      continue;
    }
    let j = i + 1;
    let depth = 1;
    let close = -1;
    while (j < n) {
      const c = input.charAt(j);
      if (c === "[") {
        depth++;
      } else if (c === "]") {
        depth--;
        if (depth === 0) {
          close = j;
          break;
        }
      }
      j++;
    }
    if (close < 0) {
      out += "[";
      i++;
      continue;
    }
    const labelRaw = input.slice(i + 1, close);
    const nextChar = close + 1 < n ? input.charAt(close + 1) : "";

    if (nextChar === "(") {
      let k = close + 2;
      let pdepth = 1;
      let quote = "";
      while (k < n) {
        const c = input.charAt(k);
        if (quote) {
          if (c === quote) quote = "";
          k++;
          continue;
        }
        if (c === '"' || c === "'") {
          quote = c;
          k++;
          continue;
        }
        if (c === "(") {
          pdepth++;
          k++;
          continue;
        }
        if (c === ")") {
          pdepth--;
          if (pdepth === 0) break;
          k++;
          continue;
        }
        k++;
      }
      if (pdepth !== 0) {
        out += "[";
        i++;
        continue;
      }
      const url = extractLinkDestination(input.slice(close + 2, k));
      out += renderLinkLabel(labelRaw, url, protect);
      i = k + 1;
      continue;
    }

    if (nextChar === "[") {
      const refClose = input.indexOf("]", close + 2);
      if (refClose < 0) {
        out += "[";
        i++;
        continue;
      }
      const refRaw = input.slice(close + 2, refClose).trim();
      const key = (refRaw || labelRaw.trim()).toLowerCase();
      const url = key && refs[key] ? refs[key] : "";
      out += renderLinkLabel(labelRaw, url, protect);
      i = refClose + 1;
      continue;
    }

    out += input.slice(i, close + 1);
    i = close + 1;
  }
  return out;
}

function cleanInlineMarkdown(text: string, refs: RefMap): string {
  if (!text) return "";
  let s = text.replace(/\r\n?/g, "\n");
  const store: string[] = [];
  const protect = (value: string): string => {
    const id = store.length;
    store.push(value);
    return `\uE000${id}\uE001`;
  };
  const restore = (value: string): string =>
    value.replace(/\uE000(\d+)\uE001/g, (_full, idx: string) => store[Number(idx)] ?? "");

  // Inline code spans, backslash escapes, and angle-bracket autolinks are parked
  // behind placeholders so later markdown/HTML passes cannot alter their text.
  s = protectInlineCode(s, protect);
  s = s.replace(
    /\\([!"#$%&'()*+,\-.\/:;<=>?@\[\\\]^_`{|}~])/g,
    (_full, ch: string) => protect(ch),
  );
  s = s.replace(/<\s*((?:https?|ftp):\/\/[^<>\s]+)\s*>/gi, (_full, url: string) =>
    protect(decodeHtmlEntities(url)),
  );
  s = s.replace(/<\s*(mailto:[^<>\s]+)\s*>/gi, (_full, url: string) =>
    protect(decodeHtmlEntities(url).replace(/^mailto:/i, "")),
  );
  s = s.replace(/<br\s*\/?>/gi, " ");

  // Any image markup left after extraction is dropped.
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  s = s.replace(/!\[[^\]]*\]\[[^\]]*\]/g, " ");
  s = s.replace(/!\[[^\]]*\]/g, " ");

  s = processMarkdownLinks(s, refs, protect);
  s = protectIntrawordUnderscores(s, protect);
  s = stripEmphasis(s);

  s = decodeHtmlEntities(s);
  s = s.replace(/<\/?[A-Za-z][A-Za-z0-9:-]*(?:\s[^<>]*)?\/?>/g, " ");
  s = s.replace(/[\u00a0\u200b\u200c\u200d]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  s = restore(s);
  s = s.replace(/[\u00a0\u200b\u200c\u200d]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

function frameHeading(level: number, text: string): string {
  if (level <= 2) return `【${text}】`;
  return `▸ ${text}`;
}

function isFenceClose(line: string, fenceChar: string, fenceLen: number): boolean {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return !!m && m[1].charAt(0) === fenceChar && m[1].length >= fenceLen;
}

function isPipeSeparator(line: string): boolean {
  const t = line.trim();
  if (t.indexOf("-") < 0) return false;
  return /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/.test(t);
}

function splitPipeRow(line: string): string[] {
  let s = line.trim();
  if (s.charAt(0) === "|") s = s.slice(1);
  if (s.charAt(s.length - 1) === "|" && !s.endsWith("\\|")) s = s.slice(0, -1);
  const out: string[] = [];
  let cell = "";
  let code = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    if (ch === "\\" && i + 1 < s.length && s.charAt(i + 1) === "|") {
      cell += "|";
      i++;
      continue;
    }
    if (ch === "|" && !code) {
      out.push(cell.trim());
      cell = "";
      continue;
    }
    if (ch === "`") code = !code;
    cell += ch;
  }
  out.push(cell.trim());
  return out;
}

function extractSummaryInner(line: string): string | null {
  let s = line.trim();
  s = s.replace(
    /^(?:<(?:details|div|p|center|section|article|header|footer|figure)\b[^>]*>\s*)+/i,
    "",
  );
  s = s.replace(
    /(?:\s*<\/(?:details|div|p|center|section|article|header|footer|figure)>\s*)+$/i,
    "",
  );
  const m = /^<summary\b[^>]*>([\s\S]*?)<\/summary>$/i.exec(s);
  return m ? m[1] : null;
}

function getHtmlImageSrc(tag: string): string {
  const src = getHtmlAttr(tag, "src");
  const dataSrc = getHtmlAttr(tag, "data-src");
  if (dataSrc && (!src || /^data:/i.test(src))) return dataSrc;
  return src || dataSrc;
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

  // ---------- Pre-pass ----------
  let source = md.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  source = source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  source = source.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_full, inner: string) => {
    const code = decodeHtmlEntities(
      inner.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""),
    );
    return `\n\`\`\`\n${code}\n\`\`\`\n`;
  });

  let lines = source.split("\n");

  // YAML front matter at the very top.
  if (lines.length > 0 && lines[0].trim() === "---") {
    for (let j = 1; j < lines.length; j++) {
      const lt = lines[j].trim();
      if (lt === "---" || lt === "...") {
        lines = lines.slice(j + 1);
        break;
      }
    }
  }

  // Reference definitions (link and image definitions share one map).
  const refs: RefMap = {};
  const defRe = /^\[([^\]]+)\]:[ \t]*(?:<([^>]+)>|(\S+))(?:[ \t]+["'(].*)?[ \t]*$/;
  const filteredLines: string[] = [];
  let defFenceChar = "";
  let defFenceLen = 0;
  for (const line of lines) {
    if (defFenceChar) {
      if (isFenceClose(line, defFenceChar, defFenceLen)) defFenceChar = "";
      filteredLines.push(line);
      continue;
    }
    const fenceM = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceM) {
      defFenceChar = fenceM[1].charAt(0);
      defFenceLen = fenceM[1].length;
      filteredLines.push(line);
      continue;
    }
    const defM = defRe.exec(line);
    if (defM) {
      const key = defM[1].trim().toLowerCase();
      const rawUrl = (defM[2] || defM[3] || "").trim();
      if (key && rawUrl && refs[key] === undefined) {
        refs[key] = decodeHtmlEntities(rawUrl);
      }
      filteredLines.push("");
      continue;
    }
    filteredLines.push(line);
  }
  lines = filteredLines;

  // ---------- Shared helpers ----------
  const extractImagesFrom = (text: string): string => {
    let s = text;
    // Linked reference image: [![alt][ref]][link]
    s = s.replace(
      /\[!\[([^\]]*)\]\[([^\]]*)\]\](?:\[[^\]]*\]|\([^)]*\))?/g,
      (_full, alt: string, ref: string) => {
        const key = (ref.trim() || alt.trim()).toLowerCase();
        const url = key && refs[key] ? refs[key] : "";
        if (url) pushImage(url);
        return " ";
      },
    );
    // Linked inline image: [![alt](img "title")](link)
    s = s.replace(
      /\[!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)\](?:\([^)]*\)|\[[^\]]*\])?/g,
      (_full, _alt: string, url: string) => {
        pushImage(url);
        return " ";
      },
    );
    // Inline image: ![alt](img "title")
    s = s.replace(
      /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g,
      (_full, _alt: string, url: string) => {
        pushImage(url);
        return " ";
      },
    );
    // Reference image: ![alt][ref] and ![ref][]
    s = s.replace(/!\[([^\]]*)\]\[([^\]]*)\]/g, (_full, alt: string, ref: string) => {
      const key = (ref.trim() || alt.trim()).toLowerCase();
      const url = key && refs[key] ? refs[key] : "";
      if (url) pushImage(url);
      return " ";
    });
    // Shortcut reference image / any stray image marker.
    s = s.replace(/!\[([^\]]+)\]/g, (_full, alt: string) => {
      const key = alt.trim().toLowerCase();
      const url = key && refs[key] ? refs[key] : "";
      if (url) pushImage(url);
      return " ";
    });
    // Linked HTML image: <a ...><img ...></a>
    s = s.replace(
      /<a\b[^>]*>((?:\s|<img\b[^>]*>)+)<\/a>/gi,
      (_full, inner: string) => {
        const imgRe = /<img\b[^>]*>/gi;
        let im: RegExpExecArray | null;
        while ((im = imgRe.exec(inner)) !== null) {
          const src = getHtmlImageSrc(im[0]);
          if (src) pushImage(src);
        }
        return " ";
      },
    );
    // Bare HTML image: <img src="..." /> or data-src
    s = s.replace(/<img\b[^>]*>/gi, (tag: string) => {
      const src = getHtmlImageSrc(tag);
      if (src) pushImage(src);
      return " ";
    });
    return s;
  };

  const clean = (text: string): string => cleanInlineMarkdown(text, refs);

  const paraBuffer: string[] = [];
  const flushParagraph = (): void => {
    if (paraBuffer.length === 0) return;
    const joined = joinSoftLines(paraBuffer);
    paraBuffer.length = 0;
    if (!joined || truncated) return;
    const rest = extractImagesFrom(joined);
    if (truncated) return;
    const cleaned = clean(rest);
    if (cleaned && !truncated) pushPara(cleaned);
  };

  const handleHeadingText = (level: number, text: string): void => {
    if (truncated) return;
    const rest = extractImagesFrom(text);
    if (truncated) return;
    const cleaned = clean(rest);
    if (cleaned && !truncated) pushPara(frameHeading(level, cleaned));
  };

  const isContinuationBreaker = (line: string): boolean => {
    const t = line.trim();
    if (!t) return true;
    if (/^ {0,3}>/.test(line)) return true;
    if (/^ {0,3}(`{3,}|~{3,})/.test(line)) return true;
    if (/^(#{1,6})(?:[ \t]+|$)/.test(t)) return true;
    if (/^(?:[-*_][ \t]*){3,}$/.test(t)) return true;
    if (/^<hr\b[^>]*\/?>\s*$/i.test(t)) return true;
    if (/^<h[1-6]\b[^>]*>[\s\S]*<\/h[1-6]>\s*$/i.test(t)) return true;
    if (
      /^<\/?(?:div|p|center|section|figure|picture|source|details|summary|article|header|footer)\b[^>]*\/?>\s*$/i.test(
        t,
      )
    ) {
      return true;
    }
    if (/<table\b/i.test(t) || /<summary\b/i.test(t)) return true;
    if (/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/.test(line)) return true;
    if (t.charAt(0) === "|" || t.charAt(t.length - 1) === "|") return true;
    if (/^ {0,3}(?:=+|-+)[ \t]*$/.test(line)) return true;
    return false;
  };

  const pipeTableStart = (idx: number): boolean => {
    if (idx + 1 >= lines.length) return false;
    const t = lines[idx].trim();
    if (!t || t.indexOf("|") < 0) return false;
    if (isPipeSeparator(t)) return false;
    const delim = lines[idx + 1].trim();
    if (!isPipeSeparator(delim)) return false;
    return splitPipeRow(t).length === splitPipeRow(delim).length;
  };

  const listItemRe = /^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$/;

  // ---------- Block scan ----------
  let i = 0;
  const totalLines = lines.length;
  while (i < totalLines && !truncated) {
    const rawLine = lines[i];
    const tLine = rawLine.trim();

    if (!tLine) {
      flushParagraph();
      i++;
      continue;
    }

    // Fenced code block (``` or ~~~), language tag is intentionally dropped.
    const fenceOpen = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(rawLine);
    if (fenceOpen) {
      flushParagraph();
      const fenceChar = fenceOpen[1].charAt(0);
      const fenceLen = fenceOpen[1].length;
      let j = i + 1;
      let kept = 0;
      let omitted = 0;
      while (j < totalLines) {
        const codeLine = lines[j];
        if (isFenceClose(codeLine, fenceChar, fenceLen)) {
          j++;
          break;
        }
        if (kept < MAX_CODE_LINES) {
          if (!truncated) pushPara(`    ${codeLine}`);
          kept++;
        } else {
          omitted++;
        }
        j++;
      }
      if (omitted > 0 && !truncated) {
        pushPara(`    ${t("mdCodeOmitted", { count: omitted })}`);
      }
      i = j;
      continue;
    }

    // HTML <table> blocks (tags may span lines).
    if (
      /^(?:<(?:div|center|section|article|figure)\b[^>]*>\s*)*<table\b/i.test(tLine)
    ) {
      let end = -1;
      for (let k = i; k < totalLines; k++) {
        if (/<\/table\s*>/i.test(lines[k])) {
          end = k;
          break;
        }
      }
      if (end >= 0) {
        flushParagraph();
        const tableHtml = lines.slice(i, end + 1).join("\n");
        const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
        let tr: RegExpExecArray | null;
        while ((tr = trRe.exec(tableHtml)) !== null && !truncated) {
          const cellRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
          let cm: RegExpExecArray | null;
          const cells: string[] = [];
          while ((cm = cellRe.exec(tr[1])) !== null) {
            const cleaned = clean(extractImagesFrom(cm[1]));
            cells.push(cleaned);
          }
          if (cells.some((c) => c !== "") && !truncated) pushPara(cells.join(" | "));
        }
        i = end + 1;
        continue;
      }
    }

    // <summary>text</summary> -> ▸ text
    const summaryRaw = extractSummaryInner(rawLine);
    if (summaryRaw !== null) {
      flushParagraph();
      handleHeadingText(3, summaryRaw);
      i++;
      continue;
    }

    // Standalone HTML block wrapper tags.
    if (
      /^<\/?(?:div|p|center|section|figure|picture|source|details|summary|article|header|footer)\b[^>]*\/?>\s*$/i.test(
        tLine,
      )
    ) {
      flushParagraph();
      i++;
      continue;
    }

    // Single-line HTML headings.
    const htmlHead = /^<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>\s*$/i.exec(tLine);
    if (htmlHead) {
      flushParagraph();
      handleHeadingText(parseInt(htmlHead[1], 10), htmlHead[2]);
      i++;
      continue;
    }

    // HTML horizontal rule.
    if (/^<hr\b[^>]*\/?>\s*$/i.test(tLine)) {
      flushParagraph();
      pushPara("────────");
      i++;
      continue;
    }

    // ATX heading.
    const atx = /^(#{1,6})[ \t]+(.*)$/.exec(tLine);
    if (atx) {
      flushParagraph();
      const headingText = atx[2].replace(/[ \t]+#+[ \t]*$/, "").trim();
      if (headingText) handleHeadingText(atx[1].length, headingText);
      i++;
      continue;
    }

    // Markdown horizontal rule.
    if (/^(?:[-*_][ \t]*){3,}$/.test(tLine)) {
      flushParagraph();
      pushPara("────────");
      i++;
      continue;
    }

    // Blockquote / GitHub alert block.
    if (/^ {0,3}>/.test(rawLine)) {
      flushParagraph();
      let j = i;
      let quoteLines: string[] = [];
      let alertKey = "";
      const flushQuoteSegment = (): void => {
        if (quoteLines.length === 0 && !alertKey) return;
        const joined = joinSoftLines(quoteLines);
        quoteLines = [];
        if (truncated) {
          alertKey = "";
          return;
        }
        let rest = joined;
        if (rest) rest = extractImagesFrom(rest);
        if (truncated) {
          alertKey = "";
          return;
        }
        const cleaned = rest ? clean(rest) : "";
        if (alertKey) {
          const label = t(alertKey);
          if (cleaned) {
            pushPara(`▎ ${label} ${cleaned}`);
          } else {
            pushPara(`▎ ${label}`);
          }
          alertKey = "";
        } else if (cleaned) {
          pushPara(`▎ ${cleaned}`);
        }
      };
      while (j < totalLines) {
        const rawJ = lines[j];
        const qm = /^ {0,3}>[ \t]?(.*)$/.exec(rawJ);
        if (qm) {
          let content = qm[1].trim();
          const alertM = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(.*)$/i.exec(
            content,
          );
          if (alertM) {
            flushQuoteSegment();
            const kind = alertM[1].toUpperCase();
            alertKey =
              kind === "TIP"
                ? "mdAlertTip"
                : kind === "IMPORTANT"
                  ? "mdAlertImportant"
                  : kind === "WARNING"
                    ? "mdAlertWarning"
                    : kind === "CAUTION"
                      ? "mdAlertCaution"
                      : "mdAlertNote";
            content = alertM[2].trim();
            if (content) quoteLines.push(content);
            j++;
            continue;
          }
          if (content) quoteLines.push(content);
          j++;
          continue;
        }
        if (!rawJ.trim() || isContinuationBreaker(rawJ)) break;
        quoteLines.push(rawJ.trim());
        j++;
      }
      flushQuoteSegment();
      i = j;
      continue;
    }

    // Lists (bullet, ordered, task; nested via 2-space indentation levels).
    if (listItemRe.test(rawLine)) {
      flushParagraph();
      type ListItem = {
        level: number;
        orderedMarker: string;
        taskMark: string;
        lines: string[];
      };
      const items: ListItem[] = [];
      let j = i;
      while (j < totalLines) {
        const rawJ = lines[j];
        const tJ = rawJ.trim();
        if (!tJ) break;
        const lm = listItemRe.exec(rawJ);
        if (lm) {
          const indentWidth = lm[1].replace(/\t/g, "  ").length;
          const level = Math.min(6, Math.floor(indentWidth / 2));
          const marker = lm[2];
          let content = (lm[3] || "").trim();
          const orderedMarker = marker === "-" || marker === "*" || marker === "+" ? "" : marker;
          let taskMark = "";
          const taskM = /^\[([ xX])\](?:[ \t]+|$)(.*)$/.exec(content);
          if (taskM) {
            taskMark = taskM[1].toLowerCase() === "x" ? "☑" : "☐";
            content = taskM[2].trim();
          }
          items.push({
            level,
            orderedMarker,
            taskMark,
            lines: content ? [content] : [],
          });
          j++;
          continue;
        }
        if (items.length === 0 || isContinuationBreaker(rawJ)) break;
        items[items.length - 1].lines.push(tJ);
        j++;
      }
      for (const item of items) {
        if (truncated) break;
        const joined = joinSoftLines(item.lines);
        let rest = joined;
        if (rest) rest = extractImagesFrom(rest);
        if (truncated) break;
        const cleaned = rest ? clean(rest) : "";
        if (!cleaned && !item.taskMark) continue;
        let prefix = "  ".repeat(item.level);
        if (item.orderedMarker) {
          prefix += `${item.orderedMarker} `;
        } else {
          prefix += item.level === 0 ? "• " : "◦ ";
        }
        if (item.taskMark) prefix += `${item.taskMark} `;
        pushPara(prefix + cleaned);
      }
      i = j;
      continue;
    }

    // Pipe table (header + delimiter row with matching cell count).
    if (pipeTableStart(i)) {
      flushParagraph();
      let j = i;
      while (j < totalLines && !truncated) {
        if (j === i + 1) {
          j++;
          continue;
        }
        const tJ = lines[j].trim();
        if (j > i && tJ.indexOf("|") < 0) break;
        if (!tJ) break;
        const rawCells = splitPipeRow(tJ);
        const cells: string[] = [];
        for (const rawCell of rawCells) {
          cells.push(clean(extractImagesFrom(rawCell)));
        }
        if (cells.some((c) => c !== "")) pushPara(cells.join(" | "));
        j++;
      }
      i = j;
      continue;
    }

    // Plain paragraph accumulation with setext heading lookahead.
    if (i + 1 < totalLines && /^ {0,3}(?:=+|-+)[ \t]*$/.test(lines[i + 1])) {
      paraBuffer.push(tLine);
      const joined = joinSoftLines(paraBuffer);
      paraBuffer.length = 0;
      const level = lines[i + 1].trim().charAt(0) === "=" ? 1 : 2;
      if (joined) handleHeadingText(level, joined);
      i += 2;
      continue;
    }
    paraBuffer.push(tLine);
    i++;
  }

  if (!truncated) flushParagraph();

  if (truncated) {
    paragraphs.push(
      t("mdTruncated", { max: MAX_PARAGRAPHS, url: `${SITE_ORIGIN}/${ctx.owner}/${ctx.repo}` }),
    );
  }

  return { paragraphs, images };
}
