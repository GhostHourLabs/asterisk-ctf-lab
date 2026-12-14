# Threat model

> Who the attacker is, where they start, what separates the segments, and what
> each step costs them to cross. This is the design contract the two scenarios
> in [`SCENARIOS.md`](SCENARIOS.md) are built on. It is deliberately explicit so
> the lab stays *realistic* (earned access, real trust boundaries) rather than a
> click-through.

## Segments & trust boundaries

The lab has two isolated layer-2 segments, each a QEMU socket-multicast hub.
They share no broadcast domain; the **only** machine on both is `voiceops01`.

```
   OFFICE LAN  10.13.20.0/24                 VOICE VLAN  10.13.37.0/24
   (corporate user net)                      (phone/PBX net)
   ┌───────────────────────────┐             ┌───────────────────────────────┐
   │ attacker .30 (red-team)    │             │ target  .10  Asterisk PBX      │
   │ office01 .50 (workstation) │             │ dumper  .20  capture host      │
   │ voiceops01 office0 .40 ────┼──[bastion]──┼──── voiceops01 voice0 .40      │
   └───────────────────────────┘    ▲        └───────────────────────────────┘
                                     │
                     TRUST BOUNDARY  │  voiceops01 enforces it:
                     FORWARD = drop (no transit routing)
                     office→bastion SSH only (vulnerable profile)
```

| Boundary | Enforced by | Vulnerable profile | Hardened profile |
|----------|-------------|--------------------|------------------|
| Internet → any lab VM | hypervisor (no WAN NIC in `lab` mode) | closed | closed |
| office01 → off-box | `office01` nftables (`office-firewall.sh`) | egress only to the bastion | — |
| office LAN → voiceops01 | `voiceops01` nftables (`voiceops-firewall.sh`) | SSH open to whole office LAN (broad ACL) | SSH only from a mgmt host |
| office LAN → voice VLAN | `voiceops01` FORWARD policy | drop (must pivot *through* a shell) | drop |
| voiceops01 → voice VLAN | `voiceops01` OUTPUT policy | allowed | restricted to voice VLAN |

The voice VLAN itself is a **hub**: every host sees every frame (needed by the
dumper). That is intra-segment and unchanged from the original lab.

## Attacker start positions

| Scenario | Starts on | Starts as | Given (assumed) | Everything else |
|----------|-----------|-----------|-----------------|-----------------|
| **Voice foothold** | voice VLAN (`attacker .30`) | root on own box | direct L2 access to the PBX | earned (recon → … → replay) |
| **Assumed breach** | office LAN (`attacker .30`) | root on own box + an unprivileged shell on `office01` (`analyst`) | a phished foothold on one office workstation | **everything** — credential access, the pivot, voice-VLAN reach, and all voice stages — is earned |

In the assumed-breach track the attacker box sits on the **office** LAN, *not*
the voice VLAN, so it cannot touch the PBX until it has crossed the boundary.

## Attack prerequisites (what each step requires)

Assumed-breach chain — each row is impossible until the row above is done:

1. **Foothold** — shell on `office01` as `analyst` (handed). Prereq: none.
2. **Credential access** — read the `helpdesk`-owned deploy secret. Prereq:
   exploit the helpdesk agent's path-traversal (LFI) to read files `analyst`
   cannot. The agent is non-root, so this yields secrets, not root.
3. **Pivot** — land a shell on `voiceops01`. Prereq: the deploy key from step 2
   **and** the broad SSH ACL (vulnerable profile) that lets the office LAN reach
   the bastion.
4. **Voice-VLAN reach** — speak to the PBX. Prereq: a shell on `voiceops01`
   (step 3) to originate from / tunnel through. The office LAN alone cannot
   route here (FORWARD = drop).
5. **Voice stages** — recon, CTI, SRTP (SDES/DTLS), replay. Prereq: voice-VLAN
   reach. These are the *same* stages as the voice-foothold track, now reached
   through the bastion instead of directly.

Hardening any one boundary in the table breaks the chain at that row; see
[`DEFENDER.md`](DEFENDER.md) for the verification that the path is closed.

## Containment (why this is safe to run)

- No VM has an internet route in `lab` mode (hypervisor-enforced).
- The office01 helpdesk flaw is **file read, not code execution**, and the
  service runs as a non-root, `NoNewPrivileges` account.
- `voiceops01` does **not** route (`ip_forward=0`, FORWARD drop): compromising
  it is a deliberate pivot, never accidental transit.
- All credentials/keys here are lab-only and committed on purpose as planted
  loot. Never attach any of this to a real network.
