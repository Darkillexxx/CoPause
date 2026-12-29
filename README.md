# CoPause: watch videos together with friends

A browser extension for Chrome, Edge, Brave, Opera and Yandex Browser. Open a website and it opens for your friend too. Press pause and it pauses for both of you.

Everyone loads the video straight from the site, so you keep full quality instead of a compressed Discord screen share.

![The CoPause popup before and after joining a room](docs/popup.png)

## Features

- Opens your tab for everyone in the room and follows the links you click.
- Syncs play, pause, seeking and speed. Anyone in the room can control the video.
- Finds the player even when it is embedded from another site.
- Catches up after a page reload or a lost connection.
- Needs no account, just a room code.
- Available in 20 languages. Pick yours at the bottom of the popup.

## Install

1. Click **Code → Download ZIP** and unpack the archive into a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin the CoPause icon to the toolbar.

Everyone in the room needs the extension. It requires Chrome 116 or newer, or another Chromium browser. Firefox is not supported.

## Watch together

1. Click **Create a room** and send the code to your friend.
2. Your friend enters the code and clicks **Join**.
3. Open a site with a video and click **Open this tab for my friend**.

If you see "Click here to watch together" over the page, click it once. Browsers do not start video with sound until you click.

## Limitations

- This is an early version, tested on sample pages only. Popular sites may still have surprises. If something breaks, open an issue and name the site.
- On paid sites, everyone needs their own account and subscription.
- On Netflix, only play, pause and speed are synced, not seeking.
- If a site switches episodes without changing the page address, everyone has to switch by themselves.

## Privacy

- People in the room receive your name, the address of the shared tab and the player state. Nothing is sent about your other tabs.
- Commands travel through the public MQTT servers of EMQX, HiveMQ and Mosquitto. The content is encrypted (AES-GCM) with a key derived from the room code. The servers can see IP addresses and message times.
- Anyone in the room can open websites in your shared tab, so give the code only to people you trust.

## Languages

English, العربية, Čeština, Deutsch, Español, Français, עברית, Magyar, Italiano, 한국어, Nederlands, Polski, Português (Brasil), Română, Русский, Srpski, Svenska, Türkçe, Українська, 中文 (简体).

Found a mistake in a translation? All texts are in `extension/i18n.js`.

## Project structure

| File | Purpose |
| --- | --- |
| `extension/background.js` | room, shared tab, order of actions |
| `extension/content.js` | finds the player and controls it |
| `extension/net.js` | MQTT connection and encryption |
| `extension/i18n.js` | interface texts |
| `extension/popup.*` | popup window |

There is no build step. After a change, click **Reload** on the extensions page.
