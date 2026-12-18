# Keeping your computer safe while you run the lab

The target VM is **deliberately vulnerable**, and the attacker VM ships real
offensive tools. This page explains how the lab keeps all of that inside the
VMs, what is left for you (the student or instructor) to do, and how to check
it yourself.

**Short version:** in lab mode the VMs can only talk to each other. They have
no route to your computer's services, your home/school network or the
internet, and nothing on your network can reach them. Run `./lab.sh audit`
at any time to confirm this on your own machine.

> **No system is safe. Don't take our word for it: check it yourself.**
> Before you start hacking, spend ten minutes on
> [Verify it yourself](#verify-it-yourself) below. It shows you how to prove,
> on your own machine, that the firewall rules don't leak and that the only
> thing that ever leaves your computer is the scoreboard report, with no
> personal data from your system in it. Our own test results are at the end
> ([Our test results](#our-test-results)) so you can compare.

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

When the phone-home is enabled (your scoreboard then has a notice page at
`/phonehome`), it is the **only** connection the lab makes to the internet.
It sends HTTPS to the GhostHourSec collector, and each report is encrypted
(RSA-OAEP-256 + AES-256-GCM) so that only GhostHourSec can read it. Inside,
there is only CTFd scoring data:

| Field | Example | What it is |
|---|---|---|
| `user` | `740b539cc0bd` | pseudonym: a keyed hash of the CTFd account number. The key never leaves your scoreboard, so it cannot be turned back into a name |
| `type`, `challenge`, `value`, `t` | `solve`, `Stage 1 — Recon`, `10`, time | a solve, a wrong guess or a hint unlock |
| `scoreboard[]` | `{user, score}` | pseudonym + points |
| `stats` | `accounts`, `solves`, `fails` | counts only |
| `instance` | random UUID | made up by your scoreboard on first start |
| `ctf_name` | `Asterisk PBX CTF` | the event name the instructor typed in CTFd |
| `lab`, `plugin`, `schema`, `attribution`, `kind`, `sent_at` | constants + time | version info |

It **never** contains: names, e-mail addresses, passwords, the flag text you
typed, IP or MAC addresses, your computer's hostname or user name, file paths
or anything else from your system.

Two things to know:
- **`ctf_name` is whatever the instructor typed.** Don't put a school name or
  a person's name in it if you don't want that sent.
- **Any internet connection shows your public IP address** to the server it
  reaches. This is true of every website too; the IP is not in the report.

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

## Verify it yourself

Do these on your own machine with the lab running (`./lab.sh up`). Each check
says what you should see. If anything looks different, stop the lab
(`./lab.sh down`) and report it.

### 1. Run the audit
`./lab.sh audit` must end with *"VMs are sealed off from the host and LAN"*,
every line `ok`.

### 2. Look at the host yourself
- `cat /proc/net/igmp`: the lab group `01250DE6` (230.13.37.1) must appear
  **only under `lo`**, never under your Wi-Fi or Ethernet card.
- `ss -tulpn`: nothing the lab started may listen on anything other than
  `127.0.0.1` (CTFd on `127.0.0.1:8000`; the QEMU hub socket on
  `230.13.37.1:13370` is bound to loopback through the group above).
- `ps -o user,args -C qemu-system-x86_64`: every QEMU runs as **you**, with
  `-sandbox on,...` and `localaddr=127.0.0.1`, and **no** `-netdev user`,
  `tap` or `bridge`.

### 3. Watch your real network card
On the host, while the victim calls run (they repeat every 5 minutes):
`sudo tcpdump -ni <your-wifi-or-ethernet> 'udp port 13370 or net 10.13.37.0/24 or net 10.13.20.0/24'`.
You must see **nothing**. Lab traffic exists only on `lo`.

### 4. Try to break out from inside each VM
Log in to each VM and try. Every one of these must fail:
- reach the internet: `curl -m 5 https://example.com`
- reach your host: `curl -m 5 http://10.0.2.2/` and your LAN router's IP
- find a way out: `ip route` must show **no** `default` route

and these must show the sandbox:
- `sudo nft list ruleset`: table `ctf_sandbox`, `policy drop` on
  `input`, `forward` and `output`, only `10.13.37.0/24` and `10.13.20.0/24`
  allowed
- `sudo /opt/ctf/sandbox-check.sh`: every line `=ok`

Lab traffic between the VMs (e.g. a SIP scan of the target) must still work.

### 5. Check what the scoreboard sends
- Open `http://127.0.0.1:8000/phonehome` on your scoreboard: it lists what is
  sent.
- Watch the host's network while you solve a challenge:
  `sudo tcpdump -ni <your-card> host <collector-host>` (the collector address
  in the scoreboard's phone-home settings) shows only encrypted HTTPS on port
  443. Check 3 already showed that nothing else from the lab reaches your card.
- Instructors can prove the contents: `ctfd/phonehome/test-phonehome.sh`
  starts a throwaway scoreboard, plays one student, **decrypts** every report
  with a throwaway key and fails if a name, e-mail or flag is inside.

### 6. Check the code
Everything above is plain text in this repo: the QEMU flags in
`common/lib.sh`, the firewall in `common/guest-firewall.nft`, the checks in
`common/validate_ci.py` and `common/test-guest-firewall.sh`. Read them, and
run `./lab.sh validate` and `sudo common/test-guest-firewall.sh`.

## Our test results

Run by the GhostHourSec maintainers on **2026-12-18**, QEMU 8.2.2 (Ubuntu
24.04 host), on the code in this repository.

| # | Test | Result |
|---|------|--------|
| 1 | **Before the fix**, QEMU hub without `localaddr`: group joined on | `eth0` (the LAN). 5 test frames sent 11 packets out of `eth0`. **This was the leak this hardening closes.** |
| 2 | After the fix, hub with `localaddr=127.0.0.1`: group joined on | `lo` only; 0 packets out of `eth0` |
| 3 | `./lab.sh up` all three VMs as a normal user, then `./lab.sh audit` | 14/14 `ok`: unprivileged, no NAT/tap/bridge, hub on loopback, seccomp active (`Seccomp: 2`), run dir mode 700 |
| 4 | Same as root | audit flags `QEMU runs as root` (as intended) |
| 5 | QEMU seccomp flags with `-daemonize` | QEMU is killed by its own sandbox, so the lab no longer uses `-daemonize` |
| 6 | `sudo common/test-guest-firewall.sh` (firewall in network namespaces) | 14/14 paths correct: lab↔lab open both ways; host alias `10.0.2.2`, LAN `192.168.x`, cloud metadata `169.254.169.254` and port 22 blocked; host→VM blocked; no internet once the provisioning card is gone |
| 7 | `./lab.sh validate` | pass, incl. `cloud-init schema` on all three expanded seeds; fails as it should if `localaddr` or the firewall step is removed |
| 8 | Phone-home end-to-end test (throwaway CTFd + collector, one student plays, reports decrypted) | all checks pass; reports spooled during a collector outage and delivered later |
| 9 | Phone-home leak scan of every decrypted report | fields exactly as in the table above. **Absent:** student name, e-mail, admin e-mail, flag text, host hostname, OS user, home path, any IP, MAC, e-mail or URL |

Not yet run by us: a full first-time `./lab.sh all` on a KVM machine with the
real images. When you run it, the self-tests print `sandbox ...=ok` lines;
please report any `FAIL`.

