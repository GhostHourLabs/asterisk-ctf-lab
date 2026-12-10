# GhostHourLabs.github.io — Design Document

**Project:** Browser-based simulation front-end for the Asterisk PBX CTF
**Owner:** GhostHourSec / GhostHourLabs
**Status:** Design draft for review (not yet built)
**Repo (to create):** `GhostHourLabs/GhostHourLabs.github.io`

---

## 1. Purpose

A pure static **GitHub Pages** site that gives students a browser-accessible way to
learn and practice the Asterisk PBX CTF techniques **without** running the full QEMU
VM lab. It is a **simulation / teaching layer**, not the real lab — it reproduces the
*skills* (command flow, what the tools output, what to look for) against scripted,
canned data baked into the page.

Two audiences:

1. **Students who can't run the VM lab** (no virtualization, Chromebooks, workshop
   laptops) — they get the full learning path in a terminal emulator in the browser.
2. **Everyone, as a landing page** — org front door, links to the real repo, the
   runbook, and the live CTFd scoreboard.

It also acts as the **phone-home endpoint**: the CTFd/analyzer side (built in a
separate thread) encrypts and publishes beacon data; this site decrypts/parses and
displays it. (See §6 — this needs coordination.)

Inspiration for the look: `z-a-p-p-i-t.github.io` — a terminal-window desktop that
lives in the browser. We take the *aesthetic* (draggable terminal windows on a dark
desktop), not the content.

---

## 2. Hard constraints

- **Pure static.** HTML/CSS/JS only. No server, no build step required to deploy
  (plain files on `main` / `gh-pages`). A tiny optional build (bundling challenge
  JSON) is acceptable but the shipped site must be static.
- **No secrets in the repo.** Flag values are **hashed** (SHA-256) client-side and
  only the hashes ship — a student's `submit` is hashed and compared, so the plain
  flags never appear in page source. (The real answer key stays in the private lab.)
- **Offline-capable.** Everything a student needs is in the page; no external API
  calls during a challenge.
- **No real attacks.** Nothing here touches a real host. The "network" is a canned
  data model in JS.

---

## 3. Information architecture

```
GhostHourLabs.github.io
│
├── Desktop (the whole viewport = a simulated OS desktop)
│   ├── Top bar: GHOSTHOURSEC // LABS · clock · session/score chip · links
│   ├── Dock / launcher: one icon per org repo + per CTF module
│   │
│   ├── Window: "asterisk-ctf-lab"  ← primary, opens by default
│   │   ├── Left pane  : mission brief + stage ladder (1→5) + progress
│   │   └── Right pane : interactive terminal (the core experience)
│   │
│   ├── Window: "scoreboard"        ← live CTFd link + phone-home beacon feed
│   ├── Window: "field-manual"      ← help / cheat-sheet / tool reference
│   └── (future) one window per additional org repo
│
└── Fallback: a plain scrollable page for mobile / no-JS (links + text brief)
```

Windows are **draggable, focusable, minimisable** (traffic-light buttons). State
(which windows open, positions, progress) persists in `localStorage` per browser.

---

## 4. The simulated terminal (core)

A JS terminal emulator (custom, ~small; or `xterm.js` from a CDN) with a command
parser. The "machine" the student is on is the **attacker box**; a `connect dumper`
switches context, mirroring the real lab's two-box flow.

### Command set (maps 1:1 to the real lab tools)

| Command | Simulates | Teaches / reveals |
|---|---|---|
| `help`, `man <tool>` | — | guidance |
| `nmap --script sip-methods 10.13.37.10` | nmap SIP scan | open UDP/5060, methods, **User-Agent banner → Stage 1 flag** |
| `svmap 10.13.37.0/24` | sipvicious | discovers the PBX at `.10` |
| `svwar -e100-130 10.13.37.10` | extension enum | valid exts incl. 120/121 |
| `svcrack -u120 -d wordlist 10.13.37.10` | digest brute | cracks a weak secret |
| `ami-connect admin amp111` | AMI login (5038) | watch events → **Stage 2 flag** in a `UserEvent` beacon |
| `start-capture` / `stop-capture` (on dumper) | tcpdump | produces `lab.pcap` |
| `sip-summary lab.pcap` | tshark | shows SDP; **`a=crypto` SDES key** for ext 700; notes 121 uses DTLS |
| `srtp-crack lab.pcap` | SDES decrypt | uses the crypto key → `decrypted.pcap` |
| `extract-media decrypted.pcap` | RTP→WAV | yields `stream-0.wav` |
| `transcribe stream-0.wav` | local STT | prints the spoken line → **Stage 3 (SDES) flag** |
| `mitm` (guided) | ARP-spoof + DTLS MITM | walks the Stage 4 concept; cert-swap on cleartext SDP → keys → **Stage 4 flag** |
| `hashcat -m 11400 sip.hash` | SIP-auth pivot | alt Stage 4 path (crack ext 121, dial 701) |
| `sip-replay msg.pcap` | replay MESSAGE/UNLOCK | **Stage 5 flag** |
| `submit FLAG{...}` | — | hashes + checks, awards points, updates ladder |
| `score` / `hints <stage>` | CTFd mirror | shows local score + hint ladder (point cost shown) |

Outputs are **canned but faithful** — real-looking SIP headers, SDP with a genuine
`a=crypto` line, tshark-style summaries, a transcript. The *reasoning* a student does
(spot the banner, find the key line, chain capture→decrypt→listen) is identical to the
VM lab; only the execution is scripted.

### Simulation model

A single `lab-data.json` (shipped with the page) defines: hosts, extensions, the
scripted call flows (700 = SDES, 701 = DTLS), SDP bodies, the "audio transcript"
strings, the hint ladders, and **SHA-256 hashes** of each flag. The terminal reads
this model; no logic needs the plaintext flags.

### Stage ladder (mirrors `challenges.yaml`)

1. Recon — SIP UA banner
2. CTI signaling — AMI `UserEvent` beacon
3. SRTP via SDES (easy) — key in SDP → decrypt → listen
4. SRTP via DTLS-SRTP (hard) — MITM concept or creds pivot
5. Replay (bonus) — SIP `MESSAGE` body `UNLOCK`

Points, dynamic decay, and hint costs mirror the CTFd config so the browser lab and
the real scoreboard teach the same economy.

---

## 5. Visual design

**Aesthetic:** professional offensive-security console. Dark, high-contrast,
monospace, restrained neon. Not "hacker movie" clutter — clean, legible, grid-aligned.

- **Palette** (dark, the only theme):
  - Background desktop `#0a0e14`, window body `#0d1117`, panels `#111722`
  - Borders / chrome `#1f2733`
  - Text `#c9d4e3`, dim `#5b6778`
  - Terminal green `#3ecf8e` (primary), cyan `#39b6ff` (links/prompts)
  - Accent magenta `#ff4d9d` (brand, alerts), amber `#ffb454` (warnings/hints)
  - Flag/success green glow; error red `#ff5c66`
- **Type:** `JetBrains Mono` (Google Fonts) for terminal + UI; optional `Inter` for
  prose in the brief pane.
- **Chrome:** window title bars with three dots (magenta/amber/green), subtle 1px
  borders, faint scanline/grid texture on the desktop background, soft shadow on
  focused window.
- **Brand:** `GHOSTHOURSEC` wordmark top-left with a small ghost/clock glyph;
  `// LABS` suffix. Footer: "Authorized educational lab only."
- **Motion:** typed-output animation in the terminal, cursor blink, gentle window
  focus transitions. Nothing gratuitous; respect `prefers-reduced-motion`.
- **Responsive:** on narrow screens the desktop collapses to a single full-width
  stacked view (brief → terminal), windows become sections.

---

## 6. Phone-home / scoreboard integration (needs coordination)

The separate thread is building an **encrypted phone-home** mechanism for the CTFd
scoreboard. This site is to **receive and display** that data. Because the site is
static (no backend), the realistic options are:

- **A (recommended):** the analyzer/CTFd side periodically writes an **encrypted
  JSON blob** to a known path in this repo (committed, or to a `data/` branch).
  The page `fetch()`es it and **decrypts client-side** with a key the instructor
  pastes in (or a public-readable feed if the data is non-sensitive). Fully static,
  no CORS issues (same origin).
- **B:** the page reads a **public read-only endpoint** the scoreboard exposes
  (if one exists) — but CSP/CORS and "no backend" make A cleaner.
- **C:** manual — instructor drops an export file; page renders it.

**Open question for the other thread:** what is the exact shape of the phone-home
payload (fields, encryption scheme, where it's published)? The scoreboard window
here will render: active sessions, last beacon time, per-team stage progress, and a
decrypted "beacon log". I'll stub this with mock data until that contract is fixed.

---

## 7. Deliverables & phasing

1. **This design doc + a clickable mockup** ← current deliverable (review gate).
2. On approval: create `GhostHourLabs/GhostHourLabs.github.io`, scaffold the static
   site (index.html, css, js, lab-data.json, assets), enable Pages.
3. Wire Stages 1–3 fully interactive; Stage 4 as guided concept + creds pivot;
   Stage 5 replay.
4. Scoreboard window: link to live CTFd + beacon feed (pending the phone-home
   contract).
5. Anti-cheat note: the GitHub Pages sim needs its **own** anti-cheat posture —
   flags are hashed so source-diving doesn't reveal them, but a determined student
   can read the hashes; treat the browser lab as **practice/teaching**, with the
   *scored* event run against the real VM lab + CTFd. (Flagged in project memory as
   "different anti-cheat needed.")

## 8. Open questions for Kimi

1. Is the browser sim **scored** (ties into CTFd) or **practice-only**? This decides
   how hard we fight source-diving.
2. Phone-home payload shape + whether its data is sensitive (drives §6 A vs C).
3. Should every org repo get a window, or just `asterisk-ctf-lab` for now?
4. Keep flags identical to the VM lab, or use a separate flag set for the browser sim?
