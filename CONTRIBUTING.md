# Contributing to electron-as-wallpaper

Thanks for helping. electron-as-wallpaper is small on purpose: a TypeScript library over a napi-rs addon, on the Rust core [as-wallpaper](https://github.com/thembalawi/as-wallpaper), with no runtime dependencies.

## Setup

- Bun 1.4 or newer.
- Rust, with the targets of your system's platform packages: on Windows the MSVC toolchain and `rustup target add x86_64-pc-windows-msvc aarch64-pc-windows-msvc`, on macOS `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.
- The core cloned beside this repository, at `../as-wallpaper`: the addon builds on it by path.

```sh
git clone https://github.com/thembalawi/as-wallpaper ../as-wallpaper
bun install
```

## Commands

```sh
bun run build:native     # release builds of your system's platform packages, into npm/<platform>/
bun run build            # dist/: ESM, CommonJS and declarations
bun run typecheck        # tsc under Bun
bun run lint             # Biome (tabs, 120 columns); bun run fix applies it
bun test                 # the suite; one file: bun test test/input.test.ts
bun run smoke            # loads the addon and dist/ in Bun, read-only calls, no window
```

## Checks

These pass before a pull request:

```sh
bun run verify           # cargo fmt --check, clippy, cargo test, the native builds, types, lint, build,
                         # tests, smoke, the tarballs, check-pack and the install check
```

On Linux, `bun run smoke` and the install check need an X display (`DISPLAY`). The `linux-x64` addon asks for no glibc symbol newer than 2.31; CI checks it. CI runs the same checks on each system it builds for. Run `cargo fmt --all` and `bun run fix` last.

## Demo

From the repository root, build once with `bun run build:native` and `bun run build` (Rust needed for the addon), fetch Electron's binary once with `bun node_modules/electron/install.js`, then run `bunx --bun electron examples/demo/index.js`. It opens real windows and puts one behind your desktop icons.

## Rules

1. **Bun only.** Use `bun` and `bunx --bun`; never `node`, `npm` or `npx`.
2. **No runtime dependencies.** The platform packages are the only optional dependencies; everything else is a `devDependency`.
3. **Desktop behaviour lives in the core.** A change to how a window becomes or stops being a wallpaper goes to [as-wallpaper](https://github.com/thembalawi/as-wallpaper); this repository maps it to Electron.
4. **One support sentence.** The sentence near the top of `README.md` on which systems the package ships for is the maintainer's; a pull request leaves it as it is, and other docs name no system.

## Tests

- `test/` holds the pure TypeScript logic: input mapping, keys, placement and the loader's candidates and messages.
- `src/convert.rs` holds the Rust unit tests (`cargo test`).
- No automatic test opens a window or launches Electron.

## Docs

A behaviour change updates `README.md` when the README mentions it, and `CHANGELOG.md` when users see it.

## Commits and pull requests

One imperative line saying what and why. Keep a pull request to one change.
