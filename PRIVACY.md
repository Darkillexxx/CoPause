# Privacy policy

Last updated: December 30, 2026

CoPause keeps videos in sync between people who join the same room. It has no accounts, analytics or advertising,
and its developer does not receive or store your data. Each viewer loads the video from the original site.
CoPause never relays video or sound.

## What leaves your browser

CoPause sends nothing until you create or join a room, which is also when you agree to this policy. While you are in
a room, it sends:

- the name you typed;
- the address of the shared tab, including anything the address contains, such as search terms or access tokens;
- the state of the player in that tab: playing or paused, position, length and speed;
- a random ID made for this room visit, who the host is, and message times.

While **Open links I follow for my friend too** is on, new addresses in the shared tab are sent as well. Addresses and
titles of your other tabs are never sent. Neither are page contents, passwords, cookies or browsing history.

## Who receives it

**People in your room.** Anyone with the room code can join, read these messages and open pages in your shared tab.
Send the code privately. If it gets out, leave and create a new room.

**Message servers.** Messages pass through public MQTT servers run by EMQX (`broker.emqx.io`), HiveMQ
(`broker.hivemq.com`) and Eclipse Mosquitto (`test.mosquitto.org`). They are encrypted with AES-GCM before they leave
your browser. The key is made from the room code, and the code is never sent. The servers can still see your
IP address, a room identifier that does not reveal the code, and the time and size of messages. Their operators decide
what they log and for how long.

Data is not sold, and it is not used for anything except keeping the room in sync.

## What stays on your device

| Data | Where | Until |
| --- | --- | --- |
| Name, language, theme | Local extension storage | You remove the extension |
| Room code, shared tab, last player state | Session storage, in memory | You leave the room or close the browser |

CoPause cannot delete what your friends have already received, or entries in your own browser history.

## Browser permissions

| Permission | Why it is needed |
| --- | --- |
| Access to `http` and `https` sites | A shared page can be on any site, and its player is often embedded from another one. CoPause reads the address of the shared tab and controls its player |
| `scripting` | Adds the player script to the shared tab. No other tab gets it |
| `webNavigation` | Notices when a page or an embedded player has loaded in the shared tab, so the script can be added |
| `storage` | Keeps your preferences, and the room while the browser suspends the extension |
| `alarms` | Wakes the extension during a session so the room stays connected |

CoPause's use of the data it receives complies with the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements.

## Changes and questions

Changes to this policy are published on this page with a new date. Questions are welcome in
[GitHub issues](https://github.com/Darkillexxx/CoPause/issues). Please leave room codes and private addresses out of
public reports.
