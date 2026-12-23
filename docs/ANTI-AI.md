# Making the lab resistant to AI-assisted cheating

> Student-facing materials in this repo are deliberately free of commands,
> credentials, keys and flags (see [HINTS.md](HINTS.md), [FLAGS.md](FLAGS.md)).
> That removes the easy copy-paste. This document covers the harder question
> GhostHourSec raised: **how do we stop a student pasting the hints into an AI
> and getting the solution out that way?**

## The honest threat model

You cannot stop a capable model from *explaining a technique*. SDES, DTLS-SRTP,
ARP-spoofing and SIP replay are public, well-documented attacks; an AI will
describe them correctly from a one-line prompt, and that is fine — it is the same
as reading a textbook. Senior specialists find this material hard because
*doing* it is hard, not because the concepts are secret.

So the goal is **not** to hide the techniques. The goal is to make sure the thing
a student submits for points can only be produced by **actually running the
attack against their own lab**. If the final answer depends on live state that
exists only inside the student's running VMs, an AI has nothing to copy, because
no static answer exists.

Three properties make an answer AI-resistant:

1. **Per-instance** — the correct value differs between labs, so an answer from
   another session (a classmate, a public writeup, an AI that saw either) is
   wrong here.
2. **Runtime-derived** — the value exists only after the student performs the
   recovery on their own capture; it is not written down anywhere to paste.
3. **Verifiable** — the scoreboard can check it without a human.

This lab already has strong (2) by design, and we add (1) and tighten (3) below.

---

## What already helps (by design)

- **The flags are not text you can read — they are recovered from live media.**
  Stages 3 and 4 speak the flag inside encrypted call audio. The SDES master key
  is generated fresh by Asterisk **per call**; the DTLS certificate (and its
  fingerprint) is generated fresh **per provision**. An AI cannot produce either
  — they do not exist until the student captures and attacks their own traffic.
- **Tools are primitives, not solvers.** Each attacker/dumper script does one
  real step and refuses to guess the rest. Knowing the method (from an AI or
  anywhere) still leaves every hands-on step to the student.
- **Self-registration disabled + per-hint cost + decaying scores** (CTFd). A hint
  penalty sticks to one real, instructor-provisioned account; see
  [HINTS.md](HINTS.md).

The remaining gaps: the flag *strings* were static across all labs (so one
recovered flag could be shared), and the richest spoiler — the full solve recipe
— was sitting in public docs. Both are addressed below.

---

## Measure 1 — Per-instance flag rotation *(implemented)*

Every planted flag is now rotated to a per-instance value derived from a secret
seed, so a flag that is correct on one lab is wrong on another. A flag an AI
generated from a public writeup, or one a classmate recovered, does not validate
on your own build.

- `common/derive-flags.py` derives `FLAG{...}` → `FLAG{..._<hmac6>}` with
  `HMAC-SHA256(seed, slug)`.
- `lab.sh` bakes the rotated flags into the **target** at `provision` time when
  `LAB_INSTANCE_SEED` is set (other VMs and the no-seed default are unchanged, so
  existing validation and tests are untouched).
- `ctfd/setup/gen_flags.py` derives the *same* values for CTFd from the same
  seed, so what is planted and what CTFd expects always match.

**Use it (per student, or per cohort):**

```bash
# one secret seed per student/cohort — keep it private
export LAB_INSTANCE_SEED="alice-2026-$(openssl rand -hex 8)"

# build their target with rotated flags
LAB_INSTANCE_SEED="$LAB_INSTANCE_SEED" ./lab.sh all

# load CTFd with the matching flags (same seed)
cd ctfd
CTF_COHORT_SEED="$LAB_INSTANCE_SEED" ./run-ctfd.sh rotate alice
./run-ctfd.sh load setup/challenges.alice.yaml
```

Because stage 3/4 flags are *spoken in audio the student decrypts*, rotation here
means: to get this lab's stage-3 flag you must decrypt **this lab's** call. There
is no shared answer for an AI to know.

> Default (no `LAB_INSTANCE_SEED`) keeps the static flags in `target/FLAGS.md`,
> so nothing breaks if you don't opt in. For a class, opting in is the
> recommended default.

## Measure 2 — Proof-of-work on your own capture *(recommended; pattern below)*

Rotation makes the *final* flag unique. You can go further and gate each stage on
an **intermediate artifact** that only exists in the student's capture — a value
an AI cannot produce because it is random per call/instance:

- Stage 3: the SDES master key the student recovered (per-call random).
- Stage 4: the DTLS certificate fingerprint on *their* target (per-provision
  random), or the SSRC of the flag media stream.

The grading problem is that these values are runtime-random, so CTFd cannot hold
a static answer. The clean pattern that keeps grading server-free:

> Ship a small verifier the student runs locally (on the attacker box). It checks
> the submitted artifact by *using* it — e.g. the SDES key only "works" if it
> actually decrypts the captured stream — and on success emits a token bound to
> the instance seed, `HMAC(LAB_INSTANCE_SEED, "stage3-checkpoint")`. CTFd holds
> that token (it knows the seed) as the checkpoint flag. The token is
> per-instance, needs a working recovery to be emitted, and does not transfer to
> another student's lab.

This is left as a documented extension rather than built now: it adds a tool to
each attacker image and a checkpoint challenge per stage, and should land only if
the class actually needs stage-level proof beyond the rotated final flags
(Measure 1 already forces hands-on recovery for the real points). Don't
over-build it before the first cohort shows it's needed.

## Measure 3 — Time-gated / interaction-gated hints *(not recommended)*

CTFd can delay or sequence hint unlocks, but a timer mostly annoys honest
students and is trivially waited out. It does not raise AI resistance (the hint
text is still copyable once shown). We keep the existing prerequisite chain
(cheaper hints unlock before revealing ones) and do **not** add time gates.

---

## The biggest remaining hole: the answer key is in a public repo

`target/FLAGS.md` (every flag, credential and full solve path) and the planted
values in `target/cloud-init-user-data.yaml` live in this repository. **If the
repo is public, that file is the complete solution — an AI or a student can read
it directly, and rotation does not hide the *method*.** This defeats every
measure above far more cheaply than prompting an AI.

Recommended, in priority order:

1. **Keep the scored lab's repo private**, or move `target/FLAGS.md` and the
   planted-value configs into a private instructor-only location and ship
   students only the stripped docs + tooling. This is the single highest-impact
   change and costs nothing technically.
2. **Always run a class with `LAB_INSTANCE_SEED` set** (Measure 1), so even a
   leaked answer key gives wrong flags for each student's build.
3. Treat the browser practice range (`practice/`) as unscored practice only (it
   already is): its data is necessarily client-side, so it can be read, and its
   flags are not the scored ones.

> Decision needed from GhostHourSec: should the scored lab's repository be made
> private (or the answer key split out)? Rotation is in place either way, but the
> public answer key is the thing most worth closing.
