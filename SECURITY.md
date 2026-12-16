# Security Policy

## Supported versions

The latest release on npm.

## Reporting a vulnerability

Report vulnerabilities privately through GitHub:
[Report a vulnerability](https://github.com/thembalawi/electron-as-wallpaper/security/advisories/new).

Please do not open a public issue for a security report. You get a response within a week.

## What counts

- Mouse or keyboard input reaching a page while the user has not engaged the wallpaper, or after they clicked elsewhere.
- The loader loading a native file from anywhere but the platform package (`@mbalawi/electron-as-wallpaper-<platform>-<arch>`) or this repository's `npm/<platform>/` folder.
- A window left layered or attached to the desktop after `detach` or after the app exits.
