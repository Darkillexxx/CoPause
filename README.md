<p align="center">
  <img src="extension/icons/128.png" width="96" alt="CoPause logo">
</p>

<h1 align="center">CoPause</h1>

<p align="center">
  Watch videos together with friends. Open a site and it opens for them too. Press pause and it pauses for everyone.
</p>

<p align="center">
  <img src="docs/sync.png" alt="The same video in two browsers, paused at the same moment. Sam's screen says: Max paused" width="820">
</p>

<p align="center">
  <b><a href="https://github.com/Darkillexxx/CoPause/archive/refs/heads/main.zip">Download for Chrome, Edge, Brave and Opera</a></b> · no account needed
</p>

## Why not just share the screen

A Discord stream compresses the picture and only one person controls the video. With CoPause everyone plays the
video from the site itself, in whatever quality the site gives them, and only small commands such as "pause at 12:36"
travel between you.

## What it does

- Opens your tab for everyone in the room and follows the links you click. You can turn link following off.
- Syncs play, pause, seeking and playback speed. Anyone in the room can control the video.
- Shows who did what, for example "Max: paused", including in fullscreen.
- Keeps everyone on the same moment: if someone falls behind by more than about 1.5 seconds, CoPause moves them to the
  right place.
- Finds the player even when it is embedded from another site.
- Picks up where you were after a page reload or a lost connection.
- Interface in 20 languages. English is the default, and each person can choose their own.

<p align="center">
  <img src="docs/popup.png" alt="The CoPause popup: creating or joining a room, and an open room" width="620">
</p>

## Install

Everyone who watches needs the extension. It takes about a minute.

1. [Download the zip](https://github.com/Darkillexxx/CoPause/archive/refs/heads/main.zip) and unpack it to a folder that
   stays: the browser loads the extension from there every time.
2. Open `chrome://extensions` (`edge://extensions`, `brave://extensions` or `opera://extensions`).
3. Turn on **Developer mode**, click **Load unpacked** and select the `extension` folder.
4. Pin the CoPause icon to the toolbar.

CoPause needs Chrome 116 or newer, or a browser based on it. Firefox and Safari are not supported.

To update, replace the files in the folder with the new version and click the reload button on the extension's card.

## Watch together

1. Click **Create a room** and send the code to your friend.
2. Your friend enters the code and clicks **Join**. You will see each other's names in the popup.
3. Open a page with a video and click **Open this tab for my friend**.

From here on, use the player as usual. **Leave the room** ends the sync, and the tab stays open.

## What works where

| Site | Play, pause, speed | Seeking |
|---|---|---|
| Sites with a standard HTML5 player, including embedded ones | Yes | Yes |
| Live streams | Yes | No, everyone stays at their own live position |
| Netflix | Yes | No, its player breaks when an extension seeks |
| Browser pages, extension stores, local files | No | No |

This is how CoPause is built to behave. So far it has been tested between two browsers on sample pages, not on real
video sites or Netflix. If a site misbehaves, [open an issue](https://github.com/Darkillexxx/CoPause/issues/new) with its address.

## FAQ

<details>
<summary><b>It says "Click here to watch together". Why?</b></summary>

Browsers do not start video with sound until you interact with the page. One click is enough, and CoPause then jumps to
the moment your friend is watching.
</details>

<details>
<summary><b>The popup stays on "Connecting…"</b></summary>

CoPause needs to reach at least one of its three servers, on ports 8084, 8884 and 8081. A company or school network, a
VPN or a firewall may block them. Try another network, or turn the VPN off or on.
</details>

<details>
<summary><b>Does my friend need their own account on the site?</b></summary>

Yes, if the site asks for one. CoPause opens the same page but does not share your login or subscription.
</details>

<details>
<summary><b>I switched to the next episode and my friend did not</b></summary>

Some sites change the episode without changing the page address, so there is no link to follow. In that case each person
switches the episode, and the sync continues.
</details>

<details>
<summary><b>One of us got an ad</b></summary>

YouTube ads are ignored: the ad plays on its own, and CoPause catches up when it ends. On other sites an ad inside the
player may briefly pause the sync.
</details>

## Privacy

- **What your friends receive:** your name, the address of the shared tab and the state of its player. Your other tabs
  are never sent.
- **What the servers see:** commands travel through the public MQTT servers of EMQX, HiveMQ and Mosquitto. The content is
  encrypted with AES-GCM, using a key made from the room code, so the servers see only IP addresses, message times and
  sizes.
- **What stays on your device:** your name and language. The room is forgotten when the browser closes.
- No analytics, no ads, no account.

Anyone with the room code can open websites in your shared tab. Give it only to people you trust.

## How it works

| Part | What it does |
|---|---|
| Room | The 12-character code gives both the address of the room and the encryption key. The code itself is never sent |
| Connection | Commands go to all three servers at once and duplicates are dropped, so one server can be down |
| Order | Every action gets a number. If two people press something at the same time, everyone settles on the same result |
| Player | The script is added only to the shared tab. It picks the largest visible video and tells your clicks from its own |
| Drift | The last person who did something sends their position every few seconds, and the others adjust |

```
extension/
  background.js   room, shared tab, order of actions
  content.js      finds the player, applies and reports changes
  net.js          MQTT over WebSocket, encryption
  i18n.js         interface texts
  popup.*         the popup window
docs/             images for this page
```

There is nothing to build or install: edit the files and click the reload button on the extension's card.

## Languages

English, Arabic, Chinese (Simplified), Czech, Dutch, French, German, Hebrew, Hungarian, Italian, Korean, Polish,
Portuguese (Brazil), Romanian, Russian, Serbian, Spanish, Swedish, Turkish and Ukrainian.

All texts are in `extension/i18n.js`. Corrections from native speakers are very welcome.

---

CoPause is an independent project and is not affiliated with the sites and services named here.
