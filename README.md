# mydouyin-plugins

Community plugin repository for [MyDouyin](https://github.com/margbug01/MyDouyin), licensed under Apache-2.0.

## Plugins

### MyGitHub (`github`)

Browse GitHub repositories inside MyDouyin as a visual feed with multi-chapter reading:

- Zero-quota Trending shelves on Home (`daily`, `weekly`, and per-language shelves paginated on scroll)
- 2:1 OpenGraph repository preview cards (`opengraph.githubassets.com`) with optional owner-avatar cover mode
- Multi-chapter Reader: `README` (via `raw.githubusercontent.com` first, API fallback), `概览与统计`, up to 6 recent `Releases`, and detected root docs (`CHANGELOG.md`, `CONTRIBUTING.md`, `LICENSE`)
- Inline image extraction with relative/blob URL rewriting, badge filtering, framed headings, indented code blocks, compact tables, and safe caps for huge awesome-lists
- Issues comments drawer with issue replies (read-only)
- Star/Unstar and Follow/Unfollow interactions, developer profiles, and deep-link opening (`github.com/owner/repo` or `owner/repo`)
- Optional GitHub Personal Access Token (PAT) in Settings to unlock higher API limits (5,000 req/hr), `我的` tabs, and Star/Follow actions

## Subscribe in MyDouyin

Add the market index URL in MyDouyin (`设置 → 插件市场 → 直链拉取与市场源`):

```text
https://raw.githubusercontent.com/pwwang/mydouyin-plugins/main/index.json
```

Or install directly via CLI:

```bash
mydouyin plugin install https://raw.githubusercontent.com/pwwang/mydouyin-plugins/main/dist/github-0.1.0.mdp
```

## Development & Verification

```bash
npx --yes --package typescript@5.7.3 tsc -p tsconfig.json --noEmit
python3 scripts/build-market.py
python3 scripts/build-market.py --check
```

## License

Licensed under the [Apache License 2.0](LICENSE).
