// plugin.ts — MyGitHub plugin entry for MyDouyin (moejs ES2022, zero Node APIs).

import {
  buildQueryString,
  checkIsFollowing,
  checkIsStarred,
  clearAllCache,
  daysAgoYmd,
  fetchAuthUser,
  fetchDocRaw,
  fetchIssues,
  fetchIssueComments,
  fetchLanguages,
  fetchReadmeRaw,
  fetchReleaseByTag,
  fetchReleases,
  fetchRepo,
  fetchRootContents,
  fetchTrending,
  fetchUser,
  formatBytes,
  formatCount,
  formatDateYmd,
  getPrefs,
  getRateLimit,
  getToken,
  ghApi,
  GitHubApiError,
  isLikelyGitHubToken,
  markdownToChapter,
  openGraphUrl,
  ownerAvatarUrl,
  parseRepoRef,
  parseTrendingHtml,
  parseYear,
  searchRepositories,
  setPrefs,
  setToken,
  SITE_ORIGIN,
} from "./api.ts";
import type {
  ChapterImage,
  CoverStyle,
  GhContentEntry,
  GhEvent,
  GhRelease,
  GhRepo,
  TrendingRepo,
} from "./api.ts";

declare const host: {
  nowMillis(): number;
  kvGet(key: string): string | undefined;
  kvSet(key: string, value: string | null | undefined): void;
  cacheGet?(key: string, reserve?: boolean): string;
  cacheSet?(key: string, value: string): void;
  importCookie(rawCookie: string, targetUrl?: string): void;
  clearCookies(): void;
};

interface FilterOption {
  value: string;
  label: string;
}

interface FilterGroup {
  key: string;
  label: string;
  options: FilterOption[];
}

interface ChannelSpec {
  id: string;
  title: string;
  kind: "shelves" | "grid";
  filters?: FilterGroup[];
}

interface CatalogCard {
  id: string;
  work_id?: string;
  title: string;
  content_kind?: string;
  year?: number;
  area?: string;
  language?: string;
  genres?: string[];
  actors?: string[];
  poster_url?: string;
  backdrop_url?: string;
  remarks?: string;
  description?: string;
  heat_value?: number;
  score?: string;
  playable?: boolean;
  poster_aspect?: number;
  avatar_url?: string;
  author_id?: string;
  author_token?: string;
}

interface FeedSection {
  id: string;
  type?: string;
  title: string;
  subtitle?: string;
  more?: string;
  cards: CatalogCard[];
}

interface BrowseQuery {
  query?: string;
  kind?: string;
  genre?: string;
  area?: string;
  year?: string;
  sort?: string;
  page?: number;
  limit?: number;
  filters?: Record<string, string>;
}

interface EpisodeItem {
  id: string;
  number: number;
  track?: string;
  key?: string;
  title: string;
  token: string;
}

interface CommentItem {
  id: string;
  author: string;
  avatar?: string;
  text: string;
  time_text?: string;
  like_count?: number;
  reply_count?: number;
  is_author?: boolean;
  author_id?: string;
  author_token?: string;
  reply_has_more?: boolean;
}

interface CommentReplyItem extends CommentItem {
  reply_to?: string;
}

const LANGUAGE_OPTIONS: FilterOption[] = [
  { value: "", label: "全部" },
  { value: "TypeScript", label: "TypeScript" },
  { value: "JavaScript", label: "JavaScript" },
  { value: "Python", label: "Python" },
  { value: "Go", label: "Go" },
  { value: "Rust", label: "Rust" },
  { value: "C++", label: "C++" },
  { value: "C", label: "C" },
  { value: "Java", label: "Java" },
  { value: "R", label: "R" },
  { value: "Shell", label: "Shell" },
  { value: "Swift", label: "Swift" },
  { value: "Kotlin", label: "Kotlin" },
  { value: "Zig", label: "Zig" },
  { value: "Vue", label: "Vue" },
];

const TOPIC_OPTIONS: FilterOption[] = [
  { value: "", label: "全部" },
  { value: "ai", label: "ai" },
  { value: "llm", label: "llm" },
  { value: "agent", label: "agent" },
  { value: "web", label: "web" },
  { value: "cli", label: "cli" },
  { value: "rust", label: "rust" },
  { value: "bioinformatics", label: "bioinformatics" },
  { value: "database", label: "database" },
  { value: "devtools", label: "devtools" },
  { value: "self-hosted", label: "self-hosted" },
  { value: "awesome", label: "awesome" },
];

const POPULAR_SUGGESTIONS: Array<{ label: string; subtitle: string }> = [
  { label: "ai", subtitle: "主题 · 人工智能" },
  { label: "llm", subtitle: "主题 · 大语言模型" },
  { label: "agent", subtitle: "主题 · AI Agent" },
  { label: "claude", subtitle: "关键词 · Claude 生态" },
  { label: "rust", subtitle: "语言/主题 · Rust 生态" },
  { label: "typescript", subtitle: "语言 · TypeScript" },
  { label: "bioinformatics", subtitle: "主题 · 生物信息学" },
  { label: "self-hosted", subtitle: "主题 · 自托管开源工具" },
  { label: "devtools", subtitle: "主题 · 开发者工具" },
  { label: "awesome", subtitle: "主题 · 精选合集" },
];

const CHANNEL_TILES: CatalogCard[] = [
  { id: "trending", title: "趋势榜单", content_kind: "list", remarks: "免配额实时热门仓库" },
  { id: "explore", title: "主题发现", content_kind: "list", remarks: "AI / LLM / Rust / 生信等" },
  { id: "releases", title: "新星仓库", content_kind: "list", remarks: "近期创建的高增长项目" },
  { id: "me", title: "我的 GitHub", content_kind: "list", remarks: "配置 Token 查看星标与仓库" },
];

const ROOT_DOC_PRIORITY = [
  "changelog.md",
  "contributing.md",
  "license",
  "license.md",
  "history.md",
  "changes.md",
];

const PAT_REQUIRED_MSG =
  "此操作需要配置 GitHub Personal Access Token（可在插件设置中填入 PAT，或在登录框粘贴 ghp_/github_pat_ Token）。";

// ---------- Card Mappers ----------

function coverForRepo(
  owner: string,
  repo: string,
  avatarUrl: string,
): { poster_url: string; backdrop_url: string; poster_aspect: number } {
  const prefs = getPrefs();
  const og = openGraphUrl(owner, repo);
  if (prefs.coverStyle === "avatar" && avatarUrl) {
    return { poster_url: avatarUrl, backdrop_url: og, poster_aspect: 1.0 };
  }
  return { poster_url: og, backdrop_url: og, poster_aspect: 2.0 };
}

function periodShortLabel(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("week")) return "本周";
  if (l.includes("month")) return "本月";
  return "今日";
}

function mapTrendingCard(item: TrendingRepo): CatalogCard {
  const avatar = item.built_by[0] || ownerAvatarUrl(item.owner);
  const cover = coverForRepo(item.owner, item.repo, avatar);
  const remarksParts: string[] = [];
  if (item.stars > 0) remarksParts.push(`★ ${formatCount(item.stars)}`);
  if (item.stars_in_period > 0) {
    remarksParts.push(`+${formatCount(item.stars_in_period)} ${periodShortLabel(item.period_label)}`);
  }
  if (item.language) remarksParts.push(item.language);
  return {
    id: item.full_name,
    work_id: item.full_name,
    title: item.full_name,
    content_kind: "article",
    language: item.language || undefined,
    genres: item.language ? [item.language] : undefined,
    actors: [item.owner],
    poster_url: cover.poster_url,
    backdrop_url: cover.backdrop_url,
    poster_aspect: cover.poster_aspect,
    avatar_url: avatar,
    author_id: item.owner,
    author_token: item.owner,
    remarks: remarksParts.join(" · ") || undefined,
    description: item.description || undefined,
    heat_value: item.stars || undefined,
    score: item.stars > 0 ? formatCount(item.stars) : undefined,
    playable: false,
  };
}

function mapRepoCard(item: GhRepo): CatalogCard {
  const owner = item.owner?.login || item.full_name.split("/")[0] || "";
  const repoName = item.name || item.full_name.split("/")[1] || "";
  const avatar = item.owner?.avatar_url || ownerAvatarUrl(owner);
  const cover = coverForRepo(owner, repoName, avatar);
  const stars = item.stargazers_count || 0;
  const pushed = formatDateYmd(item.pushed_at || item.updated_at);
  const license = item.license?.spdx_id && item.license.spdx_id !== "NOASSERTION"
    ? item.license.spdx_id
    : "";
  const remarksParts: string[] = [];
  if (stars > 0) remarksParts.push(`★ ${formatCount(stars)}`);
  if (item.language) remarksParts.push(item.language);
  if (pushed) remarksParts.push(`更新 ${pushed}`);
  const topics = Array.isArray(item.topics) ? item.topics.slice(0, 6) : [];
  return {
    id: item.full_name,
    work_id: item.full_name,
    title: item.full_name,
    content_kind: "article",
    year: parseYear(item.pushed_at || item.created_at),
    area: license || undefined,
    language: item.language || undefined,
    genres: topics.length > 0 ? topics : item.language ? [item.language] : undefined,
    actors: owner ? [owner] : undefined,
    poster_url: cover.poster_url,
    backdrop_url: cover.backdrop_url,
    poster_aspect: cover.poster_aspect,
    avatar_url: avatar,
    author_id: owner || undefined,
    author_token: owner || undefined,
    remarks: remarksParts.join(" · ") || undefined,
    description: (item.description || "").trim() || undefined,
    heat_value: stars || undefined,
    score: stars > 0 ? formatCount(stars) : undefined,
    playable: false,
  };
}

function mapEventCard(ev: GhEvent): CatalogCard | null {
  const fullName = (ev.repo?.name || "").trim();
  const ref = parseRepoRef(fullName);
  if (!ref) return null;
  const avatar = ev.actor?.avatar_url || ownerAvatarUrl(ref.owner);
  const cover = coverForRepo(ref.owner, ref.repo, avatar);
  const actor = ev.actor?.login || ref.owner;
  const eventType = (ev.type || "").replace(/Event$/, "");
  const dateStr = formatDateYmd(ev.created_at);
  const remarks = [actor, eventType, dateStr].filter(Boolean).join(" · ");
  return {
    id: ref.fullName,
    work_id: ref.fullName,
    title: ref.fullName,
    content_kind: "article",
    poster_url: cover.poster_url,
    backdrop_url: cover.backdrop_url,
    poster_aspect: cover.poster_aspect,
    avatar_url: avatar,
    author_id: ref.owner,
    author_token: ref.owner,
    remarks: remarks || undefined,
    description: (ev.payload?.description || "").trim() || undefined,
    playable: false,
  };
}

function detectRootDocs(entries: GhContentEntry[]): GhContentEntry[] {
  const found: GhContentEntry[] = [];
  const byLower: Record<string, GhContentEntry> = {};
  for (const e of entries) {
    if (e && e.type === "file" && e.name) {
      byLower[e.name.toLowerCase()] = e;
    }
  }
  const hasLicense = new Set<string>();
  for (const target of ROOT_DOC_PRIORITY) {
    const entry = byLower[target];
    if (!entry) continue;
    if (target.startsWith("license")) {
      if (hasLicense.has("license")) continue;
      hasLicense.add("license");
    }
    found.push(entry);
    if (found.length >= 4) break;
  }
  return found;
}

function buildEpisodesList(releases: GhRelease[], rootDocs: GhContentEntry[]): EpisodeItem[] {
  const list: EpisodeItem[] = [
    { id: "readme", number: 1, track: "文档", key: "readme", title: "README", token: "readme" },
    { id: "overview", number: 2, track: "文档", key: "overview", title: "概览与统计", token: "overview" },
  ];
  for (const rel of releases.slice(0, 6)) {
    if (!rel || !rel.tag_name) continue;
    const dateStr = formatDateYmd(rel.published_at || rel.created_at);
    const id = `release:${rel.tag_name}`;
    list.push({
      id,
      number: list.length + 1,
      track: "Releases",
      key: id,
      title: dateStr ? `Release ${rel.tag_name} (${dateStr})` : `Release ${rel.tag_name}`,
      token: id,
    });
  }
  for (const doc of rootDocs) {
    const id = `doc:${doc.path}`;
    list.push({
      id,
      number: list.length + 1,
      track: "文档",
      key: id,
      title: doc.name,
      token: id,
    });
  }
  return list;
}

function payloadVal(payload: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    if (payload[k] !== undefined) return String(payload[k]);
  }
  return "";
}

function requireToken(): string {
  const tok = getToken();
  if (!tok) throw new GitHubApiError(401, PAT_REQUIRED_MSG);
  return tok;
}

// ---------- Exported Plugin Hooks ----------

export function channels(): ChannelSpec[] {
  return [
    { id: "home", title: "首页", kind: "shelves" },
    {
      id: "trending",
      title: "趋势",
      kind: "grid",
      filters: [
        {
          key: "since",
          label: "周期",
          options: [
            { value: "daily", label: "今日" },
            { value: "weekly", label: "本周" },
            { value: "monthly", label: "本月" },
          ],
        },
        { key: "language", label: "语言", options: LANGUAGE_OPTIONS },
      ],
    },
    {
      id: "explore",
      title: "发现",
      kind: "grid",
      filters: [
        { key: "topic", label: "主题", options: TOPIC_OPTIONS },
        { key: "language", label: "语言", options: LANGUAGE_OPTIONS },
        {
          key: "sort",
          label: "排序",
          options: [
            { value: "stars", label: "最热" },
            { value: "updated", label: "最新更新" },
            { value: "forks", label: "最多 Fork" },
            { value: "help-wanted-issues", label: "活跃求助" },
          ],
        },
      ],
    },
    {
      id: "releases",
      title: "新星",
      kind: "grid",
      filters: [
        {
          key: "since",
          label: "创建于",
          options: [
            { value: "7", label: "近7天" },
            { value: "30", label: "近30天" },
            { value: "90", label: "近90天" },
          ],
        },
        { key: "language", label: "语言", options: LANGUAGE_OPTIONS },
      ],
    },
    {
      id: "me",
      title: "我的",
      kind: "grid",
      filters: [
        {
          key: "tab",
          label: "栏目",
          options: [
            { value: "starred", label: "我的星标" },
            { value: "repos", label: "我的仓库" },
            { value: "watching", label: "正在关注" },
            { value: "received", label: "动态推荐" },
          ],
        },
      ],
    },
  ];
}

export async function homeFeed(cursor: string) {
  const cur = (cursor || "").trim();
  const prefs = getPrefs();

  if (cur === "page2") {
    const specs = [
      { id: "ts_weekly", title: "TypeScript 本周热门", lang: "TypeScript", since: "weekly" },
      { id: "rust_weekly", title: "Rust 本周热门", lang: "Rust", since: "weekly" },
      { id: "go_weekly", title: "Go 本周热门", lang: "Go", since: "weekly" },
    ];
    const settled = await Promise.allSettled(specs.map((s) => fetchTrending(s.lang, s.since)));
    const sections: FeedSection[] = [];
    for (let i = 0; i < specs.length; i++) {
      const r = settled[i];
      if (r.status === "fulfilled" && r.value.length > 0) {
        sections.push({
          id: specs[i].id,
          type: "grid",
          title: specs[i].title,
          more: "trending",
          cards: r.value.slice(0, 8).map(mapTrendingCard),
        });
      }
    }
    return { sections, next_cursor: "page3", has_more: true };
  }

  if (cur === "page3") {
    const specs = [
      { id: "js_weekly", title: "JavaScript 本周热门", lang: "JavaScript", since: "weekly" },
      { id: "cpp_weekly", title: "C++ 本周热门", lang: "C++", since: "weekly" },
      { id: "java_weekly", title: "Java 本周热门", lang: "Java", since: "weekly" },
    ];
    const settled = await Promise.allSettled(specs.map((s) => fetchTrending(s.lang, s.since)));
    const sections: FeedSection[] = [];
    for (let i = 0; i < specs.length; i++) {
      const r = settled[i];
      if (r.status === "fulfilled" && r.value.length > 0) {
        sections.push({
          id: specs[i].id,
          type: "grid",
          title: specs[i].title,
          more: "trending",
          cards: r.value.slice(0, 8).map(mapTrendingCard),
        });
      }
    }
    return { sections, next_cursor: "", has_more: false };
  }

  const thirdLang = prefs.defaultLang || "Python";
  const specs = [
    {
      id: "trending_daily",
      title: "今日趋势",
      subtitle: "免 API 配额实时榜单",
      lang: "",
      since: "daily",
      limit: 10,
    },
    {
      id: "trending_weekly",
      title: "本周热门",
      subtitle: "近 7 天星标增长最快",
      lang: "",
      since: "weekly",
      limit: 10,
    },
    {
      id: "trending_lang",
      title: `${thirdLang} 本周热门`,
      subtitle: prefs.defaultLang ? "根据你的默认语言偏好推荐" : "精选语言趋势",
      lang: thirdLang,
      since: "weekly",
      limit: 10,
    },
  ];
  const settled = await Promise.allSettled(specs.map((s) => fetchTrending(s.lang, s.since)));
  const sections: FeedSection[] = [];
  for (let i = 0; i < specs.length; i++) {
    const r = settled[i];
    if (r.status === "fulfilled" && r.value.length > 0) {
      sections.push({
        id: specs[i].id,
        type: "grid",
        title: specs[i].title,
        subtitle: specs[i].subtitle,
        more: "trending",
        cards: r.value.slice(0, specs[i].limit).map(mapTrendingCard),
      });
    }
  }
  if (sections.length === 0) {
    const firstErr = settled.find((s) => s.status === "rejected");
    if (firstErr && firstErr.status === "rejected") throw firstErr.reason;
  }
  sections.push({
    id: "channels",
    type: "tiles",
    title: "频道导航",
    cards: CHANNEL_TILES,
  });
  return { sections, next_cursor: "page2", has_more: true };
}

export async function browseCatalog(q: BrowseQuery) {
  const page = Math.max(1, Math.trunc(q?.page || 1));
  const limit = Math.max(1, Math.min(50, Math.trunc(q?.limit || 20)));
  const filters = q?.filters || {};
  const queryText = (q?.query || "").trim();

  // Direct GitHub repo URL or owner/repo pasted into search
  if (queryText) {
    const direct = parseRepoRef(queryText);
    if (direct) {
      const repo = await fetchRepo(direct.owner, direct.repo);
      return { cards: [mapRepoCard(repo)], page: 1, has_more: false };
    }

    const parts: string[] = [queryText];
    const lang = (filters.language || "").trim();
    if (lang) parts.push(`language:"${lang}"`);
    const pushedDays = parseInt((filters.pushed || "").trim(), 10);
    if (Number.isFinite(pushedDays) && pushedDays > 0) {
      parts.push(`pushed:>${daysAgoYmd(pushedDays)}`);
    }
    const sort = (filters.sort || q?.sort || "").trim();
    const res = await searchRepositories(parts.join(" "), {
      sort: sort === "stars" || sort === "updated" || sort === "forks" ? sort : "",
      perPage: limit,
      page,
    });
    const items = Array.isArray(res.items) ? res.items : [];
    const total = Number(res.total_count || 0);
    return {
      cards: items.map(mapRepoCard),
      page,
      has_more: items.length >= limit && page * limit < Math.min(total, 1000),
    };
  }

  const channel = (filters.list || filters.channel || q?.kind || filters.kind || "trending")
    .trim()
    .toLowerCase();

  if (channel === "trending" || channel === "home") {
    const since = (filters.since || "daily").trim();
    const language = (filters.language || "").trim();
    const all = await fetchTrending(language, since);
    const start = (page - 1) * limit;
    const slice = all.slice(start, start + limit);
    return {
      cards: slice.map(mapTrendingCard),
      page,
      has_more: start + slice.length < all.length,
    };
  }

  if (channel === "explore") {
    const topic = (filters.topic || "").trim();
    const language = (filters.language || "").trim();
    const sortRaw = (filters.sort || q?.sort || "stars").trim();
    const sort =
      sortRaw === "updated" || sortRaw === "forks" || sortRaw === "help-wanted-issues"
        ? sortRaw
        : "stars";
    const parts: string[] = [];
    parts.push(topic ? `topic:${topic}` : "stars:>500");
    if (language) parts.push(`language:"${language}"`);
    const res = await searchRepositories(parts.join(" "), { sort, perPage: limit, page });
    const items = Array.isArray(res.items) ? res.items : [];
    const total = Number(res.total_count || 0);
    return {
      cards: items.map(mapRepoCard),
      page,
      has_more: items.length >= limit && page * limit < Math.min(total, 1000),
    };
  }

  if (channel === "releases") {
    const days = parseInt((filters.since || "30").trim(), 10) || 30;
    const language = (filters.language || "").trim();
    const parts: string[] = [`created:>${daysAgoYmd(days)}`];
    if (language) parts.push(`language:"${language}"`);
    const res = await searchRepositories(parts.join(" "), { sort: "stars", perPage: limit, page });
    const items = Array.isArray(res.items) ? res.items : [];
    const total = Number(res.total_count || 0);
    return {
      cards: items.map(mapRepoCard),
      page,
      has_more: items.length >= limit && page * limit < Math.min(total, 1000),
    };
  }

  if (channel === "me") {
    requireToken();
    const tab = (filters.tab || "starred").trim().toLowerCase();
    const qs = buildQueryString({ per_page: limit, page });
    if (tab === "received") {
      const me = await fetchAuthUser(false);
      if (!me?.login) throw new GitHubApiError(401, PAT_REQUIRED_MSG);
      const events = await ghApi<GhEvent[]>(
        `/users/${encodeURIComponent(me.login)}/received_events?${qs}`,
      );
      const list = Array.isArray(events) ? events : [];
      const seen: Record<string, boolean> = {};
      const cards: CatalogCard[] = [];
      for (const ev of list) {
        const card = mapEventCard(ev);
        if (card && !seen[card.id]) {
          seen[card.id] = true;
          cards.push(card);
        }
      }
      return { cards, page, has_more: list.length >= limit && page < 10 };
    }
    let path = `/user/starred?sort=updated&${qs}`;
    if (tab === "repos") {
      path = `/user/repos?sort=pushed&affiliation=owner,collaborator,organization_member&${qs}`;
    } else if (tab === "watching") {
      path = `/user/subscriptions?${qs}`;
    }
    const items = await ghApi<GhRepo[]>(path);
    const list = Array.isArray(items) ? items : [];
    return {
      cards: list.map(mapRepoCard),
      page,
      has_more: list.length >= limit,
    };
  }

  // Fallback for "user:<login>" navigation from creator profiles
  if (channel.startsWith("user:")) {
    const login = channel.slice(5).trim();
    if (!login) return { cards: [], page, has_more: false };
    const qs = buildQueryString({ sort: "pushed", per_page: limit, page });
    const items = await ghApi<GhRepo[]>(`/users/${encodeURIComponent(login)}/repos?${qs}`);
    const list = Array.isArray(items) ? items : [];
    return {
      cards: list.map(mapRepoCard),
      page,
      has_more: list.length >= limit,
    };
  }

  return { cards: [], page, has_more: false };
}

export async function suggest(prefix: string) {
  const term = (prefix || "").trim();
  if (!term) {
    return POPULAR_SUGGESTIONS.map((s) => ({
      label: s.label,
      subtitle: s.subtitle,
      playable: false,
    }));
  }

  const out: Array<{ label: string; subtitle?: string; variant_id?: string; playable: boolean }> = [];
  const direct = parseRepoRef(term);
  if (direct) {
    out.push({
      label: direct.fullName,
      subtitle: "直接打开仓库",
      variant_id: direct.fullName,
      playable: false,
    });
  }

  try {
    const res = await searchRepositories(term, { sort: "stars", perPage: 8, page: 1 });
    const items = Array.isArray(res.items) ? res.items : [];
    for (const r of items) {
      if (direct && r.full_name.toLowerCase() === direct.fullName.toLowerCase()) continue;
      const parts: string[] = [];
      if ((r.stargazers_count || 0) > 0) parts.push(`★ ${formatCount(r.stargazers_count)}`);
      if (r.language) parts.push(r.language);
      if (r.description) parts.push(r.description.trim().slice(0, 60));
      out.push({
        label: r.full_name,
        subtitle: parts.join(" · ") || undefined,
        variant_id: r.full_name,
        playable: false,
      });
      if (out.length >= 8) break;
    }
  } catch {
    // keep direct suggestion if search hits rate limit
  }
  return out;
}

export async function detail(variantId: string) {
  const ref = parseRepoRef(variantId);
  if (!ref) {
    throw new Error(`无效的 GitHub 仓库标识：${variantId}`);
  }

  const repo = await fetchRepo(ref.owner, ref.repo);
  const [relRes, contentsRes, starredRes, followingRes] = await Promise.allSettled([
    fetchReleases(ref.owner, ref.repo, 6),
    fetchRootContents(ref.owner, ref.repo),
    getToken() ? checkIsStarred(ref.owner, ref.repo) : Promise.resolve(false),
    getToken() ? checkIsFollowing(ref.owner) : Promise.resolve(false),
  ]);

  const releases = relRes.status === "fulfilled" ? relRes.value : [];
  const rootDocs = contentsRes.status === "fulfilled" ? detectRootDocs(contentsRes.value) : [];
  const eps = buildEpisodesList(releases, rootDocs);
  const card = mapRepoCard(repo);
  const prefs = getPrefs();

  const license = repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION"
    ? repo.license.spdx_id
    : repo.license?.name || "";
  const progParts: string[] = [];
  if ((repo.stargazers_count || 0) > 0) progParts.push(`★ ${formatCount(repo.stargazers_count)}`);
  if ((repo.forks_count || 0) > 0) progParts.push(`${formatCount(repo.forks_count)} Forks`);
  if (license) progParts.push(license);
  progParts.push(`${eps.length} 章可阅读`);

  const hasToken = Boolean(getToken());
  const social: Record<string, unknown> = {
    author_id: repo.owner.login,
    author_name: repo.owner.login,
    author_avatar: repo.owner.avatar_url || ownerAvatarUrl(repo.owner.login),
    author_token: repo.owner.login,
    time_text: formatDateYmd(repo.pushed_at || repo.updated_at) || undefined,
    tags: Array.isArray(repo.topics) && repo.topics.length > 0 ? repo.topics.slice(0, 8) : undefined,
    likes: repo.stargazers_count || 0,
    collects: repo.subscribers_count || repo.watchers_count || undefined,
    comments: repo.open_issues_count || 0,
  };
  if (hasToken && starredRes.status === "fulfilled") social.liked = starredRes.value;
  if (hasToken && followingRes.status === "fulfilled") social.following = followingRes.value;

  return {
    card,
    images: prefs.coverStyle === "opengraph" ? [{ url: openGraphUrl(ref.owner, ref.repo) }] : undefined,
    description: (repo.description || "").trim() || `${repo.full_name} · GitHub 开源仓库`,
    current_episode_count: eps.length,
    total_episode_count: eps.length,
    episode_progress_text: progParts.join(" · "),
    social,
  };
}

export async function allEpisodes(variantId: string): Promise<EpisodeItem[]> {
  const ref = parseRepoRef(variantId);
  if (!ref) return [];
  const [relRes, contentsRes] = await Promise.allSettled([
    fetchReleases(ref.owner, ref.repo, 6),
    fetchRootContents(ref.owner, ref.repo),
  ]);
  const releases = relRes.status === "fulfilled" ? relRes.value : [];
  const rootDocs = contentsRes.status === "fulfilled" ? detectRootDocs(contentsRes.value) : [];
  return buildEpisodesList(releases, rootDocs);
}

export async function episodes(variantId: string, offset: number, limit: number) {
  const all = await allEpisodes(variantId);
  const start = Math.max(0, Math.trunc(offset || 0));
  const size = Math.max(1, Math.trunc(limit || 50));
  const slice = all.slice(start, start + size);
  return {
    episodes: slice,
    offset: start,
    limit: size,
    total_count: all.length,
    has_more: start + slice.length < all.length,
  };
}

function buildOverviewChapter(
  repo: GhRepo,
  languages: Record<string, number>,
): { title: string; paragraphs: string[]; images: ChapterImage[] } {
  const paragraphs: string[] = [];
  const images: ChapterImage[] = [];

  images.push({ index: paragraphs.length, url: openGraphUrl(repo.owner.login, repo.name) });
  paragraphs.push("");

  paragraphs.push(`【${repo.full_name}】`);
  if (repo.description) paragraphs.push(repo.description.trim());
  paragraphs.push("────────");

  paragraphs.push("◆ 仓库统计");
  paragraphs.push(`• Stars: ${repo.stargazers_count ?? 0} (${formatCount(repo.stargazers_count)})`);
  paragraphs.push(`• Forks: ${repo.forks_count ?? 0} (${formatCount(repo.forks_count)})`);
  paragraphs.push(`• Watchers: ${repo.subscribers_count ?? repo.watchers_count ?? 0}`);
  paragraphs.push(`• Open Issues: ${repo.open_issues_count ?? 0}`);
  if (repo.archived) paragraphs.push("• 状态: 已归档 (Archived)");

  paragraphs.push("◆ 基本信息");
  if (repo.language) paragraphs.push(`• 主语言: ${repo.language}`);
  const license = repo.license?.name || repo.license?.spdx_id || "";
  if (license && license !== "NOASSERTION") paragraphs.push(`• 协议: ${license}`);
  paragraphs.push(`• 默认分支: ${repo.default_branch || "main"}`);
  if (repo.created_at) paragraphs.push(`• 创建时间: ${formatDateYmd(repo.created_at)}`);
  if (repo.pushed_at) paragraphs.push(`• 最近推送: ${formatDateYmd(repo.pushed_at)}`);
  if (repo.homepage) paragraphs.push(`• 主页: ${repo.homepage}`);
  if (Array.isArray(repo.topics) && repo.topics.length > 0) {
    paragraphs.push(`• 主题标签: ${repo.topics.join(", ")}`);
  }

  const langEntries = Object.entries(languages).filter(([, bytes]) => bytes > 0);
  if (langEntries.length > 0) {
    langEntries.sort((a, b) => b[1] - a[1]);
    const totalBytes = langEntries.reduce((sum, [, b]) => sum + b, 0);
    paragraphs.push("◆ 语言构成");
    for (const [name, bytes] of langEntries.slice(0, 10)) {
      const pct = totalBytes > 0 ? ((bytes / totalBytes) * 100).toFixed(1) : "0.0";
      paragraphs.push(`• ${name}: ${pct}%`);
    }
  }

  paragraphs.push("◆ 访问与克隆");
  paragraphs.push(`• Web: ${repo.html_url || `${SITE_ORIGIN}/${repo.full_name}`}`);
  paragraphs.push(`• Clone: ${repo.clone_url || `${SITE_ORIGIN}/${repo.full_name}.git`}`);

  return { title: "概览与统计", paragraphs, images };
}

export async function readChapter(bookId: string, itemId: string) {
  const ref = parseRepoRef(bookId);
  if (!ref) {
    throw new Error(`无效的 GitHub 仓库标识：${bookId}`);
  }

  const targetId = (itemId || "readme").trim() || "readme";
  const [epsRes, repoRes] = await Promise.allSettled([
    allEpisodes(ref.fullName),
    fetchRepo(ref.owner, ref.repo),
  ]);
  const eps = epsRes.status === "fulfilled" ? epsRes.value : [];
  const repo = repoRes.status === "fulfilled" ? repoRes.value : null;
  const branch = repo?.default_branch || "HEAD";
  const idx = Math.max(0, eps.findIndex((e) => e.id === targetId || e.token === targetId));
  const prevId = idx > 0 ? eps[idx - 1]?.id : undefined;
  const nextId = idx >= 0 && idx + 1 < eps.length ? eps[idx + 1]?.id : undefined;
  const total = eps.length || 1;

  if (targetId === "overview") {
    const actualRepo = repo || (await fetchRepo(ref.owner, ref.repo));
    const langs = await fetchLanguages(ref.owner, ref.repo).catch(() => ({} as Record<string, number>));
    const built = buildOverviewChapter(actualRepo, langs);
    return {
      book_id: ref.fullName,
      item_id: "overview",
      title: built.title,
      paragraphs: built.paragraphs,
      images: built.images.length > 0 ? built.images : undefined,
      prev_id: prevId,
      next_id: nextId,
      index: idx,
      total,
    };
  }

  if (targetId.startsWith("release:")) {
    const tag = targetId.slice("release:".length);
    let release: GhRelease | null = null;
    try {
      const list = await fetchReleases(ref.owner, ref.repo, 6);
      release = list.find((r) => r.tag_name === tag) || null;
    } catch {
      release = null;
    }
    if (!release) {
      release = await fetchReleaseByTag(ref.owner, ref.repo, tag);
    }
    const paragraphs: string[] = [];
    const relTitle = release.name?.trim() || release.tag_name;
    paragraphs.push(`【${relTitle}】`);
    const metaParts: string[] = [`Tag: ${release.tag_name}`];
    if (release.prerelease) metaParts.push("Pre-release");
    const dateStr = formatDateYmd(release.published_at || release.created_at);
    if (dateStr) metaParts.push(dateStr);
    if (release.author?.login) metaParts.push(`by @${release.author.login}`);
    paragraphs.push(metaParts.join(" · "));
    paragraphs.push("────────");

    const parsed = markdownToChapter(release.body || "", {
      owner: ref.owner,
      repo: ref.repo,
      branch,
    });
    const shift = paragraphs.length;
    const images: ChapterImage[] = parsed.images.map((im) => ({ ...im, index: im.index + shift }));
    if (parsed.paragraphs.length > 0) {
      for (const p of parsed.paragraphs) paragraphs.push(p);
    } else {
      paragraphs.push("（该版本无发行说明）");
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    if (assets.length > 0) {
      paragraphs.push("────────");
      paragraphs.push("◆ 下载资产");
      for (const a of assets.slice(0, 20)) {
        const sizeStr = formatBytes(a.size);
        paragraphs.push(`• ${a.name}${sizeStr ? ` (${sizeStr})` : ""}`);
      }
    }

    return {
      book_id: ref.fullName,
      item_id: targetId,
      title: `Release ${release.tag_name}`,
      paragraphs,
      images: images.length > 0 ? images : undefined,
      prev_id: prevId,
      next_id: nextId,
      index: idx,
      total,
    };
  }

  if (targetId.startsWith("doc:")) {
    const docPath = targetId.slice("doc:".length);
    const raw = await fetchDocRaw(ref.owner, ref.repo, branch, docPath);
    const isPlainLicense = /^license(?:\.txt)?$/i.test(docPath.split("/").pop() || "");
    if (isPlainLicense) {
      const lines = raw.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trimEnd());
      const paragraphs = lines.filter((l, i) => l.trim() !== "" || (i > 0 && lines[i - 1].trim() !== ""));
      return {
        book_id: ref.fullName,
        item_id: targetId,
        title: docPath,
        paragraphs: paragraphs.length > 0 ? paragraphs.slice(0, 600) : ["（文件内容为空）"],
        prev_id: prevId,
        next_id: nextId,
        index: idx,
        total,
      };
    }
    const parsed = markdownToChapter(raw, { owner: ref.owner, repo: ref.repo, branch });
    return {
      book_id: ref.fullName,
      item_id: targetId,
      title: docPath,
      paragraphs: parsed.paragraphs.length > 0 ? parsed.paragraphs : ["（文件内容为空）"],
      images: parsed.images.length > 0 ? parsed.images : undefined,
      prev_id: prevId,
      next_id: nextId,
      index: idx,
      total,
    };
  }

  // Default: README
  let notice: string | undefined;
  let md = "";
  try {
    md = await fetchReadmeRaw(ref.owner, ref.repo, branch);
  } catch (e) {
    if (e instanceof GitHubApiError && e.status === 404) {
      notice = "该仓库暂无 README 文件";
    } else {
      throw e;
    }
  }
  const parsed = markdownToChapter(md, { owner: ref.owner, repo: ref.repo, branch });
  const paragraphs = parsed.paragraphs.length > 0
    ? parsed.paragraphs
    : [repo?.description?.trim() || "（该仓库暂无 README 内容）"];
  return {
    book_id: ref.fullName,
    item_id: "readme",
    title: "README",
    paragraphs,
    images: parsed.images.length > 0 ? parsed.images : undefined,
    prev_id: prevId,
    next_id: nextId,
    index: idx,
    total,
    notice,
  };
}

export async function comments(
  workId: string,
  cursor: string,
  rootCommentId: string,
  replyCursor: string,
) {
  const ref = parseRepoRef(workId);
  if (!ref) {
    throw new Error(`无效的 GitHub 仓库标识：${workId}`);
  }
  const perPage = 20;

  if ((rootCommentId || "").trim()) {
    const issueNum = parseInt(rootCommentId.trim(), 10);
    if (!Number.isFinite(issueNum) || issueNum <= 0) {
      return { comments: [], root_id: rootCommentId, replies: [], reply_cursor: "", reply_has_more: false };
    }
    const page = Math.max(1, parseInt((replyCursor || "1").trim(), 10) || 1);
    const list = await fetchIssueComments(ref.owner, ref.repo, issueNum, page, perPage);
    const replies: CommentReplyItem[] = list.map((c) => {
      const login = c.user?.login || "unknown";
      return {
        id: String(c.id),
        author: login,
        avatar: c.user?.avatar_url || ownerAvatarUrl(login),
        text: (c.body || "").trim().slice(0, 1200) || "（空评论）",
        time_text: formatDateYmd(c.created_at) || undefined,
        like_count: c.reactions?.total_count || undefined,
        is_author: login.toLowerCase() === ref.owner.toLowerCase() || undefined,
        author_id: login,
        author_token: login,
      };
    });
    const hasMore = list.length >= perPage;
    return {
      comments: [],
      root_id: String(issueNum),
      replies,
      reply_cursor: hasMore ? String(page + 1) : "",
      reply_has_more: hasMore,
    };
  }

  const page = Math.max(1, parseInt((cursor || "1").trim(), 10) || 1);
  const rawList = await fetchIssues(ref.owner, ref.repo, page, perPage);
  const items: CommentItem[] = [];
  for (const issue of rawList) {
    // GitHub /issues includes PRs; skip them.
    if (issue.pull_request) continue;
    const login = issue.user?.login || "unknown";
    const stateTag = issue.state === "closed" ? "CLOSED" : "OPEN";
    const snippet = (issue.body || "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 320);
    const text = snippet
      ? `[#${issue.number} ${stateTag}] ${issue.title}\n\n${snippet}`
      : `[#${issue.number} ${stateTag}] ${issue.title}`;
    const replyCount = issue.comments || 0;
    items.push({
      id: String(issue.number),
      author: login,
      avatar: issue.user?.avatar_url || ownerAvatarUrl(login),
      text,
      time_text: formatDateYmd(issue.updated_at || issue.created_at) || undefined,
      like_count: issue.reactions?.total_count || undefined,
      reply_count: replyCount || undefined,
      is_author: login.toLowerCase() === ref.owner.toLowerCase() || undefined,
      author_id: login,
      author_token: login,
      reply_has_more: replyCount > 0 || undefined,
    });
  }
  const hasMore = rawList.length >= perPage;
  return {
    comments: items,
    cursor: hasMore ? String(page + 1) : "",
    has_more: hasMore,
  };
}

export async function interact(workId: string, action: string, on: boolean): Promise<void> {
  requireToken();
  const act = (action || "").trim().toLowerCase();
  const method = on ? "PUT" : "DELETE";

  if (act === "follow") {
    const ref = parseRepoRef(workId);
    const login = ref ? ref.owner : workId.replace(/^user:/i, "").trim();
    if (!login) throw new Error("未找到要关注的开发者标识");
    await ghApi<null>(`/user/following/${encodeURIComponent(login)}`, { method, withAuth: true });
    return;
  }

  if (act === "like" || act === "collect") {
    const ref = parseRepoRef(workId);
    if (!ref) throw new Error(`无效的 GitHub 仓库标识：${workId}`);
    await ghApi<null>(
      `/user/starred/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`,
      { method, withAuth: true },
    );
    return;
  }

  throw new Error(`MyGitHub 暂不支持该互动操作：${action}`);
}

export async function userProfile(userId: string) {
  const raw = (userId || "").trim();
  const login = raw.startsWith("user:") ? raw.slice(5).trim() : raw;
  if (!login) throw new Error("缺少 GitHub 用户名");
  const u = await fetchUser(login);
  const descParts: string[] = [];
  if (u.bio?.trim()) descParts.push(u.bio.trim());
  if (u.company?.trim()) descParts.push(u.company.trim());
  if (u.blog?.trim()) descParts.push(u.blog.trim());
  if (typeof u.public_repos === "number" && u.public_repos > 0) {
    descParts.push(`${u.public_repos} 个公开仓库`);
  }
  return {
    id: u.login,
    name: (u.name || "").trim() || u.login,
    avatar: u.avatar_url || ownerAvatarUrl(u.login),
    red_id: `@${u.login}`,
    location: (u.location || "").trim() || undefined,
    desc: descParts.join(" · ") || undefined,
    follows: u.following || 0,
    fans: u.followers || 0,
    following: getToken() ? await checkIsFollowing(u.login) : undefined,
  };
}

export async function authStatus() {
  const token = getToken();
  const rl = getRateLimit();
  const quotaFields = rl
    ? { quota_max: rl.limit, quota_used: Math.max(0, rl.limit - rl.remaining) }
    : {};

  if (!token) {
    return { signed_in: false, is_guest: true, ...quotaFields };
  }

  try {
    const user = await fetchAuthUser(false);
    const updatedRl = getRateLimit() || rl;
    const finalQuota = updatedRl
      ? { quota_max: updatedRl.limit, quota_used: Math.max(0, updatedRl.limit - updatedRl.remaining) }
      : {};
    if (!user) {
      return { signed_in: false, is_guest: true, ...finalQuota };
    }
    return {
      signed_in: true,
      is_guest: false,
      user_id: user.login,
      nickname: (user.name || "").trim() || user.login,
      avatar: user.avatar_url || ownerAvatarUrl(user.login),
      ...finalQuota,
    };
  } catch {
    return { signed_in: false, is_guest: true, ...quotaFields };
  }
}

export async function importCookie(raw: string): Promise<void> {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    throw new Error("请输入 GitHub Personal Access Token 或 Cookie");
  }
  if (isLikelyGitHubToken(trimmed)) {
    setToken(trimmed);
    const user = await fetchAuthUser(true);
    if (!user) {
      setToken(null);
      throw new Error("GitHub Token 验证失败，请检查 Token 权限与有效期");
    }
    return;
  }
  if (typeof host.importCookie === "function") {
    host.importCookie(trimmed, SITE_ORIGIN + "/");
  }
}

export async function logout(): Promise<void> {
  setToken(null);
  if (typeof host.clearCookies === "function") {
    host.clearCookies();
  }
}

export function settingsSchema() {
  const prefs = getPrefs();
  const hasToken = Boolean(getToken());
  const rl = getRateLimit();
  const quotaNote = rl ? `（API 剩余配额 ${rl.remaining}/${rl.limit}）` : "";
  const status = hasToken
    ? `已配置 GitHub Token${quotaNote}`
    : `游客模式（趋势免配额，REST API 限 60 次/小时）${quotaNote}`;

  return {
    title: "MyGitHub 设置",
    status,
    status_tone: hasToken ? "ok" : "info",
    sections: [
      {
        id: "account",
        title: "GitHub 账号与 Token",
        description: "填入 Personal Access Token 可将 API 配额提升至 5,000 次/小时，并解锁「我的」与 Star/关注操作。",
        fields: [
          {
            key: "github_token",
            kind: "password",
            label: "Personal Access Token (PAT)",
            placeholder: "粘贴 ghp_... 或 github_pat_...",
            value: "",
            has_secret: hasToken,
            badge: hasToken ? "已配置" : "",
            action_id: "save_token",
          },
          ...(hasToken
            ? [
                {
                  key: "logout_btn",
                  kind: "button",
                  label: "清除 Token 与会话",
                  description: "移除已保存的 GitHub Token 并清理 Cookie 与缓存",
                  action_id: "logout",
                  button_label: "退出并清除 Token",
                },
              ]
            : []),
        ],
      },
      {
        id: "display",
        title: "显示偏好与缓存",
        fields: [
          {
            key: "cover_style",
            kind: "select",
            label: "卡片封面样式",
            value: prefs.coverStyle,
            action_id: "set_cover_style",
            options: [
              { value: "opengraph", label: "OpenGraph 仓库预览图 (2:1)" },
              { value: "avatar", label: "作者头像 (1:1)" },
            ],
          },
          {
            key: "default_lang",
            kind: "select",
            label: "首页默认语言货架",
            value: prefs.defaultLang,
            action_id: "set_default_lang",
            options: LANGUAGE_OPTIONS.map((o) =>
              o.value === "" ? { value: "", label: "默认 (Python)" } : o,
            ),
          },
          {
            key: "clear_cache",
            kind: "button",
            label: "清空缓存",
            description: "立即刷新趋势榜、仓库信息、README 与 Issues 缓存",
            action_id: "clear_cache",
            button_label: "立即清空缓存",
          },
        ],
      },
    ],
  };
}

export async function callAction(actionId: string, payload?: Record<string, string>) {
  const act = (actionId || "").trim();
  const data = payload || {};

  if (act === "save_token") {
    const raw = payloadVal(data, "value", "github_token", "token").trim();
    if (!raw) throw new Error("请输入 GitHub Personal Access Token");
    setToken(raw);
    try {
      const user = await fetchAuthUser(true);
      if (!user) {
        setToken(null);
        throw new Error("GitHub Token 验证失败");
      }
      return {
        message: `已验证并保存 Token：@${user.login}`,
        reload: true,
        schema: settingsSchema(),
      };
    } catch (e) {
      setToken(null);
      throw e;
    }
  }

  if (act === "logout") {
    await logout();
    return { message: "已清除 GitHub Token 与登录态", reload: true, schema: settingsSchema() };
  }

  if (act === "set_cover_style") {
    const raw = payloadVal(data, "value", "cover_style").trim();
    const prefs = getPrefs();
    prefs.coverStyle = (raw === "avatar" ? "avatar" : "opengraph") as CoverStyle;
    setPrefs(prefs);
    return { message: "已更新卡片封面样式", reload: true, schema: settingsSchema() };
  }

  if (act === "set_default_lang") {
    const raw = payloadVal(data, "value", "default_lang").trim();
    const prefs = getPrefs();
    prefs.defaultLang = raw;
    setPrefs(prefs);
    return {
      message: raw ? `首页默认语言已设为 ${raw}` : "首页默认语言已恢复为 Python",
      reload: true,
      schema: settingsSchema(),
    };
  }

  if (act === "clear_cache") {
    clearAllCache();
    return { message: "已清空 MyGitHub 缓存", reload: false, schema: settingsSchema() };
  }

  throw new Error(`未知操作：${act}`);
}

export { markdownToChapter, parseTrendingHtml, parseRepoRef };
