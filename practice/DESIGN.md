# GhostHourLabs browser practice range — Design

**Project:** Browser-based simulation front-end for the Asterisk PBX CTF
**Owner:** GhostHourSec / GhostHourLabs
**Served at:** `https://ghosthourlabs.github.io/asterisk-ctf-lab/practice/` (this repo's `practice/`)
**Status:** Built. Two tracks live.

---

## 1. Purpose

A pure-static GitHub Pages range that lets students practice the Asterisk PBX CTF
techniques in the browser, with **no QEMU VM**. It is a simulation / teaching layer —
a real virtual filesystem and shell driving scripted-but-faithful tool output. It
teaches the *reasoning* (spot the banner, find the key line, chain
capture→decrypt→listen, pivot across segments, then defend) identically to the VM lab;
only the execution is scripted. Practice only — the scored event runs on the real
QEMU lab + CTFd.

Pedagogy (Kimi): realistic (Nite-Team-4-like, real tools/protocols), minimal
hand-holding (`man <tool>` → real docs, no walkthrough), no click-and-play, no broken
configs, no commands in hints.

## 2. Two tracks (chosen on entry)

After the landing splash the student picks a track (switchable any time via **◳ track**
in the top bar; progress is shared where stages overlap, keyed by flag id).

### Track A — Voice foothold (core / direct)
The classic five stages, unchanged. Student starts on the **attacker** box (Kali,
`10.13.37.30`) on the voice hub next to the PBX, with the **dumper** (Debian,
`10.13.37.20`) for capture. Ladder: Recon → CTI → SRTP·SDES → SRTP·DTLS → Replay.

### Track B — Assumed breach (realistic)
Student starts on the **attacker** box in the **corporate segment only**
(`10.13.20.30`); the voice segment is not routable from there. Full ladder:

1. **Initial access** — office01 (`10.13.20.15`, Ubuntu) runs a vulnerable
   `rsupportd` "RemoteSupport" agent on tcp/7070. Its PING/DIAG host argument is
   passed to a shell unsanitised (OS command injection, CWE-78). Injecting a shell
   spawns an interactive session as the `support` service account.
2. **Discovery** — enumerate office01; `/opt/deploy/provision.sh` hardcodes the
   voice-ops jumphost password in cleartext (plus the discovery flag marker).
3. **Lateral move** — reuse the looted password (`sshpass -p … ssh voipadmin@10.13.20.9`)
   to reach **voiceops01**, the dual-homed voice-ops jumphost
   (office `10.13.20.9` / voice `10.13.37.9`). Once popped it is "owned" — later SSH
   back needs no password until the credential is rotated.
4–8. **Voice stages** — run from the jumphost against the PBX (`10.13.37.10`), reusing
   the existing Recon / CTI / SDES / DTLS / Replay logic verbatim. Capture still runs
   on the dumper (`ssh ctf@dumper` from the jumphost).
9. **Blue team** — see §4.

## 3. Networks & hosts (`lab-data.json` → `net`, `hosts`)

| Host | Office 10.13.20.0/24 | Voice 10.13.37.0/24 | Role |
|---|---|---|---|
| attacker | .30 (breach track) | .30 (voice track) | red-team box |
| office01 | .15 | — | vulnerable workstation (rsupportd) |
| voiceops01 | .9 | .9 | dual-homed jumphost (pivot) |
| dumper | — | .20 | SRTP/CTI capture |
| target (PBX) | — | .10 | Asterisk 18.9.0 (GHOSTHOUR-EDU) |

Reachability is enforced by segment: from the office segment the PBX/dumper are
unreachable (tools say "pivot through the voice-ops jumphost"); the jumphost reaches
both segments. The voice track behaves exactly as before.

## 4. Blue-team capstone (break the chain)

After exploiting, the student defends. Three indicators are seeded as real log/config
files to read (no answers spelled out):

- `office01:/var/log/rsupport.log` — the DIAG injection + shell spawn (`allow_diag_exec=yes`).
- `voiceops01:/var/log/auth.log` — password auth for `voipadmin` accepted **from** office01.
- `voiceops01:/etc/asterisk/pjsip_wizard.conf` — `dtls_verify=no`.

Three matching controls, each a real admin action on the right host:

1. `systemctl stop rsupportd` on **office01** — closes initial access.
2. `passwd voipadmin` on **voiceops01** — rotates the leaked credential (old password
   then fails; SSH re-login is blocked).
3. `pbxctl set 701 dtls_verify yes` on **voiceops01** — PBX now rejects unverified DTLS
   fingerprints (the DTLS MITM is blocked).

`harden` is a report-only posture check: it lists which controls are in place and only
releases the capstone flag once all three are applied. Re-running the attack after
hardening visibly fails.

## 5. Flags

Flags are **not** shipped in plaintext: each is base64-wrapped in `lab-data.json` and
surfaces only after the real recovery step; `submit` verifies a SHA-256. Shared voice
flags (recon/cti/sdes/dtls/replay) plus breach flags (foothold/discovery/lateral) and
the blue-team capstone (harden). Format `FLAG{...}`. Practice only — no points here.

## 6. Simulation engine (single file, `index.html`)

A per-box virtual filesystem (`/home`, `/opt/ctf/tools`, `/etc`, `/var/log`, `/proc`),
a real shell (ls cd cat grep find strings xxd head tail ps ss ip ifconfig id uname ping
which man, pipes `|` and redirection `>`), cross-box `ssh`/`scp`, and the CTF toolkit
(nmap, sipvicious, tshark, libsrtp, hashcat, sipexer, arpspoof, dtls-mitm) plus the
breach/blue tools (nc line-protocol client, sshpass, systemctl, passwd, pbxctl, harden).
Boxes are rebuilt per track; office01 has no offensive toolkit (it is a victim). State
and progress persist in `localStorage`.

## 7. Visual design / layout

Dark offensive-security console: splash → track picker → draggable-window desktop.
Top bar: brand, **⌂ console / ◳ track / ↩ splash** nav, repo/runbook/scoreboard links,
a **track chip** (voice foothold / assumed breach) and **practice N/total** chip. The
console window's brief pane and objective ladder re-render per track (5 stages vs 9,
blue-team stage styled in cyan). Field-manual window carries real-doc links for every
stage incl. the breach chain and the blue-team controls. Responsive down to a single
stacked column on narrow screens.
