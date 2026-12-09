# Notes for Claude

## Changelog (always)

`CHANGELOG.md` is shown to users in the dashboard's "What's new" popup after they update, so it must be kept current:

- **Every user-visible change** (feature, fix, UI change) gets a line under `## Unreleased` in the same commit. Write it for people using the dashboard, not for developers: what they can now do or what is fixed, not file or function names. Internal refactors, tooling and tests get no entry.
- Format: one `- ` line per change; `**Bold.**` lead-in for bigger features; `` `code` `` for env vars. Newest release first.

## Releasing a version

When the user asks to release / launch a new version (e.g. "lança a 0.3.0"):

1. Read `git log <last tag>..HEAD` and make sure every user-visible change is in `## Unreleased`; add what is missing.
2. Rename `## Unreleased` to `## X.Y.Z - YYYY-MM-DD` (today's date) and add a fresh empty `## Unreleased` above it.
3. Bump `version` in `package.json` and `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`).
4. Commit as `Release X.Y.Z`, tag `vX.Y.Z`, push the commit and the tag.

The Docker workflow refuses a `v*` tag whose version is not in `package.json` or has no `## X.Y.Z` section in `CHANGELOG.md` (`scripts/check-release.mjs`), so skipping step 2 or 3 fails the release.

Pick the version with semver: new features bump the minor (0.2.0 → 0.3.0), fixes only bump the patch (0.2.0 → 0.2.1). Ask the user if unsure.
