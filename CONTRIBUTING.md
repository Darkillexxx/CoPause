# Contributing

Bug reports, translations and fixes are welcome. For a larger change, please open an issue first so we can agree on
the approach.

## Run it

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `extension/`.
2. After editing `popup.*` or `i18n.js`, reopen the popup. After other changes, reload the extension and the shared tab.
3. To try both sides on one computer, load the extension in two browser profiles.

## Test it

You need Node.js 22.2 or newer.

```
npm install
npx playwright install chromium
npm run check      # manifest, icons, texts in every language
npm test           # two real browsers with a local message server
npm run package    # dist/copause-<version>.zip for the Chrome Web Store
```

`CHROME_PATH` makes the tests use a Chromium you already have.

## How it works

| File | What it does |
| --- | --- |
| `extension/background.js` | The room, the shared tab and the order of actions |
| `extension/content.js` | Finds the player in the shared tab, reports what the user does and applies what friends do |
| `extension/net.js` | MQTT over WebSocket, encryption, reconnecting |
| `extension/i18n.js` | Every text in every language |
| `extension/popup.*` | The popup |

**Order.** Every action carries a number and its author's ID. The higher number wins, and the ID breaks ties, so
everyone ends up in the same state even after simultaneous clicks.

**Host.** Every message says who the host is and whether only the host is in control, with a number that grows on each
change. Guests undo their own changes in that mode. If a version without hosts sends one, the host puts things back.

**Drift.** The last person who did something leads. Their position goes out every few seconds and the others correct
themselves when they are more than 1.5 seconds away.

**User or script?** `content.js` remembers the state it expects. A player event that matches it is an echo and is
ignored. Anything else came from the user and is sent.

**Message servers.** `DEFAULT_BROKERS` in `net.js` lists three public servers. Messages go to all of them and
duplicates are dropped. They come with no guarantees, so a published build should point to a server you run: any MQTT
broker with secure WebSocket works.

## Rules that keep it safe

- No new permissions without a discussion.
- No analytics, no remote code and no requests other than to the message servers.
- Treat everything from the room as untrusted: check types and ranges, open only `http` and `https`.
- Older versions stay able to talk to newer ones. Add message fields, don't change the existing ones.
- Document only what has been tested. Name a streaming service only after trying it.

## Translations

Texts are in `extension/i18n.js`. Keep `{placeholders}` as they are, and keep button labels short. `npm test` opens the
popup in every language and fails if something is cut off or the popup grows taller than the browser allows.

## Style

Two spaces, single quotes, semicolons, `async`/`await`. Comments explain why, not what. If users will notice the
change, add a line to [CHANGELOG.md](CHANGELOG.md).
