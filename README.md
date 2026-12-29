![CoPause. Two screens. One timeline.](docs/cover.png)

[![Checks](https://github.com/Darkillexxx/CoPause/actions/workflows/check.yml/badge.svg)](https://github.com/Darkillexxx/CoPause/actions/workflows/check.yml)
![Chrome 116 or newer](https://img.shields.io/badge/Chrome-116%2B-15714c)
[![MIT license](https://img.shields.io/badge/license-MIT-15714c)](LICENSE)

CoPause lets friends control the same video from their own browsers. Press pause and both players stop.
Skip back ten seconds and everyone catches the line they missed.

Everyone streams the video straight from the site, so there is no screen share to blur the picture.
You don't need an account, only a room code.

![Max pauses the video and it pauses for Sam. Sam presses play, then Max skips ahead, and both players follow.](docs/demo.webp)

**[Download ZIP](https://github.com/Darkillexxx/CoPause/archive/refs/heads/main.zip)** ·
[Install](#install) · [Compatibility](#compatibility) · [FAQ](#faq) · [Privacy](PRIVACY.md)

## Install

Everyone who watches needs CoPause. It runs in Chrome 116 or newer and is built to work in other Chromium
browsers, such as Edge, Brave and Opera.

1. Download the ZIP and unpack it into a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin CoPause to the toolbar.

To update, replace the files in that folder and click the reload button on the extension's card.

## Watch together

![The popup before joining, while waiting for a friend, and with both people in the room](docs/popup.png)

1. Click **Create a room** and send the code to your friend.
2. Your friend enters it and clicks **Join**. The second bar fills in: together you make a pause sign.
3. Open a page with a video and click **Open this tab for my friend**.

From then on, everyone can play, pause, skip or change the speed. A short notice over the video says who did it, in
fullscreen too. If one player drifts more than about 1.5 seconds away, CoPause brings it back.

The person who creates the room is the host, marked with a crown. Turn on **Only I control the video** to keep the
controls to yourself, or click a friend's bar to make them the host. If the host leaves, the next person takes over.

> [!IMPORTANT]
> Anyone with the code can open pages in your shared tab, unless the host keeps control. Give it only to people you trust.

## Compatibility

CoPause works with the standard HTML5 video player. These cases are covered by automated tests that run two
browsers side by side:

| Player | Play, pause, speed | Seeking |
| --- | --- | --- |
| On the page itself | Yes | Yes |
| Embedded from another site | Yes | Yes |
| Inside shadow DOM, or on a page with a strict security policy | Yes | Yes |
| Live stream | Play and pause | No, each viewer stays at their own live position |

**No streaming service has been tested yet**, so none is listed here. If you try one,
[tell us how it went](https://github.com/Darkillexxx/CoPause/issues/new?template=site_report.yml).

CoPause cannot run on browser pages, in the Chrome Web Store or on local files. Firefox and Safari are not supported.

## FAQ

<details>
<summary><b>Why does it ask me to click before the video starts?</b></summary>

Browsers don't play sound on a page until you interact with it. Click once and CoPause jumps to the moment your
friend is watching.
</details>

<details>
<summary><b>It says it can't reach the servers</b></summary>

CoPause needs one of its three message servers, on ports 8084, 8884 or 8081. Company and school networks, VPNs and
firewalls sometimes block them. Try another network, or switch the VPN.
</details>

<details>
<summary><b>Does my friend need their own account on the site?</b></summary>

Yes, if the site asks for one. CoPause opens the same page. It never shares your login or your subscription.
</details>

<details>
<summary><b>I started the next episode and my friend didn't</b></summary>

Some sites switch episodes without changing the page address, so there is no link to follow. Start the episode on
both sides and the sync carries on.
</details>

<details>
<summary><b>Can more than two people join?</b></summary>

Yes, a room has no fixed limit. The automated tests cover two and three people.
</details>

<details>
<summary><b>Why does it need access to all websites?</b></summary>

Your friend can share a page from any site, and the player on it often comes from yet another one. CoPause adds its
script only to the shared tab. [Every permission is explained here](PRIVACY.md#browser-permissions).
</details>

## Privacy

Your friends see your name, the address of the shared tab and what the player is doing. Messages are encrypted with
a key made from the room code and pass through public MQTT servers. There are no accounts, analytics or ads.
[Read the full policy](PRIVACY.md).

## Languages

English, German, Spanish, French, Italian, Portuguese (Brazil), Dutch, Polish, Czech, Hungarian, Romanian, Serbian,
Swedish, Turkish, Ukrainian, Russian, Arabic, Hebrew, Korean and Chinese (Simplified).

Most translations have not been reviewed by native speakers. Corrections are welcome in
[`extension/i18n.js`](extension/i18n.js).

## Contributing

There is no build step: edit the files in `extension/` and reload the extension.
[CONTRIBUTING.md](CONTRIBUTING.md) explains how the code is organized and how to run the tests.
Changes are listed in the [changelog](CHANGELOG.md), and [SECURITY.md](SECURITY.md) says how to report a vulnerability.

[MIT](LICENSE) © 2026 Darkillexxx
