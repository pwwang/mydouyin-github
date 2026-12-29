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
  prepareChapterMarkdown,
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
import { getLang, LANG_OPTIONS, setLang, t } from "./i18n.ts";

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

const LANG_NAMES = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Go",
  "Rust",
  "C++",
  "C",
  "Java",
  "R",
  "Shell",
  "Swift",
  "Kotlin",
  "Zig",
  "Vue",
];

const PUBLIC_CHANNELS = ["home", "hot", "column", "video"] as const;
const HOME_LANGS = ["python", "rust", "typescript", "javascript", "go", "java", "cpp"];
const HOT_PERIODS = ["daily", "weekly", "monthly"];
const EXPLORE_TOPICS = [
  "ai",
  "llm",
  "agent",
  "claude",
  "web",
  "cli",
  "rust",
  "typescript",
  "python",
  "go",
  "bioinformatics",
  "database",
  "devtools",
  "self-hosted",
  "awesome",
  "machine-learning",
];
const RISING_DAYS = [7, 30, 90];

const ROOT_DOC_PRIORITY = [
  "changelog.md",
  "contributing.md",
  "license",
  "license.md",
  "history.md",
  "changes.md",
];

function languageOptions(): FilterOption[] {
  return [
    { value: "", label: t("filterAll") },
    ...LANG_NAMES.map((name) => ({ value: name, label: name })),
  ];
}

function popularSuggestions(): Array<{ label: string; subtitle: string }> {
  return [
    { label: "ai", subtitle: t("sugAi") },
    { label: "llm", subtitle: t("sugLlm") },
    { label: "agent", subtitle: t("sugAgent") },
    { label: "claude", subtitle: t("sugClaude") },
    { label: "rust", subtitle: t("sugRust") },
    { label: "typescript", subtitle: t("sugTypescript") },
    { label: "bioinformatics", subtitle: t("sugBioinformatics") },
    { label: "self-hosted", subtitle: t("sugSelfHosted") },
    { label: "devtools", subtitle: t("sugDevtools") },
    { label: "awesome", subtitle: t("sugAwesome") },
  ];
}

function channelTiles(): CatalogCard[] {
  return [
    { id: "hot", title: t("tileHotTitle"), content_kind: "list", remarks: t("tileHotRemarks") },
    { id: "column", title: t("tileColumnTitle"), content_kind: "list", remarks: t("tileColumnRemarks") },
    { id: "video", title: t("tileVideoTitle"), content_kind: "list", remarks: t("tileVideoRemarks") },
    { id: "me", title: t("tileMeTitle"), content_kind: "list", remarks: t("tileMeRemarks") },
  ];
}

// ---------- Deterministic Seed Shuffle & Guest Fallback Cache ----------

function readSeed(key: string): number {
  const n = parseInt(host.kvGet(key) || "0", 10);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function nextChannelSeed(chan: string, page: number): number {
  const counterKey = `gh_seed:${chan}`;
  const curKey = `gh_cur_seed:${chan}`;
  if (page === 1) {
    const next = readSeed(counterKey) + 1;
    host.kvSet(counterKey, String(next));
    host.kvSet(curKey, String(next));
    return next;
  }
  const cur = readSeed(curKey);
  if (cur > 0) return cur;
  const fallback = readSeed(counterKey) || 1;
  host.kvSet(curKey, String(fallback));
  return fallback;
}

function bumpAllSeeds(): void {
  for (const ch of PUBLIC_CHANNELS) {
    const next = readSeed(`gh_seed:${ch}`) + 1;
    host.kvSet(`gh_seed:${ch}`, String(next));
    host.kvSet(`gh_cur_seed:${ch}`, String(next));
  }
}

function shuffleWithSeed<T>(items: T[], seed: number): T[] {
  const arr = items.slice();
  let state = (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function saveLastCards(chan: string, cards: CatalogCard[]): void {
  if (cards.length > 0) {
    host.kvSet(`gh_last_cards:${chan}`, JSON.stringify(cards.slice(0, 50)));
  }
}

function loadLastCards(chan: string): CatalogCard[] {
  const raw = host.kvGet(`gh_last_cards:${chan}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CatalogCard[]) : [];
  } catch {
    return [];
  }
}

function dedupTrending(settled: PromiseSettledResult<TrendingRepo[]>[]): TrendingRepo[] {
  const seen: Record<string, boolean> = {};
  const merged: TrendingRepo[] = [];
  for (const r of settled) {
    if (r.status !== "fulfilled" || !Array.isArray(r.value)) continue;
    for (const item of r.value) {
      const k = item.full_name.toLowerCase();
      if (seen[k]) continue;
      seen[k] = true;
      merged.push(item);
    }
  }
  if (merged.length === 0) {
    const firstErr = settled.find((s) => s.status === "rejected");
    if (firstErr && firstErr.status === "rejected") throw firstErr.reason;
  }
  return merged;
}

function canonicalChannel(raw: string): string {
  if (raw === "home" || raw === "recommend") return "home";
  if (raw === "hot" || raw === "trending") return "hot";
  if (raw === "column" || raw === "explore") return "column";
  if (raw === "video" || raw === "releases" || raw === "new") return "video";
  if (raw === "me") return "me";
  return raw;
}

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
  if (l.includes("week")) return t("periodWeek");
  if (l.includes("month")) return t("periodMonth");
  return t("periodToday");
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
  if (pushed) remarksParts.push(t("cardUpdated", { date: pushed }));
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
  const docsTrack = t("trackDocs");
  const list: EpisodeItem[] = [
    { id: "readme", number: 1, track: docsTrack, key: "readme", title: "README", token: "readme" },
    { id: "overview", number: 2, track: docsTrack, key: "overview", title: t("chapterOverview"), token: "overview" },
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
      track: docsTrack,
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
  if (!tok) throw new GitHubApiError(401, t("patRequired"));
  return tok;
}

// ---------- Exported Plugin Hooks ----------

export async function channels(): Promise<ChannelSpec[]> {
  const list: ChannelSpec[] = [
    { id: "home", title: t("chanHome"), kind: "grid" },
    { id: "hot", title: t("chanHot"), kind: "grid" },
    { id: "column", title: t("chanColumn"), kind: "grid" },
    { id: "video", title: t("chanVideo"), kind: "grid" },
  ];

  let signedIn = false;
  if (getToken()) {
    try {
      signedIn = Boolean(await fetchAuthUser(false));
    } catch {
      signedIn = false;
    }
  }

  if (signedIn) {
    list.push({
      id: "me",
      title: t("chanMe"),
      kind: "grid",
      filters: [
        {
          key: "tab",
          label: t("meTabLabel"),
          options: [
            { value: "starred", label: t("meTabStarred") },
            { value: "repos", label: t("meTabRepos") },
            { value: "watching", label: t("meTabWatching") },
            { value: "activity", label: t("meTabActivity") },
          ],
        },
      ],
    });
  }

  return list;
}

export async function homeFeed(cursor: string) {
  const cur = (cursor || "").trim();
  const prefs = getPrefs();

  if (cur === "page2") {
    const specs = [
      { id: "ts_weekly", title: t("homeLangWeeklyTitle", { lang: "TypeScript" }), lang: "TypeScript", since: "weekly" },
      { id: "rust_weekly", title: t("homeLangWeeklyTitle", { lang: "Rust" }), lang: "Rust", since: "weekly" },
      { id: "go_weekly", title: t("homeLangWeeklyTitle", { lang: "Go" }), lang: "Go", since: "weekly" },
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
          more: "hot",
          cards: r.value.slice(0, 8).map(mapTrendingCard),
        });
      }
    }
    return { sections, next_cursor: "page3", has_more: true };
  }

  if (cur === "page3") {
    const specs = [
      { id: "js_weekly", title: t("homeLangWeeklyTitle", { lang: "JavaScript" }), lang: "JavaScript", since: "weekly" },
      { id: "cpp_weekly", title: t("homeLangWeeklyTitle", { lang: "C++" }), lang: "C++", since: "weekly" },
      { id: "java_weekly", title: t("homeLangWeeklyTitle", { lang: "Java" }), lang: "Java", since: "weekly" },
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
          more: "hot",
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
      title: t("homeDailyTitle"),
      subtitle: t("homeDailySub"),
      lang: "",
      since: "daily",
      limit: 10,
    },
    {
      id: "trending_weekly",
      title: t("homeWeeklyTitle"),
      subtitle: t("homeWeeklySub"),
      lang: "",
      since: "weekly",
      limit: 10,
    },
    {
      id: "trending_lang",
      title: t("homeLangWeeklyTitle", { lang: thirdLang }),
      subtitle: prefs.defaultLang ? t("homeLangWeeklySubPref") : t("homeLangWeeklySubDefault"),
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
        more: "hot",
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
    title: t("homeChannelsTitle"),
    cards: channelTiles(),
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

  const rawChannel = (filters.list || filters.channel || q?.kind || filters.kind || "home")
    .trim()
    .toLowerCase();
  const channel = canonicalChannel(rawChannel);

  if (channel === "home" || channel === "hot" || channel === "column" || channel === "video") {
    try {
      const seed = nextChannelSeed(channel, page);
      let result: { cards: CatalogCard[]; page: number; has_more: boolean };

      if (channel === "home") {
        const rotLang = HOME_LANGS[seed % HOME_LANGS.length];
        const settled = await Promise.allSettled([
          fetchTrending("", "daily"),
          fetchTrending("", "weekly"),
          fetchTrending(rotLang, "weekly"),
        ]);
        const pool = shuffleWithSeed(dedupTrending(settled), seed);
        const start = (page - 1) * limit;
        const slice = pool.slice(start, start + limit);
        result = {
          cards: slice.map(mapTrendingCard),
          page,
          has_more: start + slice.length < pool.length,
        };
      } else if (channel === "hot") {
        const sinceFilter = (filters.since || "").trim();
        const since =
          sinceFilter === "daily" || sinceFilter === "weekly" || sinceFilter === "monthly"
            ? sinceFilter
            : HOT_PERIODS[seed % HOT_PERIODS.length];
        const explicitLang = (filters.language || "").trim();
        const requests = explicitLang
          ? [fetchTrending(explicitLang, since)]
          : [fetchTrending("", since), fetchTrending(HOME_LANGS[seed % HOME_LANGS.length], since)];
        const settled = await Promise.allSettled(requests);
        const pool = shuffleWithSeed(dedupTrending(settled), seed);
        const start = (page - 1) * limit;
        const slice = pool.slice(start, start + limit);
        result = {
          cards: slice.map(mapTrendingCard),
          page,
          has_more: start + slice.length < pool.length,
        };
      } else if (channel === "column") {
        const topic =
          (filters.topic || "").trim() || EXPLORE_TOPICS[(seed * 5) % EXPLORE_TOPICS.length];
        const language = (filters.language || "").trim();
        const sortRaw = (filters.sort || q?.sort || "stars").trim();
        const sort =
          sortRaw === "updated" || sortRaw === "forks" || sortRaw === "help-wanted-issues"
            ? sortRaw
            : "stars";
        const parts: string[] = [`topic:${topic}`];
        if (language) parts.push(`language:"${language}"`);
        const res = await searchRepositories(parts.join(" "), { sort, perPage: 100, page: 1 });
        const items = Array.isArray(res.items) ? res.items : [];
        const pool = shuffleWithSeed(items, seed);
        const start = (page - 1) * limit;
        const slice = pool.slice(start, start + limit);
        result = {
          cards: slice.map(mapRepoCard),
          page,
          has_more: start + slice.length < pool.length,
        };
      } else {
        const daysParam = parseInt((filters.since || "").trim(), 10);
        const days =
          Number.isFinite(daysParam) && daysParam > 0
            ? daysParam
            : RISING_DAYS[seed % RISING_DAYS.length];
        const language = (filters.language || "").trim();
        const parts: string[] = [`created:>${daysAgoYmd(days)}`];
        if (language) parts.push(`language:"${language}"`);
        const res = await searchRepositories(parts.join(" "), { sort: "stars", perPage: 100, page: 1 });
        const items = Array.isArray(res.items) ? res.items : [];
        const pool = shuffleWithSeed(items, seed);
        const start = (page - 1) * limit;
        const slice = pool.slice(start, start + limit);
        result = {
          cards: slice.map(mapRepoCard),
          page,
          has_more: start + slice.length < pool.length,
        };
      }

      if (page === 1 && result.cards.length > 0) {
        saveLastCards(channel, result.cards);
      }
      return result;
    } catch (e) {
      if (!getToken()) {
        return { cards: page === 1 ? loadLastCards(channel) : [], page, has_more: false };
      }
      throw e;
    }
  }

  if (channel === "me") {
    requireToken();
    const tab = (filters.tab || "starred").trim().toLowerCase();
    const qs = buildQueryString({ per_page: limit, page });
    if (tab === "activity" || tab === "received") {
      const me = await fetchAuthUser(false);
      if (!me?.login) throw new GitHubApiError(401, t("patRequired"));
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
    return popularSuggestions().map((s) => ({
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
      subtitle: t("suggestOpenRepo"),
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
    throw new Error(t("errInvalidRepo", { id: variantId }));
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
  progParts.push(
    eps.length === 1 ? t("detailChaptersOne") : t("detailChaptersMany", { count: eps.length }),
  );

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
    description: (repo.description || "").trim() || t("detailFallbackDesc", { name: repo.full_name }),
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

  paragraphs.push(t("ovStats"));
  paragraphs.push(`• Stars: ${repo.stargazers_count ?? 0} (${formatCount(repo.stargazers_count)})`);
  paragraphs.push(`• Forks: ${repo.forks_count ?? 0} (${formatCount(repo.forks_count)})`);
  paragraphs.push(`• Watchers: ${repo.subscribers_count ?? repo.watchers_count ?? 0}`);
  paragraphs.push(`• Open Issues: ${repo.open_issues_count ?? 0}`);
  if (repo.archived) paragraphs.push(t("ovArchived"));

  paragraphs.push(t("ovInfo"));
  if (repo.language) paragraphs.push(t("ovLang", { value: repo.language }));
  const license = repo.license?.name || repo.license?.spdx_id || "";
  if (license && license !== "NOASSERTION") paragraphs.push(t("ovLicense", { value: license }));
  paragraphs.push(t("ovDefaultBranch", { value: repo.default_branch || "main" }));
  if (repo.created_at) paragraphs.push(t("ovCreated", { value: formatDateYmd(repo.created_at) }));
  if (repo.pushed_at) paragraphs.push(t("ovLastPush", { value: formatDateYmd(repo.pushed_at) }));
  if (repo.homepage) paragraphs.push(t("ovHomepage", { value: repo.homepage }));
  if (Array.isArray(repo.topics) && repo.topics.length > 0) {
    paragraphs.push(t("ovTopics", { value: repo.topics.join(", ") }));
  }

  const langEntries = Object.entries(languages).filter(([, bytes]) => bytes > 0);
  if (langEntries.length > 0) {
    langEntries.sort((a, b) => b[1] - a[1]);
    const totalBytes = langEntries.reduce((sum, [, b]) => sum + b, 0);
    paragraphs.push(t("ovLangBreakdown"));
    for (const [name, bytes] of langEntries.slice(0, 10)) {
      const pct = totalBytes > 0 ? ((bytes / totalBytes) * 100).toFixed(1) : "0.0";
      paragraphs.push(`• ${name}: ${pct}%`);
    }
  }

  paragraphs.push(t("ovAccessClone"));
  paragraphs.push(`• Web: ${repo.html_url || `${SITE_ORIGIN}/${repo.full_name}`}`);
  paragraphs.push(`• Clone: ${repo.clone_url || `${SITE_ORIGIN}/${repo.full_name}.git`}`);

  return { title: t("chapterOverview"), paragraphs, images };
}

export async function readChapter(bookId: string, itemId: string) {
  const ref = parseRepoRef(bookId);
  if (!ref) {
    throw new Error(t("errInvalidRepo", { id: bookId }));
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
      paragraphs.push(t("relNoNotes"));
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    if (assets.length > 0) {
      paragraphs.push("────────");
      paragraphs.push(t("relAssets"));
      for (const a of assets.slice(0, 20)) {
        const sizeStr = formatBytes(a.size);
        paragraphs.push(`• ${a.name}${sizeStr ? ` (${sizeStr})` : ""}`);
      }
    }

    const releaseBody = release.body && release.body.trim() ? release.body : t("relNoNotes");
    const releaseBodyMd = prepareChapterMarkdown(releaseBody, {
      owner: ref.owner,
      repo: ref.repo,
      branch,
      file: "README.md",
    });
    const releaseMdLines: string[] = [`# Release ${release.tag_name}`, ""];
    if (metaParts.length > 0) {
      releaseMdLines.push(metaParts.join(" · "), "");
    }
    releaseMdLines.push("---", "", releaseBodyMd);
    if (assets.length > 0) {
      releaseMdLines.push("", "---", "", `## ${t("relAssets")}`, "");
      for (const a of assets.slice(0, 20)) {
        const sizeStr = formatBytes(a.size);
        releaseMdLines.push(`- ${a.name}${sizeStr ? ` (${sizeStr})` : ""}`);
      }
    }
    const releaseMarkdown = releaseMdLines.join("\n");

    return {
      book_id: ref.fullName,
      item_id: targetId,
      title: `Release ${release.tag_name}`,
      paragraphs,
      images: images.length > 0 ? images : undefined,
      format: "markdown",
      markdown: releaseMarkdown,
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
        paragraphs: paragraphs.length > 0 ? paragraphs.slice(0, 600) : [t("docEmpty")],
        prev_id: prevId,
        next_id: nextId,
        index: idx,
        total,
      };
    }
    const parsed = markdownToChapter(raw, { owner: ref.owner, repo: ref.repo, branch });
    const markdown = raw.trim()
      ? prepareChapterMarkdown(raw, { owner: ref.owner, repo: ref.repo, branch, file: docPath })
      : "";
    return {
      book_id: ref.fullName,
      item_id: targetId,
      title: docPath,
      paragraphs: parsed.paragraphs.length > 0 ? parsed.paragraphs : [t("docEmpty")],
      images: parsed.images.length > 0 ? parsed.images : undefined,
      ...(markdown ? { format: "markdown", markdown } : {}),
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
      notice = t("readmeMissingNotice");
    } else {
      throw e;
    }
  }
  const parsed = markdownToChapter(md, { owner: ref.owner, repo: ref.repo, branch });
  const paragraphs = parsed.paragraphs.length > 0
    ? parsed.paragraphs
    : [repo?.description?.trim() || t("readmeMissingBody")];
  const markdown = md.trim()
    ? prepareChapterMarkdown(md, { owner: ref.owner, repo: ref.repo, branch, file: "README.md" })
    : "";
  return {
    book_id: ref.fullName,
    item_id: "readme",
    title: "README",
    paragraphs,
    images: parsed.images.length > 0 ? parsed.images : undefined,
    ...(markdown ? { format: "markdown", markdown } : {}),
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
    throw new Error(t("errInvalidRepo", { id: workId }));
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
        text: (c.body || "").trim().slice(0, 1200) || t("commentEmpty"),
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
    if (!login) throw new Error(t("errMissingFollowUser"));
    await ghApi<null>(`/user/following/${encodeURIComponent(login)}`, { method, withAuth: true });
    return;
  }

  if (act === "like" || act === "collect") {
    const ref = parseRepoRef(workId);
    if (!ref) throw new Error(t("errInvalidRepo", { id: workId }));
    await ghApi<null>(
      `/user/starred/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`,
      { method, withAuth: true },
    );
    return;
  }

  throw new Error(t("errUnsupportedAction", { action }));
}

export async function userProfile(userId: string) {
  const raw = (userId || "").trim();
  const login = raw.startsWith("user:") ? raw.slice(5).trim() : raw;
  if (!login) throw new Error(t("errMissingUsername"));
  const u = await fetchUser(login);
  const descParts: string[] = [];
  if (u.bio?.trim()) descParts.push(u.bio.trim());
  if (u.company?.trim()) descParts.push(u.company.trim());
  if (u.blog?.trim()) descParts.push(u.blog.trim());
  if (typeof u.public_repos === "number" && u.public_repos > 0) {
    descParts.push(
      u.public_repos === 1
        ? t("profilePublicReposOne")
        : t("profilePublicReposMany", { count: u.public_repos }),
    );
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
    throw new Error(t("errTokenOrCookieRequired"));
  }
  if (isLikelyGitHubToken(trimmed)) {
    setToken(trimmed);
    const user = await fetchAuthUser(true);
    if (!user) {
      setToken(null);
      throw new Error(t("errTokenVerifyFailed"));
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
  const quotaNote = rl ? t("settingsQuotaNote", { remaining: rl.remaining, limit: rl.limit }) : "";
  const status = hasToken
    ? t("settingsStatusAuthed", { quota: quotaNote })
    : t("settingsStatusGuest", { quota: quotaNote });

  return {
    title: t("settingsTitle"),
    status,
    status_tone: hasToken ? "ok" : "info",
    sections: [
      {
        id: "language",
        title: t("setSecLangTitle"),
        fields: [
          {
            key: "language",
            kind: "select",
            label: t("setLangLabel"),
            value: getLang(),
            action_id: "set_language",
            options: LANG_OPTIONS,
          },
        ],
      },
      {
        id: "account",
        title: t("setSecAccountTitle"),
        description: t("setSecAccountDesc"),
        fields: [
          {
            key: "github_token",
            kind: "password",
            label: t("setTokenLabel"),
            placeholder: t("setTokenPlaceholder"),
            value: "",
            has_secret: hasToken,
            badge: hasToken ? t("setTokenBadge") : "",
            action_id: "save_token",
          },
          ...(hasToken
            ? [
                {
                  key: "logout_btn",
                  kind: "button",
                  label: t("setLogoutLabel"),
                  description: t("setLogoutDesc"),
                  action_id: "logout",
                  button_label: t("setLogoutBtn"),
                },
              ]
            : []),
        ],
      },
      {
        id: "display",
        title: t("setSecDisplayTitle"),
        fields: [
          {
            key: "cover_style",
            kind: "select",
            label: t("setCoverLabel"),
            value: prefs.coverStyle,
            action_id: "set_cover_style",
            options: [
              { value: "opengraph", label: t("setCoverOg") },
              { value: "avatar", label: t("setCoverAvatar") },
            ],
          },
          {
            key: "default_lang",
            kind: "select",
            label: t("setDefaultLangLabel"),
            value: prefs.defaultLang,
            action_id: "set_default_lang",
            options: languageOptions().map((o) =>
              o.value === "" ? { value: "", label: t("setDefaultLangOpt") } : o,
            ),
          },
          {
            key: "shuffle",
            kind: "button",
            label: t("setShuffleLabel"),
            description: t("setShuffleDesc"),
            action_id: "shuffle",
            button_label: t("setShuffleBtn"),
          },
          {
            key: "clear_cache",
            kind: "button",
            label: t("setClearCacheLabel"),
            description: t("setClearCacheDesc"),
            action_id: "clear_cache",
            button_label: t("setClearCacheBtn"),
          },
        ],
      },
    ],
  };
}

export async function callAction(actionId: string, payload?: Record<string, string>) {
  const act = (actionId || "").trim();
  const data = payload || {};

  if (act === "set_language") {
    const raw = payloadVal(data, "value", "language").trim().toLowerCase();
    if (raw !== "en" && raw !== "zh") {
      throw new Error(t("errInvalidLang"));
    }
    setLang(raw);
    return {
      message: t("msgLangSaved"),
      reload: true,
      schema: settingsSchema(),
    };
  }

  if (act === "save_token") {
    const raw = payloadVal(data, "value", "github_token", "token").trim();
    if (!raw) throw new Error(t("errTokenRequired"));
    setToken(raw);
    try {
      const user = await fetchAuthUser(true);
      if (!user) {
        setToken(null);
        throw new Error(t("errTokenVerifyFailed"));
      }
      return {
        message: t("msgTokenSaved", { login: user.login }),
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
    return { message: t("msgLoggedOut"), reload: true, schema: settingsSchema() };
  }

  if (act === "set_cover_style") {
    const raw = payloadVal(data, "value", "cover_style").trim();
    const prefs = getPrefs();
    prefs.coverStyle = (raw === "avatar" ? "avatar" : "opengraph") as CoverStyle;
    setPrefs(prefs);
    return { message: t("msgCoverUpdated"), reload: true, schema: settingsSchema() };
  }

  if (act === "set_default_lang") {
    const raw = payloadVal(data, "value", "default_lang").trim();
    const prefs = getPrefs();
    prefs.defaultLang = raw;
    setPrefs(prefs);
    return {
      message: raw ? t("msgDefaultLangSet", { lang: raw }) : t("msgDefaultLangReset"),
      reload: true,
      schema: settingsSchema(),
    };
  }

  if (act === "shuffle") {
    clearAllCache();
    bumpAllSeeds();
    return { message: t("msgShuffled"), reload: true, schema: settingsSchema() };
  }

  if (act === "clear_cache") {
    clearAllCache();
    return { message: t("msgCacheCleared"), reload: false, schema: settingsSchema() };
  }

  throw new Error(t("errUnknownAction", { action: act }));
}

export { markdownToChapter, parseTrendingHtml, parseRepoRef };
