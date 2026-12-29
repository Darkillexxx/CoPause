# Chrome Web Store listing

Everything the Developer Dashboard asks for. Update it together with the manifest, [PRIVACY.md](PRIVACY.md) and the
images in `store/`.

## Before the first submission

- [ ] Run a message server and put its address into `DEFAULT_BROKERS` in `extension/net.js`. The public servers used
      now are meant for testing and promise no uptime. Update PRIVACY.md to match.
- [ ] Try the extension on real video sites. Name a site in the listing only after that.
- [ ] Add a contact email in the dashboard and verify it.
- [ ] `npm run package`, then upload `dist/copause-<version>.zip`.

## Listing

**Name:** CoPause: watch videos together with friends

**Summary:** the `description` in `manifest.json`

**Category:** Entertainment

**Language:** English

**Description:**

```
Watch a video with a friend, each in your own browser. Press pause and it pauses for both of you.

Everyone streams the video straight from the site. There is no screen sharing, so the picture stays as sharp as the site makes it.

HOW IT WORKS
1. Create a room and send the code to your friend.
2. Your friend enters the code.
3. Open a page with a video and share the tab. It opens for your friend too.

WHAT YOU GET
• Play, pause, skipping and speed stay in sync, and either of you can control them
• A short notice says who paused or skipped, in fullscreen too
• Players that drift apart are brought back together
• Links you follow can open for your friend as well. You can turn this off
• Light and dark themes
• 20 languages

GOOD TO KNOW
• Everyone needs the extension, and their own account on sites that ask for one
• Works with standard web video players. Some sites use players that cannot be controlled
• On live streams, only play and pause are shared
• Give the room code only to people you trust: they can open pages in your shared tab

PRIVACY
People in your room see your name, the address of the shared tab and what the player is doing. Messages are encrypted before they leave your browser. No account, no analytics, no ads.

Questions and bug reports: https://github.com/Darkillexxx/CoPause/issues
```

## Images

| Asset | Size | File |
| --- | --- | --- |
| Icon | 128×128 | `extension/icons/128.png` |
| Screenshots | 1280×800 | `store/screenshot-1.png` to `store/screenshot-4.png` |
| Small promo tile | 440×280 | `store/promo-small.png` |
| Marquee promo tile | 1400×560 | `store/promo-marquee.png` |

## Privacy tab

**Single purpose:** Keeps video playback in sync between people who join the same room.

| Permission | Justification |
| --- | --- |
| Host permissions, `http://*/*` and `https://*/*` | A user can share a video page from any site, and it opens in the friend's browser without a click there. The player is often in an iframe from another domain. The extension reads the address of the shared tab and controls its video. It adds its script only to the shared tab, only while the user is in a room. `activeTab` is not enough because it needs a click in each browser and ends when the page changes |
| `scripting` | Adds the packaged script that finds and controls the video to the shared tab and its frames |
| `webNavigation` | Tells the extension that a page or a frame has loaded in the shared tab, so the script can be added to players that appear later |
| `storage` | Keeps the name, language and theme, and the current room while the browser suspends the extension |
| `alarms` | Wakes the extension during a session so the room stays connected |

**Remote code:** No. All code is in the package.

**Data use:**

| Type | Declare | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | The name the user types is sent to people in the room |
| Web history | Yes | The address of the shared tab is sent to people in the room |
| User activity | Yes | Play, pause, seek and speed in the shared player are sent to people in the room |
| Health, financial, authentication, personal communications, location, website content | No | |

All three certifications apply: data is not sold, not used for unrelated purposes, and not used for lending.

**Privacy policy:** https://github.com/Darkillexxx/CoPause/blob/main/PRIVACY.md

## Notes for the reviewer

```
The extension needs two browsers. Load it in two Chrome profiles.
1. Profile A: click the icon, then "Create a room". Copy the code.
2. Profile B: click the icon, paste the code, click "Join".
3. Profile A: open any page with an HTML5 video, click the icon, then "Open this tab for my friend".
4. The page opens in profile B. Play, pause or seek in either profile and the other follows.
If profile B shows "Click here to watch together", click it once: Chrome does not start sound without a click.
```
