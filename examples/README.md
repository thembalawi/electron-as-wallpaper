# electron-as-wallpaper examples

- `demo/`: a control window and a wallpaper window. The control window has the
  same sections as the tauri-plugin-wallpaper demo (Status, Attach, Level,
  Input, Desktop, Visibility, Log), then "Only in Electron": `transparent` and
  a restart without hardware acceleration. The status line shows the desktop
  mode (`raised`, `classic`, `desktopType` or `desktopLevel`) and where the
  icons sit (`above`, `covered` or `absent`). When the desktop takes the
  wallpaper window and `lost` arrives, the demo recreates it and attaches it
  again.
- `docs/`: the samples the docs pages show, one file each, the first line its
  title. `bun run typecheck` compiles them against `lib/` and
  `scripts/reference.ts` embeds them in `dist/reference.json`; they are not
  meant to be run on their own.

The demo imports the library from `dist/`, so it runs the current source after
a build. From the repository root, build once with `bun run build:native` and
`bun run build` (Rust needed for the addon), fetch Electron's binary once with
`bun node_modules/electron/install.js`, then run
`bunx --bun electron examples/demo/index.js`. It opens real windows and puts
one behind your desktop icons.

When `attach` would refuse the demo's window with an error that names a Chromium switch, the demo
relaunches itself with that switch.
