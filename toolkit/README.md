# Build your toolkit — the script-writing track

A parallel scoring track where students **write their own attack scripts**
instead of running pre-made ones. Same lab, same flags-from-live-media design,
extra points for building the tools by hand.

> Authorized educational lab only. This track is additive — the five original
> stages (recon → CTI → SDES → DTLS-MITM → replay) are unchanged.

## Why

The finished `recon.sh`, `capture.sh` and `crack.sh` on the attacker box make it
easy to *run* the attack without *understanding* it. Here the student builds
those tools themselves, scaffolded at first and blank by the end. They learn by
doing, and the thing they submit for points can only come from a tool that
actually works against their own lab.

## The three stages

| Stage | You build | Scaffolding | Feeds |
|------:|-----------|-------------|-------|
| 1 | `recon.sh <pcap>` — pull the PBX's service banner out of captured SIP | heavy (step-by-step comments) | Stage 1 Recon |
| 2 | `capture.sh <pcap>` — recover the SDES master key from the signaling | medium | Stage 3 SDES |
| 3 | `crack.sh <pcap>` — decrypt the SDES call and read the spoken flag | none (blank) | Stage 3 SDES |

Each builds on the last: by stage 3 the student has the method and the lab's
primitives and designs the whole pipeline alone. Skeletons are in
[`skeletons/`](skeletons/).

## How to use it (student)

Run on the attacker or dumper VM (where `tshark` and the SRTP tools live), with a
capture of a victim call from the dumper.

```bash
cp toolkit/skeletons/01-recon.sh recon.sh
$EDITOR recon.sh                                  # fill in the TODO steps
toolkit/toolkit-check.py --stage recon --script recon.sh --pcap /var/captures/lab-*.pcap
```

When your tool prints the right value the checker gives you a `FLAG{...}` to
submit on the scoreboard under **Build your toolkit**. Practice offline first
with no lab at all:

```bash
toolkit/toolkit-check.py --stage recon --script recon.sh --demo
```

## How grading works

The checker grades the **output your tool produces, not your code**, so there is
no single correct solution — any working tool passes (`man` whatever you like).

- **recon / crack** — your output must contain the right flag, which the checker
  knows from the lab secret.
- **capture** — your output must contain the SDES master key *from this capture*.
  The checker recovers the ground-truth key from the same capture and compares.
  That key is random per call, so a value copied from a classmate, a public
  writeup or an AI (none of which saw your call) does not match.

## Anti-AI: the flag only exists once your tool works

The flag the checker emits is keyed to the lab secret —
`HMAC-SHA256(LAB_SECRET, "toolkit_<stage>")` via
[`gen_flags.py`](../ctfd/setup/gen_flags.py), the same mechanism as every other
flag (see [`docs/ANTI-AI.md`](../docs/ANTI-AI.md)). It is:

- **per-instance** — different in every cohort's lab, so a token from elsewhere
  is wrong here;
- **runtime-derived** — it is printed only after your script genuinely recovers
  the correct value from your own capture;
- **verifiable** — the scoreboard checks it with no human in the loop.

A model can describe how SDES or recon works — that is fine, it is textbook. It
cannot produce a token, because the token needs a working tool run against *this*
lab. This is the "proof-of-work on your own capture" extension described in
`docs/ANTI-AI.md`, now implemented.

## Scoreboard wiring

The three challenges are defined in
[`ctfd/setup/challenges.yaml`](../ctfd/setup/challenges.yaml) with
`track: toolkit` and flag placeholders `@@CTF_FLAG:toolkit_*@@`. The CTFd loader
fills them from the same `LAB_SECRET` the labs use, so a correct checker token
matches. `../lab.sh flags` prints them for the instructor.

## Files

```
toolkit-check.py       the grader (runs your script, checks the result, emits the token)
skeletons/             starter scripts: 01-recon (scaffolded) .. 03-crack (blank)
fixtures/              placeholder fixture for --demo and the CI self-test (no flags stored)
test_toolkit_check.py  CI self-test: stub tools pass, wrong/hardcoded tools fail
```

## Validate (no lab, no Docker)

```bash
python3 toolkit/test_toolkit_check.py
```

Also picked up by `common/validate.sh`.
