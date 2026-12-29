# Security

## Supported versions

Fixes go into the latest version on `main`. Older versions are not maintained.

## Reporting a vulnerability

Please don't publish the details in an issue. Open an
[issue](https://github.com/Darkillexxx/CoPause/issues/new) that says only that you have a security report, and we will
agree on a private channel there.

Useful things to include once we are in touch: what an attacker needs, what they gain, the steps to reproduce it and
the browser version.

## What to expect from the design

- The room code is the only secret. It has 12 random characters, about 59 bits. Both the encryption key and the room
  identifier are derived from it with PBKDF2, and messages are encrypted and authenticated with AES-GCM.
- Everyone who has the code is trusted. They can read messages, act under any name, control the video and open `http`
  and `https` pages in your shared tab.
- **Only I control the video** is a convenience for friends, not a security boundary. It is enforced by the extension in
  each browser, so someone in the room with a modified copy could ignore it.
- There is no forward secrecy: someone who recorded a room's traffic and later learns its code can read it.
- The message servers cannot read or forge messages. They can see IP addresses, timing and sizes, and they can delay
  or drop messages.

Ways around these limits are in scope, for example acting in a room without its code, reaching tabs that are not
shared, opening addresses other than `http` and `https`, or running code on a page through a message.
