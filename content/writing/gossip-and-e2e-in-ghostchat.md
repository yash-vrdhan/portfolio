---
title: "Gossip and E2E crypto in GhostChat"
summary: "How a chat app with no server spreads group messages (epidemic gossip with TTL and dedup) and keeps them private (Ed25519 signatures, Curve25519 encryption, trust-on-first-use). What each piece protects against."
date: 2026-09-20
cluster: writing
readingMinutes: 8
tags: [gossip, cryptography, p2p, ed25519, curve25519, tofu, distributed-systems]
edges:
  - { rel: teaches, to: gossip-protocol }
  - { rel: teaches, to: cryptography }
  - { rel: inspired-by, to: ghostchat }
facts:
  - "Gossip messages carry a TTL of 5 by default, and each relay decrements it and stops forwarding at 1."
  - "GhostChat dedups gossip with a thread-safe LRU cache of 5,000 message ids."
  - "Ed25519 is for signatures (who sent it); Curve25519 is for encryption (who can read it)."
  - "Trust-on-first-use pins a peer's key on first contact and warns loudly if it later changes."
  - "A relay in the gossip mesh can pass along an encrypted private-channel message without being able to read or alter it."
chat: { priority: normal }
---

GhostChat is a chat app with no server. Two things sound easy and are not.

1. How does a message reach everyone in a group, when nobody is in charge?
2. How does Alice know a message really came from Bob, and that no one else read it?

This post is about both. I will go in the order I hit the problems.

## Part 1: spreading a message with gossip

Say there are twenty nodes. Alice posts to `#general`. How does everyone get it?

**Attempt 1: Alice sends to each node.** Works, but only if Alice can reach everyone. On a real network, she often cannot.

**Attempt 2: everyone forwards everything to everyone.** Now Alice reaches far nodes through friends. But watch what happens.

```
Alice -> Bob, Carol
Bob   -> Carol, Dave        Carol -> Bob, Dave
Dave receives it twice, forwards twice, ...
```

Every node forwards every copy it receives. The number of packets grows very fast. This is a **broadcast storm**, and it can saturate a network with one message.

**The fix is two small rules.**

- **Dedup.** Each message has an id. Each node keeps a cache of ids it has already seen. If a message arrives again, drop it right away. GhostChat keeps a bounded LRU cache of 5,000 ids, so memory stays fixed.
- **TTL.** Each message carries a hop counter, starting at 5. A relay subtracts one before forwarding. When it reaches 1, the message stops travelling.

```python
def on_group_message(packet):
    if seen.contains(packet.message_id):
        return                         # dedup
    seen.add(packet.message_id)
    deliver(packet)
    if packet.ttl > 1:
        relay(packet.with_ttl(packet.ttl - 1))   # TTL
```

This is called **epidemic gossip**. The message spreads like a rumor, and each node only needs to be a little helpful. Dedup stops loops. TTL stops runaways.

### Trade-offs

TTL is a guess about how big your network is. Too low and far nodes never hear. Too high and you waste traffic. 5 was fine for a LAN-sized mesh. Gossip also gives no guarantee of delivery. It is "very likely", not "certain".

## Part 2: who sent it, and who can read it

These are separate questions, and I mixed them up at first.

- **Encryption** answers: *who can read this?*
- **Signatures** answer: *who wrote this, and was it changed?*

You need both. An encrypted message with no signature can come from anyone who knows your public key. A signed message with no encryption is readable by everyone on the wire.

GhostChat uses two key pairs per node.

- **Ed25519** to sign.
- **Curve25519** to encrypt. For direct messages, it uses an authenticated box (XSalsa20 stream cipher with a Poly1305 MAC).

A direct message goes: sign the plaintext, encrypt, add a length prefix, send. The receiver decrypts, verifies, checks the sender's pinned key, and sends back an ACK.

### Gossip makes it harder

In a direct chat, you talk to the socket you are connected to. In gossip, Alice's message may reach Charlie through Bob. What if Bob changes the text?

So Alice signs the message *at the origin*, over the channel, message id, sender, timestamp and content. Every node on the path, and the final reader, checks the signature against Alice's public key. If Bob changes one byte, verification fails, and the packet is dropped.

For private channels, the key comes from a passphrase, through PBKDF2-HMAC-SHA256, and messages use an authenticated secret box. A relay that does not know the passphrase can still forward the ciphertext. It just cannot read or forge it.

## Part 3: trust-on-first-use

How do you know the key you hold belongs to the real Bob?

On the internet, certificate authorities answer this. In a peer-to-peer app on a LAN there is none. So GhostChat does what SSH does: **trust on first use.**

- The first time you see a peer, you pin their keys in `known_hosts.json`.
- Next time, the keys must match.
- If they change, GhostChat refuses automated messaging and warns you.

TOFU is not perfect. If an attacker is there on the *first* contact, you pin the wrong key. But it removes the quiet attack, where a key is swapped later and nobody notices. That is the attack I had written into my first version, by accident: when a peer's key changed, I simply overwrote it.

A related fix: my first discovery beacons were plain JSON. Anyone could claim to be "alice" and give their own keys. Now each beacon is signed with Ed25519 over a canonical string of its fields, and a bad signature is dropped.

## Two bugs worth telling

**TCP is not a message bus.** `recv()` does not return one message. It returns some bytes. So every message has a 4-byte length prefix. And the receiver rejects anything over 64 KB before allocating memory, so a hostile peer cannot ask for a gigabyte.

**A tag that ate the sender.** The TUI uses Rich markup. `[#general | @bob]` looked like a color tag to the parser, which dropped it, and the sender name vanished. I now escape every dynamic string.

## What is still weak

If a long-term key leaks, old messages can be read. The fix is forward secrecy with a double ratchet. That is next. Until then, I would not call GhostChat safe for secrets.

## When to use this

- Use **gossip** when you have no central node and you can accept "very likely delivered". Always pair TTL with dedup.
- Use **signatures** when the message crosses nodes you do not trust. Sign at the origin.
- Use **encryption** when the content is private. It does not replace signing.
- Use **TOFU** when you have no CA and can accept the first-contact risk.

**Takeaway: encryption says who can read, signatures say who wrote, and gossip needs both a dedup cache and a TTL. Skip any one and you leave a hole.**
