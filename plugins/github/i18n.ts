// i18n.ts — English-first localization for MyGitHub (moejs ES2022, zero imports).

declare const host: {
  kvGet(key: string): string | undefined;
  kvSet(key: string, value: string | null | undefined): void;
};

export type Lang = "en" | "zh";

export const LANG_OPTIONS: Array<{ value: Lang; label: string }> = [
  { value: "en", label: "English" },
  { value: "zh", label: "简体中文" },
];

const KV_LANG = "gh_lang";

const DICTS: Record<Lang, Record<string, string>> = {
  en: {
    // Channels & filters
    chanHome: "Home",
    chanHot: "Trending",
    chanColumn: "Explore",
    chanVideo: "Rising",
    chanMe: "Me",
    filterAll: "All",
    meTabLabel: "Section",
    meTabStarred: "Starred",
    meTabRepos: "My Repos",
    meTabWatching: "Watching",
    meTabActivity: "Activity",

    // Home feed & tiles
    homeDailyTitle: "Trending Today",
    homeDailySub: "Zero-quota live ranking",
    homeWeeklyTitle: "Trending This Week",
    homeWeeklySub: "Fastest-rising repos over 7 days",
    homeLangWeeklyTitle: "{lang} This Week",
    homeLangWeeklySubPref: "Based on your default language",
    homeLangWeeklySubDefault: "Featured language trends",
    homeChannelsTitle: "Channels",
    tileHotTitle: "Trending",
    tileHotRemarks: "Zero-quota live popular repos",
    tileColumnTitle: "Explore",
    tileColumnRemarks: "AI / LLM / Rust / Bioinfo & more",
    tileVideoTitle: "Rising",
    tileVideoRemarks: "Recently created fast-growing repos",
    tileMeTitle: "My GitHub",
    tileMeRemarks: "Set a Token for stars and repos",

    // Suggestions
    sugAi: "Topic · Artificial Intelligence",
    sugLlm: "Topic · Large Language Models",
    sugAgent: "Topic · AI Agents",
    sugClaude: "Keyword · Claude ecosystem",
    sugRust: "Lang/Topic · Rust ecosystem",
    sugTypescript: "Lang · TypeScript",
    sugBioinformatics: "Topic · Bioinformatics",
    sugSelfHosted: "Topic · Self-hosted open source",
    sugDevtools: "Topic · Developer tools",
    sugAwesome: "Topic · Curated awesome lists",
    suggestOpenRepo: "Open repository directly",

    // Cards & periods
    periodToday: "today",
    periodWeek: "this week",
    periodMonth: "this month",
    cardUpdated: "Updated {date}",

    // Detail & chapters
    trackDocs: "Docs",
    chapterOverview: "Overview & stats",
    detailChaptersOne: "1 chapter",
    detailChaptersMany: "{count} chapters",
    detailFallbackDesc: "{name} · Open-source repository on GitHub",

    // Overview chapter
    ovStats: "◆ Repository statistics",
    ovArchived: "• Status: Archived",
    ovInfo: "◆ Basic info",
    ovLang: "• Language: {value}",
    ovLicense: "• License: {value}",
    ovDefaultBranch: "• Default branch: {value}",
    ovCreated: "• Created: {value}",
    ovLastPush: "• Last push: {value}",
    ovHomepage: "• Homepage: {value}",
    ovTopics: "• Topics: {value}",
    ovLangBreakdown: "◆ Language breakdown",
    ovAccessClone: "◆ Clone / open",

    // Releases, docs, README, comments, profile
    relNoNotes: "(No release notes for this version)",
    relAssets: "◆ Download assets",
    docEmpty: "(File is empty)",
    readmeMissingNotice: "This repository has no README file",
    readmeMissingBody: "(No README content in this repository)",
    commentEmpty: "(Empty comment)",
    profilePublicReposOne: "1 public repo",
    profilePublicReposMany: "{count} public repos",

    // Markdown converter
    mdCodeOmitted: "... (code block too long, omitted {count} remaining lines)",
    mdTruncated: "... (content truncated to the first {max} paragraphs; view full content at {url})",
    mdReaderTooLong: "(README too long, truncated for the reader; view full content at {url})",
    mdAlertNote: "Note:",
    mdAlertTip: "Tip:",
    mdAlertImportant: "Important:",
    mdAlertWarning: "Warning:",
    mdAlertCaution: "Caution:",

    // Errors
    patRequired:
      "This action requires a GitHub Personal Access Token (add a PAT in plugin settings, or paste a ghp_/github_pat_ token in the auth box).",
    errTrendingHttp: "GitHub Trending request failed (HTTP {status})",
    err401BadToken:
      "GitHub Token is invalid or expired. Update or clear your Personal Access Token in plugin settings (401 Unauthorized).",
    err401NoToken:
      "This action requires a GitHub Personal Access Token in plugin settings (401 Unauthorized).",
    errRateLimit:
      "GitHub API rate limit exceeded. Add a Personal Access Token in plugin settings to raise the quota to 5,000 req/hr.",
    err404: "GitHub resource not found (404 Not Found).",
    errApiHttp: "GitHub API request failed (HTTP {status})",
    errApiHttpDetail: "GitHub API request failed (HTTP {status}): {detail}",
    errDocNotFound: "Document not found: {path}",
    errDocHttp: "Failed to fetch document (HTTP {status})",
    errReadmeHttp: "Failed to fetch README (HTTP {status})",
    errInvalidRepo: "Invalid GitHub repository identifier: {id}",
    errMissingFollowUser: "Missing developer identifier to follow",
    errUnsupportedAction: "Unsupported action in MyGitHub: {action}",
    errMissingUsername: "Missing GitHub username",
    errTokenOrCookieRequired: "Please enter a GitHub Personal Access Token or Cookie",
    errTokenRequired: "Please enter a GitHub Personal Access Token",
    errTokenVerifyFailed: "GitHub Token verification failed. Check its permissions and expiration.",
    errInvalidLang: "Unsupported language. Choose English or 中文.",
    errUnknownAction: "Unknown action: {action}",

    // Settings
    settingsTitle: "MyGitHub Settings",
    settingsQuotaNote: " (API quota left: {remaining}/{limit})",
    settingsStatusAuthed: "GitHub Token configured{quota}",
    settingsStatusGuest: "Guest mode (Trending zero-quota, REST API 60 req/hr){quota}",
    setSecLangTitle: "Language",
    setLangLabel: "Interface language",
    setSecAccountTitle: "GitHub Account & Token",
    setSecAccountDesc:
      "Add a Personal Access Token to raise the API quota to 5,000 req/hr and unlock Me tabs plus Star/Follow actions.",
    setTokenLabel: "Personal Access Token (PAT)",
    setTokenPlaceholder: "Paste ghp_... or github_pat_...",
    setTokenBadge: "Configured",
    setLogoutLabel: "Clear Token & session",
    setLogoutDesc: "Remove the saved GitHub Token and clear cookies and cache",
    setLogoutBtn: "Sign out & clear Token",
    setSecDisplayTitle: "Display & Cache",
    setCoverLabel: "Card cover style",
    setCoverOg: "OpenGraph repo preview (2:1)",
    setCoverAvatar: "Owner avatar (1:1)",
    setDefaultLangLabel: "Home default language",
    setDefaultLangOpt: "Default (Python)",
    setShuffleLabel: "Refresh & reshuffle",
    setShuffleDesc: "Clear cached lists and rotate fresh repos on every public channel",
    setShuffleBtn: "Refresh & reshuffle",
    setClearCacheLabel: "Clear cache",
    setClearCacheDesc: "Refresh Trending, repo info, README, and Issues caches",
    setClearCacheBtn: "Clear cache now",

    // Action messages
    msgLangSaved: "Language switched to English",
    msgTokenSaved: "Verified and saved Token: @{login}",
    msgLoggedOut: "Cleared GitHub Token and session",
    msgCoverUpdated: "Updated card cover style",
    msgDefaultLangSet: "Home default language set to {lang}",
    msgDefaultLangReset: "Home default language reset to Python",
    msgShuffled: "Cache cleared and feed reshuffled",
    msgCacheCleared: "Cleared MyGitHub cache",
  },
  zh: {
    // Channels & filters
    chanHome: "首页",
    chanHot: "趋势",
    chanColumn: "发现",
    chanVideo: "新星",
    chanMe: "我的",
    filterAll: "全部",
    meTabLabel: "栏目",
    meTabStarred: "我的星标",
    meTabRepos: "我的仓库",
    meTabWatching: "正在关注",
    meTabActivity: "动态",

    // Home feed & tiles
    homeDailyTitle: "今日趋势",
    homeDailySub: "免 API 配额实时榜单",
    homeWeeklyTitle: "本周热门",
    homeWeeklySub: "近 7 天星标增长最快",
    homeLangWeeklyTitle: "{lang} 本周热门",
    homeLangWeeklySubPref: "根据你的默认语言偏好推荐",
    homeLangWeeklySubDefault: "精选语言趋势",
    homeChannelsTitle: "频道导航",
    tileHotTitle: "趋势榜单",
    tileHotRemarks: "免配额实时热门仓库",
    tileColumnTitle: "主题发现",
    tileColumnRemarks: "AI / LLM / Rust / 生信等",
    tileVideoTitle: "新星仓库",
    tileVideoRemarks: "近期创建的高增长项目",
    tileMeTitle: "我的 GitHub",
    tileMeRemarks: "配置 Token 查看星标与仓库",

    // Suggestions
    sugAi: "主题 · 人工智能",
    sugLlm: "主题 · 大语言模型",
    sugAgent: "主题 · AI Agent",
    sugClaude: "关键词 · Claude 生态",
    sugRust: "语言/主题 · Rust 生态",
    sugTypescript: "语言 · TypeScript",
    sugBioinformatics: "主题 · 生物信息学",
    sugSelfHosted: "主题 · 自托管开源工具",
    sugDevtools: "主题 · 开发者工具",
    sugAwesome: "主题 · 精选合集",
    suggestOpenRepo: "直接打开仓库",

    // Cards & periods
    periodToday: "今日",
    periodWeek: "本周",
    periodMonth: "本月",
    cardUpdated: "更新 {date}",

    // Detail & chapters
    trackDocs: "文档",
    chapterOverview: "概览与统计",
    detailChaptersOne: "1 章可阅读",
    detailChaptersMany: "{count} 章可阅读",
    detailFallbackDesc: "{name} · GitHub 开源仓库",

    // Overview chapter
    ovStats: "◆ 仓库统计",
    ovArchived: "• 状态: 已归档 (Archived)",
    ovInfo: "◆ 基本信息",
    ovLang: "• 主语言: {value}",
    ovLicense: "• 协议: {value}",
    ovDefaultBranch: "• 默认分支: {value}",
    ovCreated: "• 创建时间: {value}",
    ovLastPush: "• 最近推送: {value}",
    ovHomepage: "• 主页: {value}",
    ovTopics: "• 主题标签: {value}",
    ovLangBreakdown: "◆ 语言构成",
    ovAccessClone: "◆ 访问与克隆",

    // Releases, docs, README, comments, profile
    relNoNotes: "（该版本无发行说明）",
    relAssets: "◆ 下载资产",
    docEmpty: "（文件内容为空）",
    readmeMissingNotice: "该仓库暂无 README 文件",
    readmeMissingBody: "（该仓库暂无 README 内容）",
    commentEmpty: "（空评论）",
    profilePublicReposOne: "1 个公开仓库",
    profilePublicReposMany: "{count} 个公开仓库",

    // Markdown converter
    mdCodeOmitted: "...（代码块过长，已省略剩余 {count} 行）",
    mdTruncated: "……（内容较长，已截断至前 {max} 段，完整内容请访问 {url}）",
    mdReaderTooLong: "（README 过长，已为阅读器截断；完整内容请访问 {url}）",
    mdAlertNote: "注意：",
    mdAlertTip: "提示：",
    mdAlertImportant: "重要：",
    mdAlertWarning: "警告：",
    mdAlertCaution: "谨慎：",

    // Errors (avoid specific host trigger words; refer to PAT / 插件设置 / 授权)
    patRequired:
      "此操作需要配置 GitHub Personal Access Token（请在插件设置中填入 PAT，或在授权框粘贴 ghp_/github_pat_ Token）。",
    errTrendingHttp: "GitHub 趋势页面请求失败（HTTP {status}）",
    err401BadToken:
      "GitHub Token 无效或已过期，请在插件设置中更新或清除 Personal Access Token（401 Unauthorized）",
    err401NoToken:
      "请在插件设置中配置 GitHub Personal Access Token 后再进行授权操作（401 Unauthorized）",
    errRateLimit:
      "已触发 GitHub API 速率限制（rate limit exceeded）。请在插件设置中添加 GitHub Personal Access Token 以将配额提升至 5000 次/小时。",
    err404: "未找到对应的 GitHub 资源（404 Not Found）",
    errApiHttp: "GitHub API 请求失败（HTTP {status}）",
    errApiHttpDetail: "GitHub API 请求失败（HTTP {status}）：{detail}",
    errDocNotFound: "未找到文档 {path}",
    errDocHttp: "读取文档失败（HTTP {status}）",
    errReadmeHttp: "README 读取失败（HTTP {status}）",
    errInvalidRepo: "无效的 GitHub 仓库标识：{id}",
    errMissingFollowUser: "未找到要关注的开发者标识",
    errUnsupportedAction: "MyGitHub 暂不支持该互动操作：{action}",
    errMissingUsername: "缺少 GitHub 用户名",
    errTokenOrCookieRequired: "请输入 GitHub Personal Access Token 或 Cookie",
    errTokenRequired: "请输入 GitHub Personal Access Token",
    errTokenVerifyFailed: "GitHub Token 验证失败，请检查 Token 权限与有效期",
    errInvalidLang: "不支持的界面语言，请选择 English 或 简体中文",
    errUnknownAction: "未知操作：{action}",

    // Settings
    settingsTitle: "MyGitHub 设置",
    settingsQuotaNote: "（API 剩余配额 {remaining}/{limit}）",
    settingsStatusAuthed: "已配置 GitHub Token{quota}",
    settingsStatusGuest: "游客模式（趋势免配额，REST API 限 60 次/小时）{quota}",
    setSecLangTitle: "界面语言",
    setLangLabel: "界面语言",
    setSecAccountTitle: "GitHub 账号与 Token",
    setSecAccountDesc:
      "填入 Personal Access Token 可将 API 配额提升至 5,000 次/小时，并解锁「我的」与 Star/关注操作。",
    setTokenLabel: "Personal Access Token (PAT)",
    setTokenPlaceholder: "粘贴 ghp_... 或 github_pat_...",
    setTokenBadge: "已配置",
    setLogoutLabel: "清除 Token 与会话",
    setLogoutDesc: "移除已保存的 GitHub Token 并清理 Cookie 与缓存",
    setLogoutBtn: "退出并清除 Token",
    setSecDisplayTitle: "显示偏好与缓存",
    setCoverLabel: "卡片封面样式",
    setCoverOg: "OpenGraph 仓库预览图 (2:1)",
    setCoverAvatar: "作者头像 (1:1)",
    setDefaultLangLabel: "首页默认语言货架",
    setDefaultLangOpt: "默认 (Python)",
    setShuffleLabel: "刷新并换一批",
    setShuffleDesc: "清空缓存并为所有公共频道重新轮换一批仓库",
    setShuffleBtn: "刷新并换一批",
    setClearCacheLabel: "清空缓存",
    setClearCacheDesc: "立即刷新趋势榜、仓库信息、README 与 Issues 缓存",
    setClearCacheBtn: "立即清空缓存",

    // Action messages
    msgLangSaved: "界面语言已切换为简体中文",
    msgTokenSaved: "已验证并保存 Token：@{login}",
    msgLoggedOut: "已清除 GitHub Token 与授权状态",
    msgCoverUpdated: "已更新卡片封面样式",
    msgDefaultLangSet: "首页默认语言已设为 {lang}",
    msgDefaultLangReset: "首页默认语言已恢复为 Python",
    msgShuffled: "已清空缓存并换一批内容",
    msgCacheCleared: "已清空 MyGitHub 缓存",
  },
};

export function getLang(): Lang {
  const raw = (host.kvGet(KV_LANG) || "").trim().toLowerCase();
  return raw === "zh" ? "zh" : "en";
}

export function setLang(lang: Lang): void {
  host.kvSet(KV_LANG, lang === "zh" ? "zh" : "en");
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const lang = getLang();
  const template = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (full, name: string) => {
    const val = vars[name];
    return val !== undefined ? String(val) : full;
  });
}
