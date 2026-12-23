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

## Measure 1 — Keyed, rotating DNA flags *(implemented)*

No flag value is stored in this repository. The sources only hold placeholders
(`@@CTF_FLAG:recon@@` and so on), and the real flags are computed from a secret
that only the instructor has:

1. `HMAC-SHA256(LAB_SECRET, stage)` gives a keyed value per stage. Without the
   secret it cannot be computed, and a flag does not reveal the secret or the
   other flags.
2. That value is written as DNA, two bits per base (00=A, 01=T, 10=G, 11=C), and
   the first 24 bases are kept (48 bits).
3. The strand is mutated: every 5th base is complemented (A/T, G/C) and every 8th
   base undergoes a transition (A/G, T/C). A base that is both gets both.

The result looks like `FLAG{...}` with 24 letters from A, T, G and C. On the
encrypted calls the bases are read with the phonetic alphabet (alpha, tango,
golf, charlie), because T, G and C sound alike on a phone line.

**What protects the flags is the secret in step 1.** Steps 2 and 3 are a
reversible encoding with public rules. They give the flags their look and add no
secrecy.

`ctfd/setup/gen_flags.py` is the only implementation. The target build and the
scoreboard loader both call it, so planted and expected flags always match.

```bash
./lab.sh all                       # first run makes a random secret, saved in .env
./lab.sh all --secret "$KEY"       # or bring your own (20+ random characters)
cd ctfd && ./run-ctfd.sh up        # reads the same secret from ../.env

./lab.sh rotate                    # new secret: rebuilds the target VM only
cd ctfd && ./run-ctfd.sh load      # then load the new flags into the scoreboard

./lab.sh flags                     # instructor: print the current flags
```

If CTFd runs on another machine, put the same `LAB_SECRET` in its `ctfd/.env`.
Use a new secret per class. One CTFd instance holds one secret at a time.

**Limits to know about:**

- Whoever has the secret can compute every flag. A student who runs `./lab.sh all`
  on their own machine has it in `.env`, so for a graded run the instructor should
  build and host the VMs.
- A running target must contain its own flags, and CTFd keeps them in its
  database. Someone who controls the host can read both. The seed image holds
  flags only while the target is being provisioned and is deleted afterwards.
- The secret must be random. The method is public, so a guessable secret can be
  found offline from a single flag.
- Old flag values remain in git history. They match no lab built this way.

## Measure 2 — Proof-of-work on your own capture *(implemented as the "Build your toolkit" track)*

> Built in [`toolkit/`](../toolkit/README.md): a parallel scoring track where
> students write their own `recon.sh`, `capture.sh` and `crack.sh` (scaffolded,
> then blank). The local checker runs a student's script, grades the **output**
> (not the code, so many solutions pass), and on success emits
> `HMAC(LAB_SECRET, "toolkit_<stage>")` as the flag — exactly the pattern below.
> The `capture` stage checks against the SDES key recovered from the student's
> *own* capture (per-call random), which an AI or a classmate cannot know. The
> three toolkit flags are scored in `challenges.yaml` under `track: toolkit`.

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
> the lab secret, `HMAC(LAB_SECRET, "stage3-checkpoint")`. CTFd holds
> that token (it knows the secret) as the checkpoint flag. The token is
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

## The answer key stays out of the repository

The instructor answer key is kept privately and no flag value is committed;
`common/validate.sh` fails if a literal flag shows up in the sources. The planted
credentials in `target/cloud-init-user-data.yaml` are still public, because the
lab cannot be built without them, so a reader of the repo can learn the *method*.
They still have to run it to get a flag.

Treat the browser practice range (`practice/`) as unscored practice only. All of
its data is client-side and can be read. Its flags are fixed, start with
`FLAG{DEMO_`, and are never valid on the scoreboard.
