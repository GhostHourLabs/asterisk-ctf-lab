#!/usr/bin/env bash
# =====================================================================
# TOOLKIT STAGE 2 — key-from-signaling tool        (PARTLY SCAFFOLDED)
# =====================================================================
#   toolkit-check.py --stage capture --script capture.sh --pcap <your.pcap>
#
# Contract
#   input : a capture that includes the "secure SDES" call ($1)
#   output: print the SRTP master key that call negotiated
#
# The easy encrypted call agrees its key in the clear. The checker recovers the
# same key from your capture and compares, so the value must come from THIS
# capture — a key from a writeup or another lab will not match.
# Pointers: man tshark ; the key rides in an SDP attribute.
# ---------------------------------------------------------------------
set -euo pipefail

PCAP="${1:?usage: capture.sh <capture.pcap>}"

# STEP 1 — Isolate the signaling that sets up the encrypted call (the exchange
#          that carries the session description).
# TODO: your command.


# STEP 2 — One SDP attribute carries the master key, in the clear. Extract and
#          print just that key value.
# TODO: your command.
