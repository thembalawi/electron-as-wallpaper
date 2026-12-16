---
name: electron-as-wallpaper-release
description: Prepare an electron-as-wallpaper release. Use when the owner asks to publish, release, ship or cut a version, bump the version, write the changelog entry for a version, or asks how a release reaches npm. It covers the version bump and changelog commit for the six packages, the release workflow, and the owner's first publish. It never publishes by itself.
---

# Releasing electron-as-wallpaper

A release is one commit on `main` that sets one version on all six packages (`electron-as-wallpaper` and the platform packages `@mbalawi/electron-as-wallpaper-<key>` for `win32-x64`, `win32-arm64`, `linux-x64`, `darwin-arm64` and `darwin-x64`) and adds the matching section to `CHANGELOG.md`. The release workflow does the rest after the owner's approval click. Never publish, tag, push or run `gh workflow run` unless the owner asks for exactly that.

## Decide

- A user-visible change (behaviour, API, the native addon, a fix) needs a new version. Docs, CI, tests and refactors do not: merge them without a bump and the workflow skips with no approval request.
- SemVer at 3.x: a breaking change bumps the major, a feature the minor, a fix the patch.
- The six packages always share one version, even when only the TypeScript changed. Why: the main package pins its platform packages exactly.
- The addon builds on the core release `Cargo.toml` names: `as-wallpaper = { version = "x.y.z", path = "../as-wallpaper" }`, an exact version whose tag `vx.y.z` exists in the core's repository. Raise it, with `Cargo.lock`, to ship on a newer core. Why: the build jobs check the core out at that tag, never its `main`.

## Prepare the commit

1. Run `bun run verify` until it is green. On Windows it packs the main tarball and both Windows tarballs into `target/pack/`, runs `scripts/check-pack.ts` on each, and installs them into an empty folder with Rust off PATH; the Linux and Mac tarballs are built only by the workflow's `build-linux` and `build-macos` jobs, and checked here for manifest shape.
2. Read the file lists `bun run pack:all` printed. The main tarball holds `package.json`, `README.md`, `LICENSE`, `dist/` (with `reference.json`) and `skills/electron-as-wallpaper/` (`SKILL.md`, `references/`) only, with no `.node` file and no `npm/` folder; each platform tarball holds its one `.node` file, `README.md`, `LICENSE` and `package.json`. `scripts/check-pack.ts` enforces the same in the workflow.
3. In one commit:
   - Set the version in `package.json` (`version` and the five `optionalDependencies` pins), the five `npm/<key>/package.json` and `Cargo.toml`; `cargo build` updates `Cargo.lock` to match.
   - Add the section to `CHANGELOG.md` directly under the intro: `## <version> - <YYYY-MM-DD>` and one bullet per user-visible change, written for users. Why: the workflow cuts this section out by its exact heading and uses it as the GitHub Release notes. Never write `## v<version>` or a link in the heading.
   - Update `README.md` if behaviour changed.
4. `dist/`, `target/` and any `.tgz` stay out of the commit (all ignored).

## What the workflow does

`.github/workflows/release.yml` runs on a push to `main` that changes `package.json` or the workflow, and on manual dispatch.

- `version`: checks the six names, that all six versions, the five pins and `Cargo.toml` agree, reads the core's exact version from `Cargo.toml` (its `core` output; it fails without one), and compares each package with the registry. It fails when the version is not newer than npm's `latest`, unless it is already published. While any of the six is not on npm at all (the first publish is the owner's hand) it asks no approval: the build jobs still run and upload their tarballs, and `publish` is skipped.
- `build-windows`, `build-linux` and `build-macos`: each with the core checked out beside the repo at its tag `v<core version>`, on the pinned Rust version, runs the same checks as its CI job and inspects its tarballs (the package's own `package.json` name and version, `scripts/check-pack.ts`). `build-windows` (Windows) gates on the changelog, runs fmt on stable, and ships the main tarball, win32-x64 and win32-arm64. `build-linux` runs in the `ubuntu:20.04` container (glibc 2.31, the glibc of the Debian bullseye sysroot Chromium builds against) with `check:js` under `xvfb-run`, fails when the addon asks for a newer glibc symbol version, and ships linux-x64. `build-macos` (`macos-15`, arm64) builds darwin-arm64 and, cross, darwin-x64, smoke-loads the arm64 addon, and ships both. Each tarball is uploaded as its own artifact (`package-main`, `package-<key>`, kept 7 days) with its sha256 as a job output. No publish identity exists in these jobs.
- `publish`: environment `npm`, which waits for the owner's approval, after all three build jobs. Downloads the six artifacts, checks the pinned npm, checks each tarball against its build job's sha256 and its manifest name and version, then publishes with `npm publish --access public --provenance` under the job's OIDC identity: the five platform packages first, then the main package, skipping any tarball whose version is already on npm, so a re-run is safe. No checkout and no install run in this job. A release that stopped part way is finished only with "Re-run failed jobs" on the same run, never by a new run from another commit, so all six packages come from one commit. The approval click must come within 7 days of the build (the artifacts' retention); after that the download step fails and a new run is needed.
- `release`: tags `v<version>` and creates the GitHub Release from the changelog section. For a version published earlier it tags the commit the main package's npm provenance names; a version without provenance (the hand-published first one) is never tagged by the workflow, only warned about.

Why `npm` appears only in `publish`: `bun publish` cannot exchange OIDC for a token or attach provenance.

## First publish (owner's hand)

npm accepts a trusted publisher only for a package that exists, and the five platform packages do not exist yet; `electron-as-wallpaper` itself is on npm at 2.0.3 from the earlier line. Prepare the first 3.x version; the owner publishes the five platform packages by hand, from the tarballs the release workflow built and inspected, and the main package `electron-as-wallpaper` goes out through the workflow, so the package people install carries provenance from its first 3.x version (owner, 2026-12-16). Why the workflow's tarballs: the Mac addons cannot be built off a Mac, and the linux-x64 addon must come from the glibc 2.31 container; a run that finds a package missing builds and uploads all six and publishes nothing.

1. From the release commit: `bun run verify`. Report the commit (`git rev-parse HEAD`): the workflow tags that commit when it publishes the main package in step 8.
2. When the owner asks, push `main` (it must contain that commit) or dispatch the workflow on it. `version` warns that packages are missing, the three build jobs run, and `publish` is skipped. Report the run id and the six sha256 values from the build jobs' summaries.
3. Within 7 days (the artifacts' retention), download them: `gh run download <run id> --repo thembalawi/electron-as-wallpaper --pattern 'package-*' --dir target/release-<version>`. Check each file's sha256 against the build summaries (`sha256sum target/release-<version>/*/*.tgz`) and report the six file lists (`tar -tzvf`).
4. The owner creates a granular npm token (read and write, 1 day, the `@mbalawi` scope), and runs in his own terminal the five platform packages only, never the main package: `read -rs NPM_CONFIG_TOKEN && export NPM_CONFIG_TOKEN; for key in win32-x64 win32-arm64 linux-x64 darwin-arm64 darwin-x64; do bun publish target/release-<version>/package-$key/mbalawi-electron-as-wallpaper-$key-<version>.tgz --access public || break; done; unset NPM_CONFIG_TOKEN`. A failed publish stops the loop; re-run it for the rest (a version already on npm is refused, so skip those keys). The main package stays at 2.0.3 meanwhile, so nobody installs a 3.x that points at a missing platform package. The token never enters chat, files or shell history.
5. If npm refuses a name, stop and ask the owner; never pick another name yourself. Once all five are on npm, the next run finds every package, so the `version` job builds again and `publish` publishes only what is missing: the main package.
6. Only for a version the owner published whole by hand (not 3.0.0): the owner tags the recorded commit in GitHub, Releases, Draft a new release, tag `v<version>`, target the recorded commit, notes from the `## <version>` section of `CHANGELOG.md`, which Claude writes to a file for him (`gh release` stays denied here). Never tag `main`'s head instead: it may have moved past the published commit.
7. Right before step 8, the owner adds a trusted publisher to the main package `electron-as-wallpaper` only: npmjs.com, Settings, Trusted publishing, GitHub Actions, owner `thembalawi`, repository `electron-as-wallpaper`, workflow `release.yml`, environment `npm`, with npm publish allowed. Why: a new entry only stages and expires unused after 2 days, and this run publishes only the main package. The five platform packages get theirs the same way right before the next release, which publishes all six.
8. Within those 2 days, the owner opens the run of step 2 and clicks "Re-run all jobs", then approves `npm`. Why a re-run, not Run workflow: a re-run keeps step 2's commit, while Run workflow takes whatever `main` points at then, and all six packages must come from one commit. It finds all six packages, skips the five already on npm, publishes `electron-as-wallpaper` with provenance and tags `v<version>` at that commit. No patch release is made only to prove the publisher.
9. The owner sets each of the six packages to "Require two-factor authentication and disallow tokens" and revokes the token.

## Check afterwards

- `gh run list --workflow release.yml` and `gh run view <id>` show the run; the owner approves the `npm` environment in GitHub.
- `bun info electron-as-wallpaper version` and `bun info @mbalawi/electron-as-wallpaper-<key> version` for each of the five keys read the registry.
- An OIDC or authentication error in `publish` points at the trusted publisher settings on npmjs.com for the package it names. Only the owner can change them.
