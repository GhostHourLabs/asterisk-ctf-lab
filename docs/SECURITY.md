# Keeping your computer safe while you run the lab

The target VM is **deliberately vulnerable**, and the attacker VM ships real
offensive tools. This page explains how the lab keeps all of that inside the
VMs, what is left for you (the student or instructor) to do, and how to check
it yourself.

**Short version:** in lab mode the VMs can only talk to each other. They have
no route to your computer's services, your home/school network or the
internet, and nothing on your network can reach them. Run `./lab.sh audit`
at any time to confirm this on your own machine.

## The layers

| # | Layer | What it stops | Where |
|---|-------|---------------|-------|
| 1 | **One NIC, hub only** | In lab mode each VM has exactly one network card: the QEMU socket-multicast hub. No user-mode NAT (`-netdev user`/SLIRP), no tap, no bridge, so there is no path to the host or the internet at all. | `net_args` in `common/lib.sh` |
| 2 | **Hub pinned to loopback** | QEMU's multicast hub is bound to `127.0.0.1` (`localaddr=`), so lab frames never leave your machine and nobody on your LAN can join or inject into the lab segment. | `LAB_MCAST_LOCALADDR` in `common/lib.sh` |
| 3 | **QEMU seccomp sandbox** | QEMU runs with `-sandbox on,obsolete=deny,elevateprivileges=deny,spawn=deny,resourcecontrol=deny`, which limits what a VM escape could do on the host (no new processes, no privilege gain). | `hardening_args` in `common/lib.sh` |
| 4 | **Unprivileged QEMU** | VMs run as your normal user, never root. `lab.sh` warns if started as root. | `check_not_root` |
| 5 | **Private run state** | `~/asterisk-ctf/` (monitor sockets = full VM control, serial logs = flags) is mode `700`. | `ensure_dirs` |
| 6 | **In-guest default-deny firewall** | Every VM loads an nftables ruleset before its network starts: policy DROP on input, output and forward; only the lab segments `10.13.37.0/24` and `10.13.20.0/24` are allowed. | `common/guest-firewall.nft` |

Layers 1 and 2 are the real boundary. Layer 6 is defence in depth: a student
has root on the attacker VM and can change its firewall, but even then there
is no network card that leads anywhere except the other lab VMs.

### What about the scoreboard phone-home?

No VM needs it. The encrypted phone-home is a CTFd plugin that runs in the
**CTFd container on the host** (Docker), not in any VM. So the VMs get no
outbound exception at all: not for HTTPS, not for DNS.

CTFd itself listens on `127.0.0.1:8000` by default (`CTFD_BIND` in
`ctfd/.env`). Only change that to a LAN address if you mean to share one
scoreboard with a classroom, and then do it on a trusted network.

### The one-off provisioning boot

`./lab.sh provision` (part of `./lab.sh all`) gives each VM a temporary
user-mode NAT card so cloud-init can install packages. Only the lab's own
cloud-init runs during that boot, and the VM powers itself off when done.
Even then, once the firewall is up (the first step of provisioning) that card
may only reach public addresses on HTTP/HTTPS plus QEMU's built-in DNS
resolver. It is blocked from:

- `10.0.2.2`, QEMU's alias for **your computer's own services**,
- private LANs (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), CGNAT,
- link-local and cloud metadata (`169.254.169.254`), multicast and reserved space.

The provisioning card does not exist in lab mode. If `./lab.sh audit`
ever reports "has a host-reaching NIC", a VM was left in provision mode:
`./lab.sh down <vm> && ./lab.sh up <vm>`.

## What you should do on the host

The lab is sealed off on its own, but a vulnerable-by-design lab deserves a
careful host:

1. **Run as your normal user**, never with `sudo ./lab.sh ...` (only
   `./lab.sh deps` asks for sudo, to install packages). Add yourself to the
   `kvm` group for speed.
2. **Prefer a dedicated or trusted network.** A home network, a lab VLAN or an
   offline machine is ideal. Avoid running the lab on a shared/public network
   while you also expose CTFd to the LAN.
3. **Keep your host firewall on.** The lab does not open any listening port on
   the host apart from CTFd on `127.0.0.1:8000`. A default-deny inbound host
   firewall costs nothing, for example:
   - Ubuntu/Debian: `sudo ufw default deny incoming && sudo ufw enable`
   - Fedora: `firewalld` is on by default; keep the default zone.
   Loopback traffic (which is all the lab uses) is not affected.
4. **Single-user machine.** Other local users on the same computer could join
   the loopback multicast group. Run the lab on a machine you do not share
   with untrusted users.
5. **Keep QEMU up to date** (`sudo apt upgrade`), since VM escapes are fixed
   through QEMU updates.
6. **Do not add networking.** Do not add `-nic user`, `-netdev tap`/`bridge` or
   port forwards to the run scripts. `./lab.sh validate` fails if lab mode is
   given any host-reaching network.

## How to check it yourself

```bash
./lab.sh up          # ends with the audit
./lab.sh audit       # run any time while the VMs are up
```

The audit reads what is actually running on your machine (`/proc`): that each
QEMU runs unprivileged with seccomp on, has no NAT/tap/bridge card, has its
hub pinned to loopback, that the lab multicast group is joined on `lo` only,
and that the run directory is private.

Inside each VM, the provisioning self-test also runs
`/opt/ctf/sandbox-check.sh` (firewall loaded, all three policies DROP, no
default route in lab mode). Its result is in the serial log and in
`./lab.sh verify`.

For developers, two checks need no VM:

```bash
./lab.sh validate                        # static: isolation + firewall wiring
sudo common/test-guest-firewall.sh       # behaviour: probes 14 paths through
                                         # the ruleset in network namespaces
```
