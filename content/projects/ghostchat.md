---
title: "GhostChat"
summary: "A LAN-first, end-to-end encrypted peer-to-peer terminal messenger in Python: signed UDP discovery, Curve25519 encryption, trust-on-first-use key pinning, and epidemic gossip for group channels. 31 automated tests."
date: 2026-05-17
end: 2026-09-12
cluster: systems
role: "Sole author"
stack: [Python, PyNaCl, Textual, asyncio, TCP, UDP]
tags: [p2p, cryptography, gossip, networking, tui, distributed-systems]
links:
  repo: https://github.com/yash-vrdhan/ghostchat
edges:
  - { rel: written-in, to: python }
  - { rel: uses, to: cryptography }
  - { rel: implements, to: gossip-protocol }
  - { rel: learned, to: cryptography }
  - { rel: written-up-in, to: gossip-and-e2e-in-ghostchat }
facts:
  - "GhostChat is a LAN-first peer-to-peer terminal messenger. There is no server."
  - "Peers find each other with UDP broadcast beacons signed with Ed25519. A beacon with a bad signature is dropped."
  - "Direct messages are end-to-end encrypted with Curve25519 (PyNaCl Box: XSalsa20 and Poly1305) and signed with Ed25519."
  - "Trust-on-first-use: the first key seen for a peer is pinned in known_hosts.json. If the key later changes, GhostChat refuses automated communication until the user confirms."
  - "Messages go over TCP with a 4-byte length prefix and a 64 KB size guard against memory-exhaustion attacks."
  - "Group channels use epidemic gossip: each message carries a TTL (default 5), and an LRU cache of 5,000 message ids suppresses duplicates."
  - "Private channel keys are derived from a passphrase with PBKDF2-HMAC-SHA256. Relaying nodes can pass ciphertext along without reading it."
  - "The originator signs each gossip message, so a relay cannot change it without the signature failing."
  - "The terminal UI is built with Textual. There are 31 automated unit, integration and UI tests."
  - "A real bug: Rich markup treated a channel name like #general as a colour tag and dropped the sender name. Fixed by escaping all dynamic text."
chat: { priority: normal }
---

## Why

I wanted to understand two things I kept using as black boxes: how encrypted messaging actually works, and how nodes spread information without a server.

So I built a chat app where there is nobody in the middle.

## How it works

Start two terminals. Each node makes a key pair, listens on TCP, and broadcasts a signed hello over UDP. The other node verifies the signature, pins the key, and the two can talk.

```
discover (UDP, signed)  ->  pin key (TOFU)  ->  encrypt + sign  ->  length-prefixed TCP  ->  ACK
```

- **Discovery is signed.** My first version broadcast plain JSON. Anyone on the LAN could claim to be "alice" with their own keys. Signing the beacon with Ed25519 fixed that.
- **Encryption and signatures are different jobs.** Encryption hides the message. A signature proves who sent it. I needed both.
- **TOFU pinning.** Like SSH, the first key you see is trusted. A changed key is a loud warning, not a quiet update.
- **Framing.** TCP is a stream of bytes, not messages. Every message has a length prefix, and anything over 64 KB is rejected before allocating memory.

## Group channels with gossip

Channels like `#general` work with no server. A message carries a hop limit (TTL, default 5) and an id. Each node forwards it to its peers, drops any id it has already seen, and stops when the TTL runs out. Private channels derive a key from a passphrase.

The full story is in the blog post on gossip and E2E.

## What was hard

- **Mutual connection races.** If two peers dial each other at the same moment, you get two sockets. I break the tie by comparing peer ids.
- **A terminal that does not clobber your typing.** Plain `input()` breaks when messages arrive. Textual solved it with a separate input dock.
- **A funny bug.** In Rich, `[#general | @bob]` looks like a colour tag, so the sender vanished. Escaping every dynamic string fixed it.

## What's next

Forward secrecy with a double ratchet. Right now, one stolen long-term key exposes old messages.

**Takeaway: encrypt, sign, frame and pin. Each one fixes a different attack, and skipping any one leaves a hole.**
