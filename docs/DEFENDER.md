# Defender guide (blue-team view)

The blue-team half of the `fullchain` scenario: what the attack *looks like* in
logs, how to close each boundary, and how to **prove** the pivot chain no longer
completes. Pairs with [`THREAT_MODEL.md`](THREAT_MODEL.md) (the boundaries) and
[`SCENARIOS.md`](SCENARIOS.md) (the attack).

## Log indicators

| Step | Where | What you see |
|------|-------|--------------|
| Helpdesk LFI (credential access) | `office01`, helpdesk agent / `journalctl -u ctf-helpdesk` | GET requests whose `?file=` climbs out of `/var/log/helpdesk` (`../../opt/helpdesk/deploy/...`). Repeated 200s on paths outside the log store. |
| office01 egress attempt | `office01`, dropped packets | in `lab` mode anything outbound except to `10.13.20.40` is dropped by `office-firewall.sh`. Add `log` to the output chain to see attempts. |
| Pivot SSH to bastion | `voiceops01`, `journalctl -u ssh` / `/var/log/auth.log` | `Accepted publickey for svcdeploy` from an office-LAN source (`10.13.20.x`) — a deploy key authenticating *interactively*, not from the nightly job host. |
| Tunnel / voice-VLAN reach | `voiceops01` | `sshd` channels opening forwarded connections; new flows from `voice0` toward `10.13.37.10` (SIP/AMI) originated by `svcdeploy`. |
| Voice stages | `dumper` capture, `target` Asterisk logs | same indicators as Track A (SIP scans, AMI logins, SRTP). |

The tell that distinguishes attack from the legitimate nightly sync: the deploy
key is meant to run **non-interactively from one job host**. An interactive
`svcdeploy` session, sourced from a *user* desktop, is the anomaly.

## Remediation (per boundary)

1. **Bastion management ACL (the highest-leverage fix).** The vulnerable profile
   accepts SSH from the entire office LAN. Restrict it to a dedicated management
   host:
   ```bash
   # on voiceops01
   sudo /opt/ctf/voiceops-harden.sh          # ssh only from the mgmt host; office LAN blocked
   ```
2. **Deploy credential hygiene.** The key should be `from=`-pinned to the sync
   job host in `authorized_keys`, non-interactive (`command=`, `restrict`), and
   never readable by a network-facing service. (In the lab the key is planted as
   loot; in a real build, pin and scope it.)
3. **Helpdesk agent.** The root cause is unauthenticated arbitrary file read by a
   service account holding secrets. Patch the traversal (canonicalise + contain
   to the log root), authenticate the tool, and stop co-locating deploy secrets
   with a network service.
4. **Segmentation.** Keep `net.ipv4.ip_forward=0` and FORWARD=drop on the
   bastion so it can never become a transit router.

## Verify the path is closed

After hardening, the attacker must fail at the pivot. Confirm it:

```bash
# 1) From office01 (or the attacker's office foothold), the bastion SSH port
#    must no longer be reachable:
#      a connection to 10.13.20.40:22 should now time out / be refused.
#
# 2) On voiceops01, confirm the ruleset:
sudo nft list ruleset | sed -n '/table inet bastion/,/}/p'
#    input chain must accept tcp/22 ONLY from the mgmt host, not the office LAN.
#
# 3) The bastion still does not route:
cat /proc/sys/net/ipv4/ip_forward        # -> 0
#    and FORWARD policy is drop.
#
# 4) End-to-end: re-run the fullchain attack from step "pivot". It must stop at
#    the bastion — no svcdeploy shell, therefore no voice-VLAN reach, therefore
#    none of the voice flags are obtainable via this path.
```

A green result is: office-LAN → bastion SSH refused, `ip_forward=0`, FORWARD
drop, and the voice flags unreachable through the office chain. The voice VLAN
itself (Track A, direct access) is unaffected — hardening the office→voice path
does not change the PBX's own posture.

## Reset to vulnerable (to re-run the exercise)

```bash
sudo /opt/ctf/voiceops-firewall.sh        # restore the broad ACL
# or simply reboot voiceops01 in lab mode: the vulnerable profile is applied at boot.
```
