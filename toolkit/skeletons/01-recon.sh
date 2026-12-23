#!/usr/bin/env bash
# =====================================================================
# TOOLKIT STAGE 1 — your recon tool            (SCAFFOLDED: fill the gaps)
# =====================================================================
# You are building the tool, not running a canned one. When it works, the
# checker hands you the flag:
#
#   toolkit-check.py --stage recon --script recon.sh --pcap <your.pcap>
#
# Contract
#   input : a capture of the PBX's SIP traffic ($1)
#   output: print the value you recover to STDOUT (the checker reads stdout)
#
# The checker grades the RESULT, not your commands — any tool that prints the
# right value passes. Pointer: man tshark   (reading a capture, picking fields)
# ---------------------------------------------------------------------
set -euo pipefail

PCAP="${1:?usage: recon.sh <capture.pcap>}"

# STEP 1 — From the capture, keep only the SIP messages.
#          (A dissector lets you select one protocol with a display filter.)
# TODO: write the command that reads "$PCAP" and filters to SIP.


# STEP 2 — Every SIP response advertises the server software in one header.
#          That is where this PBX leaks its stage-1 secret. Select just that
#          header's value instead of printing whole packets.
# TODO: extend STEP 1 to print only that header field.


# STEP 3 — Make sure the full recovered value lands on stdout (not stderr),
#          deduplicated if it repeats across packets.
# TODO: finish the pipeline so it prints the value once.
