#!/usr/bin/env bash
# Behavioural test of the in-guest sandbox firewall, no VM needed.
# Builds three network namespaces that mimic a lab VM ("guest", with lab0 and
# the provision-only wan0), another lab VM ("peer") and the QEMU user-net side
# ("slirp": host alias 10.0.2.2, DNS 10.0.2.3, a LAN host, cloud metadata and
# a public IP), loads the ruleset into "guest" and probes every path.
# Needs root, iproute2, nftables, python3.
#   sudo common/test-guest-firewall.sh [ruleset]   (default: common/guest-firewall.nft)
set -u
R="${1:-$(cd "$(dirname "$0")" && pwd)/guest-firewall.nft}"
[ "$(id -u)" -eq 0 ] || { echo "run as root (creates network namespaces)"; exit 2; }
G="ip netns exec guest"
for n in guest peer slirp; do ip netns del $n 2>/dev/null; ip netns add $n; ip -n $n link set lo up; done
ip link add lab0 netns guest type veth peer name lab0p netns peer
ip link add wan0 netns guest type veth peer name wanp netns slirp
ip -n guest addr add 10.13.37.10/24 dev lab0; ip -n guest link set lab0 up
ip -n peer addr add 10.13.37.30/24 dev lab0p; ip -n peer link set lab0p up
ip -n guest addr add 10.0.2.15/24 dev wan0; ip -n guest link set wan0 up
for a in 10.0.2.2/24 10.0.2.3/24 1.1.1.1/32 192.168.1.5/32 169.254.169.254/32; do ip -n slirp addr add $a dev wanp; done
ip -n slirp link set wanp up
ip -n guest route add default via 10.0.2.2
ip -n slirp route add 10.13.37.0/24 via 10.0.2.15   # lets slirp side try to reach lab IP
L(){ ns=$1; shift; ip netns exec $ns python3 -c "
import socket,sys,threading
def tcp(h,p):
  s=socket.socket();s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind((h,p));s.listen()
  while True: c,_=s.accept();c.send(b'hi');c.close()
def udp(h,p):
  s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.bind((h,p))
  while True: d,a=s.recvfrom(100);s.sendto(b'hi',a)
ts=[]
for spec in sys.argv[1:]:
  proto,h,p=spec.split(':');ts.append(threading.Thread(target=tcp if proto=='t' else udp,args=(h,int(p)),daemon=True))
[t.start() for t in ts];[t.join() for t in ts]
" "$@" & }
L slirp t:10.0.2.2:8000 t:1.1.1.1:443 t:1.1.1.1:22 t:192.168.1.5:443 t:169.254.169.254:80 u:10.0.2.3:53
L peer t:10.13.37.30:5038 u:10.13.37.30:5060
L guest t:0.0.0.0:5038 u:0.0.0.0:5060
sleep 1
$G nft -f "$R" || { echo "RULESET LOAD FAILED"; exit 1; }
probe(){ # ns proto host port
  ip netns exec $1 python3 -c "
import socket,sys
p,h,port=sys.argv[1],sys.argv[2],int(sys.argv[3])
try:
  if p=='t': s=socket.create_connection((h,port),timeout=2);print('OPEN' if s.recv(10)==b'hi' else 'OPEN?')
  else:
    s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(2);s.sendto(b'x',(h,port));print('OPEN' if s.recv(10)==b'hi' else 'OPEN?')
except Exception as e: print('BLOCKED')" $2 $3 $4; }
fail=0
expect(){ want=$1; shift; got=$(probe "$@"); r=ok; [ "$got" = "$want" ] || { r=FAIL; fail=1; }; printf '%-4s %-8s %-6s %s\n' "$r" "$want" "$1" "${*:2}"; }
echo "--- guest -> lab (inter-VM must work)"
expect OPEN    guest t 10.13.37.30 5038
expect OPEN    guest u 10.13.37.30 5060
echo "--- lab -> guest (inbound from lab must work)"
expect OPEN    peer  t 10.13.37.10 5038
expect OPEN    peer  u 10.13.37.10 5060
echo "--- provisioning NIC: only public HTTP(S) + user-net DNS"
expect OPEN    guest u 10.0.2.3 53
expect OPEN    guest t 1.1.1.1 443
expect BLOCKED guest t 1.1.1.1 22
expect BLOCKED guest t 10.0.2.2 8000
expect BLOCKED guest t 192.168.1.5 443
expect BLOCKED guest t 169.254.169.254 80
echo "--- host side -> guest (must never get in)"
expect BLOCKED slirp t 10.0.2.15 5038
expect BLOCKED slirp t 10.13.37.10 5038
echo "--- lab mode (provisioning NIC removed)"
ip -n guest link del wan0
expect BLOCKED guest t 1.1.1.1 443
expect OPEN    guest t 10.13.37.30 5038
jobs -p | xargs -r kill 2>/dev/null
for n in guest peer slirp; do ip netns del $n; done
[ $fail = 0 ] && { echo "FIREWALL BEHAVIOUR: ALL OK"; exit 0; }
echo "FIREWALL BEHAVIOUR: FAILURES"; exit 1
