#!/usr/bin/env bash
# =====================================================================
# TOOLKIT STAGE 3 — decrypt-and-read tool      (BLANK: you design it all)
# =====================================================================
#   toolkit-check.py --stage crack --script crack.sh --pcap <your.pcap>
#
# Contract
#   input : a capture that includes the secure SDES call ($1)
#   output: print the flag spoken inside that call
#           (FLAG{...} or spelled out: alpha tango golf charlie ...)
#
# No scaffolding this time. You already built the recon and key tools; you have
# the attacker box's primitives (decryptor, media extractor, transcriber) and
# their man pages. Turn the capture into the spoken flag and print it.
# ---------------------------------------------------------------------
set -euo pipefail

PCAP="${1:?usage: crack.sh <capture.pcap>}"

# Your pipeline here.
