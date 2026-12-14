# Scenarios (two tracks)

The lab ships two tracks over the same Asterisk PBX. They **converge**: once a
player reaches the voice VLAN, the voice stages (recon → CTI → SRTP → replay)
are identical. Only the *access path* differs, and so does the difficulty.

Pedagogy (unchanged from the rest of the lab): realistic, minimal hand-holding,
no click-and-play, no broken configs. The briefs below set the scene and the
objective; they do **not** hand out commands. Point players at tool docs, not
walkthroughs. Flag values live in [`FLAGS.md`](FLAGS.md).

---

## Track A — Voice foothold  *(default profile: `voice-foothold`)*

**This is the original 3-VM lab, relabelled.** Nothing about it changed.

- **Profile:** `voice-foothold` (default) — `target`, `dumper`, `attacker`.
- **Start:** the red-team box (`attacker 10.13.37.30`) is already on the voice
  VLAN, with direct layer-2 access to the PBX.
- **Premise:** you have plugged into the voice VLAN (a rogue port, a compromised
  softphone subnet). The PBX is in front of you.
- **Objective:** recon the SIP service, read the CTI signalling, crack both SRTP
  keying paths (SDES easy, DTLS-SRTP hard), extract and replay the message.
- **Variants:** the PBX is the vulnerable target; hardening it (SIPS/TLS,
  fingerprint pinning, AMI off the wire) is discussed in the voice-stage docs.

Run it exactly as before:

```bash
./lab.sh all            # or: LAB_PROFILE=voice-foothold ./lab.sh all
```

---

## Track B — Assumed breach  *(profile: `fullchain`)*

**The realistic enterprise path.** You do not start on the voice VLAN — you have
to earn your way onto it through a corporate office LAN and a voice-ops bastion.
This is the "Nite Team 4 but more real-world" chain GhostHourSec asked for.

- **Profile:** `fullchain` — adds `office01` and `voiceops01`; moves the attacker
  box onto the **office** LAN (`10.13.20.30`).
- **Start / assumed breach:** you have a single unprivileged foothold —
  shell on `office01` as `analyst` (lab credential `analyst` / `analyst`). That
  is the *only* thing you are given. Treat it as the result of a phish.
- **The wall:** the office LAN (`10.13.20.0/24`) is firewalled off from the voice
  VLAN (`10.13.37.0/24`). The PBX is **not** reachable from where you stand.

### Objectives (each gated on the last — see `THREAT_MODEL.md`)

1. **Enumerate the office host.** From the `analyst` shell, find what is running
   locally and what one neighbour you can reach. There is an internal IT
   "helpdesk" asset-log service on this box.
2. **Credential access (FLAG — office foothold).** The helpdesk service runs as
   a more-privileged account and holds the voice team's deploy secrets. It has a
   classic file-handling flaw. Use it to read what `analyst` cannot. *Lesson:
   why an unauthenticated internal tool that reads arbitrary files is a
   credential-exposure, not a curiosity.*
3. **Pivot to the bastion (FLAG — pivot).** The loot points at `voiceops01`, the
   voice-ops bastion, and the office LAN can reach its management service (an
   over-broad ACL). Use the stolen deploy credential to land a shell there.
   *Lesson: bastions concentrate trust; a flat management ACL turns one phished
   desktop into voice-infrastructure access.*
4. **Reach the voice VLAN.** The bastion is dual-homed; from it the PBX is
   reachable, though it never was from the office LAN. Carry your tooling across
   (the bastion does not route for you — you pivot/tunnel through the shell you
   just got). *Lesson: segmentation only holds if the boundary host does not
   route and its own access is tight.*
5. **Voice stages — converge with Track A.** With voice-VLAN reach, run recon,
   CTI analysis, SRTP (SDES + DTLS-SRTP), extraction and replay exactly as in
   Track A, now sourced through the bastion.

### Vulnerable vs hardened

`fullchain` boots **vulnerable** (playable). The defender exercise flips each
boundary to its hardened variant and proves the chain no longer completes:

| Control | Vulnerable (default) | Hardened |
|---------|----------------------|----------|
| helpdesk agent | path-traversal file read, runs as service user | would be patched / path-contained (out of scope of the fw toggle) |
| bastion SSH ACL | open to the whole office LAN | `voiceops-harden.sh` → mgmt host only |
| office01 egress | mgmt path only (already contained) | unchanged |

See [`DEFENDER.md`](DEFENDER.md) to apply and verify hardening.

```bash
LAB_PROFILE=fullchain ./lab.sh all      # or: ./lab.sh --profile fullchain all
```

---

## Which to run

- Teaching VoIP attacks against a PBX you can already see → **Track A**.
- Teaching the full enterprise kill-chain (initial access → credential access →
  lateral movement → segmentation bypass → objective) → **Track B**.

Track B is strictly a superset of reachability: it ends where Track A begins, so
a cohort can do B to *get to* the voice VLAN, then follow the Track A voice-stage
material unchanged.
