# Chrome Web Store listing

Everything the Developer Dashboard asks for. Update it together with the manifest, [PRIVACY.md](PRIVACY.md) and the
images in `store/`.

## Before the first submission

- [ ] Run a message server and put its address into `DEFAULT_BROKERS` in `extension/net.js`. The public servers used
      now are meant for testing and promise no uptime. Update PRIVACY.md to match.
- [ ] Try the extension on real video sites. Name a site in the listing only after that.
- [ ] Add a contact email in the dashboard and verify it.
- [ ] Publish as Unlisted first. Switch to Public once the first two points are done.
- [ ] `npm run package`, then upload `dist/copause-<version>.zip`.

## Listing

**Name:** CoPause: Watch Party to Sync Videos with Friends

**Summary:** the `description` in `manifest.json`

**Category:** Entertainment

**Language:** English

**Homepage URL:** https://github.com/Darkillexxx/CoPause

**Support URL:** https://github.com/Darkillexxx/CoPause/issues

**Description:**

```
CoPause is a watch party extension: watch videos together with friends, each in your own browser. Press pause and it pauses for everyone. Skip back and you all hear the line again.

Everyone streams the video straight from the site. There is no screen share, so the picture is not compressed a second time.

HOW IT WORKS
1. Click Create a room and send the code to your friend.
2. Your friend enters the code and clicks Join.
3. Open a page with a video and click Open this tab for my friend. The page opens in their browser too.

WHAT YOU GET
• Play, pause, seeking and speed stay in sync, and either of you can control them
• The person who creates the room is the host, and can keep the controls to themselves
• A short notice says who paused or skipped, in fullscreen too
• If one player falls behind, it is brought back to the right moment
• Links you follow can open for your friend as well. You can turn this off
• Light and dark themes, and an interface in 20 languages
• No account needed

WHAT IT SHARES
While you are in a room, CoPause sends the people in it the name you typed, the address of the shared tab and what its player is doing. This is encrypted in your browser and passes through message servers, which can see your IP address but not the content. Your other tabs are never shared. There are no analytics and no ads.

GOOD TO KNOW
• Everyone needs the extension, and their own account on sites that ask for one
• It works with standard web video players. Some sites use players that cannot be controlled
• On live streams, only play and pause are shared
• Give the room code only to people you trust: they can open pages in your shared tab

CoPause is open source: https://github.com/Darkillexxx/CoPause
```

## Images

| Asset | Size | File |
| --- | --- | --- |
| Icon | 128×128 | `extension/icons/128.png` |
| Screenshots | 1280×800 | `store/screenshot-1.png` to `store/screenshot-4.png` |
| Small promo tile | 440×280 | `store/promo-small.png` |
| Marquee promo tile | 1400×560 | `store/promo-marquee.png` |

## Privacy tab

**Single purpose:** CoPause keeps video playback in sync between people who join the same room: it opens the shared
page for them and matches play, pause, position and speed.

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

## Test instructions

At most 500 characters.

```
No account needed. CoPause connects two browsers, so please use two Chrome profiles.

1. Profile A: click the icon, then "Create a room". Copy the code.
2. Profile B: click the icon, paste the code, click "Join".
3. Profile A: open a page with an HTML5 video, click the icon, then "Open this tab for my friend".
4. The page opens in B. Play, pause or seek in either profile: the other follows.

If B shows "Click here to watch together", click it once.
```
