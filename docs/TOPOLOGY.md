# Lab topology & conventions

> Shared contract between all three VMs. The **target** VM (Asterisk CTI/SIP
> frontend) is built in a separate thread and must follow the addressing and
> keying conventions below for the capture/attack path to work.

## Network

All VMs attach to one isolated virtual Ethernet segment implemented as a QEMU
**socket multicast** network (`mcast=230.13.37.1:13370`). This behaves like a
**hub**: every frame is seen by every VM, which is what lets the dumper sniff
traffic it is not addressed to. The hub is pinned to the host loopback
(`localaddr=127.0.0.1`), so frames never reach the host's physical LAN, and it
has **no route to the host or the internet** during a `lab` run — the sandbox.
Every VM also runs a default-deny firewall that only allows the lab segments.
See [SECURITY.md](SECURITY.md).

```
            ┌──────────────── isolated hub (10.13.37.0/24) ────────────────┐
            │                                                              │
   ┌────────┴────────┐      ┌─────────────────┐      ┌────────────────────┐
   │  target (.10)   │      │  dumper (.20)   │      │  attacker (.30)    │
   │ Asterisk CTI/SIP│      │ tcpdump/tshark  │      │ sipvicious/srtp/   │
   │   [other thread]│      │ sngrep, extract │      │ scapy replay       │
   └─────────────────┘      └─────────────────┘      └────────────────────┘
```

| VM       | Hostname | IP           | MAC                 |
|----------|----------|--------------|---------------------|
| target   | target   | 10.13.37.10  | 52:54:00:13:37:10   |
| dumper   | dumper   | 10.13.37.20  | 52:54:00:13:37:20   |
| attacker | attacker | 10.13.37.30  | 52:54:00:13:37:30   |

Change these in `common/lib.sh` (one place) if you re-address the lab.

## Two boot modes

- **provision** — adds a user-mode NAT nic so cloud-init can `apt install` and
  build tools. Run once per VM. The guest firewall limits that nic to public
  HTTP/HTTPS + QEMU's DNS; the host (`10.0.2.2`), private LANs and cloud
  metadata stay blocked.
- **lab** — isolated hub nic only. No internet. This is the sandboxed mode
  students use.

## Signaling / media (protocol facts, not a walkthrough)

> Protocol-level reference so capture filters and tooling line up. It names
> protocols, ports and techniques — not commands, credentials, keys or flags.
> Student guidance is in [HINTS.md](HINTS.md); solve steps are instructor-only
> (`target/FLAGS.md`).

- **SIP** on UDP/5060, cleartext (so recon + enumeration are in scope).
- **SRTP keying = BOTH paths are in scope** (train both; the harder one is worth
  more):
  - **SDES (Stage 3)**: the media master key is exchanged in the SDP over
    cleartext SIP, so it is recoverable from the signaling.
  - **DTLS-SRTP (Stage 4)**: the key is negotiated inside the handshake with
    forward secrecy, so it is **not** in the signaling and cannot be
    brute-forced. There is **no planted key leak** — the realistic weakness is
    that the certificate the handshake trusts is advertised in the
    cleartext, unauthenticated SIP/SDP, which an on-path attacker controls.
- **CTI** is read here as **Asterisk AMI** (TCP/5038) and/or **ARI** (HTTP
  8088/8089). The capture filter records these when they are in cleartext.
- **Audio codec** is **PCMU (G.711 µ-law), 8 kHz** for media extraction.
