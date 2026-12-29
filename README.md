# mydouyin-github

Community plugin repository for [MyDouyin](https://github.com/margbug01/MyDouyin), licensed under Apache-2.0.

## Plugins

### MyGitHub (`github`)

Browse GitHub repositories inside MyDouyin as a visual split-pane feed with multi-chapter reading:

- **English-first UI** with a language switch in plugin Settings (`English` / `简体中文`)
- **Fresh content on reload**: Home (`home`), Trending (`hot`), Explore (`column`), and Rising (`video`) rotate queries/periods/topics and deterministically reshuffle on every reload (`F5`, `Ctrl+R`, or clicking the active sidebar channel), plus a **Refresh & reshuffle** button in plugin Settings
- Zero-quota Trending data from `github.com/trending` and 2:1 OpenGraph repository preview cards (`opengraph.githubassets.com`) with optional owner-avatar cover mode
- Multi-chapter Reader: `README` (via `raw.githubusercontent.com` first, API fallback), `Overview & stats`, up to 6 recent `Releases`, and detected root docs (`CHANGELOG.md`, `CONTRIBUTING.md`, `LICENSE`)
- **Native Markdown rendering on MyDouyin desktop 0.3.44+**: README, doc, and release chapters render as Markdown (headings, bold/italic, code blocks, tables, images, links), with relative link/image URLs resolved to absolute URLs; older desktop versions, mobile, TV, and the full-page reader automatically fall back to the plain-text paragraph view
- Plain-text fallback keeps inline image extraction with relative/blob URL rewriting, badge filtering, framed headings, indented code blocks, compact tables, and safe caps for huge awesome-lists
- Issues comments drawer with issue replies (read-only)
- **PAT-only authentication**: configure a GitHub Personal Access Token (`ghp_...` / `github_pat_...`) in plugin Settings (no web-cookie login) to raise API quota to 5,000 req/hr, show the `Me` channel (`Starred`, `My Repos`, `Watching`, `Activity`), and enable Star/Follow actions
- Developer profiles and deep-link opening (`github.com/owner/repo` or `owner/repo`)

## Subscribe in MyDouyin

Add the market index URL in MyDouyin (`Settings → Plugin Market → Direct URL & Market Sources`):

```text
https://raw.githubusercontent.com/pwwang/mydouyin-github/main/index.json
```

Or install directly via CLI:

```bash
mydouyin plugin install https://raw.githubusercontent.com/pwwang/mydouyin-github/main/dist/github-0.3.0.mdp
```

## Development & Verification

```bash
npx --yes --package typescript@5.7.3 tsc -p tsconfig.json --noEmit
python3 scripts/build-market.py
python3 scripts/build-market.py --check
```

## License

Licensed under the [Apache License 2.0](LICENSE).
