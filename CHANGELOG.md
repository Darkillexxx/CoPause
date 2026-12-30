# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.2.2] - 2026-12-30

### Fixed

- Someone who opens the page later no longer pulls everyone back to the beginning, for example when their player shows
  an ad first, loads only after a click, or is rewound by the site as it starts. The new player joins the others instead.
- A play or pause pressed in a player that has just started no longer moves the film for everyone.

## [1.2.1] - 2026-12-30

### Changed

- The extension's name and summary now say what it is: a watch party.

## [1.2.0] - 2026-12-30

### Added

- The person who creates a room is its host, marked with a crown. The host can decide that only they control the video,
  and can make someone else the host. If the host leaves, the next person takes over.

### Changed

- The popup is more compact, and pages without a video are searched less often.

## [1.1.1] - 2026-12-29

### Changed

- The language menu shows all 20 languages at once, without scrolling, and follows the light and dark themes.
- Tests also cover a third person in the room and Chrome stopping the background script in the middle of a session.

### Fixed

- A pause or speed change made while the video was still loading after a friend's seek is no longer lost.

## [1.1.0] - 2026-12-29

### Added

- The popup shows everyone in the room as a bar. Two people make a pause sign.
- Separate screens for connecting, waiting for a friend, an unreachable server and watching together.
- Light and dark themes, following the system by default.
- Notices when someone joins or leaves the room.
- The first screen says what is sent to people in the room and links to the privacy policy.
- A prompt when the browser has limited the extension's access to websites.
- Automated tests with two browsers, checks for all 20 languages, and a script that builds the store package.

### Changed

- New icon.
- Notices sit over the video itself, name the person and show an icon. The request to click before playback is now a
  button in the middle of the video.
- The room code can be typed in any form: spaces, capitals and missing dashes are fine.
- The `tabs` permission is no longer requested.

### Fixed

- Sharing the same page again reopens it for a friend who closed the tab.
- An open popup updates when a friend shares a tab.

## [1.0.0] - 2026-12-29

First version: rooms with a code, a shared tab, synced play, pause, seeking and speed, encrypted messages and an
interface in 20 languages.
