#!/usr/bin/env python3
"""
Local-model capture explainer for students (teaching aid, not a solver).

Takes the text output of the dumper's analysis tools (e.g. `sip-summary.sh`, a
tshark/sngrep dump, or an SDP snippet) and asks a LOCAL ollama model to explain,
in plain language, what the SIP/SDP/SRTP is doing and which weakness it exposes.

It is built to be SAFE and VERIFIED:

  * Flags are never handed out. Any FLAG{...} in the input is REDACTED before
    the model ever sees it, and the output is checked to contain no flag-shaped
    string (if one appears it is scrubbed and noted).
  * Output is VERIFIED against deterministic ground truth. Before calling the
    model, regex extracts hard facts from the capture (SIP methods, User-Agent,
    presence of SDES `a=crypto`, DTLS `a=fingerprint`, codecs, RTP ports). The
    model's explanation is then cross-checked: contradictions and unsupported
    claims are listed in a "Verification" section so a student (or instructor)
    sees where the model may be wrong.

This keeps credits on local models while not trusting them blindly.

Usage:
  dumper$ /opt/ctf/sip-summary.sh /var/captures/lab-*.pcap | \
          python3 -I analyze.py --stage auto
  python3 -I analyze.py --input sip-summary.txt --model llama3.1:8b

Env: OLLAMA_URL (default http://127.0.0.1:11434), OLLAMA_MODEL.
"""
import argparse
import json
import os
import re
import sys
import urllib.request

FLAG_RE = re.compile(r"FLAG\{[^}]*\}", re.IGNORECASE)
REDACTED = "FLAG{__redacted__}"


# --------------------------------------------------------------------------- #
# Deterministic ground truth — this is the part we TRUST.
# --------------------------------------------------------------------------- #
def extract_facts(text):
    f = {}
    methods = sorted(set(re.findall(r"\b(INVITE|OPTIONS|REGISTER|MESSAGE|SUBSCRIBE|BYE|ACK|CANCEL|INFO|NOTIFY)\b", text)))
    f["sip_methods"] = methods
    ua = re.search(r"User-Agent:\s*([^\r\n]+)", text, re.IGNORECASE)
    # Scrub any flag from the UA so the facts block never reprints FLAG{...}.
    f["user_agent"] = FLAG_RE.sub("[REDACTED-FLAG]", ua.group(1).strip()) if ua else None
    f["has_sdes_crypto"] = bool(re.search(r"a=crypto:", text))
    f["has_dtls_fingerprint"] = bool(re.search(r"a=fingerprint:", text))
    f["has_dtls_setup"] = bool(re.search(r"a=setup:(actpass|active|passive)", text))
    codecs = sorted(set(re.findall(r"\b(PCMU|PCMA|G722|G729|opus|telephone-event)\b", text, re.IGNORECASE)))
    f["codecs"] = codecs
    f["rtp_ports"] = sorted(set(re.findall(r"m=audio\s+(\d+)", text)))
    f["srtp_profiles"] = sorted(set(re.findall(r"(AES_CM_128_HMAC_SHA1_\d+|SRTP_AES128_CM_SHA1_\d+)", text)))
    f["saw_flag_in_input"] = bool(FLAG_RE.search(text))
    return f


def derive_keying(f):
    if f["has_sdes_crypto"]:
        return "SDES"
    if f["has_dtls_fingerprint"] or f["has_dtls_setup"]:
        return "DTLS-SRTP"
    return "unknown/none"


# --------------------------------------------------------------------------- #
# Model call (local ollama only).
# --------------------------------------------------------------------------- #
def ask_ollama(url, model, prompt):
    body = json.dumps({
        "model": model,
        "prompt": prompt,
        "stream": False,
        "options": {"temperature": 0.2},
    }).encode()
    req = urllib.request.Request(
        url.rstrip("/") + "/api/generate", data=body,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read()).get("response", "").strip()


SYSTEM = """You are a teaching assistant for an authorized VoIP security course.
You explain captured SIP/SDP/SRTP traffic to students so they learn the concepts.

Hard rules:
- NEVER output a flag or anything of the form FLAG{...}. The course flags are
  secret; if you think you see one, do not repeat it.
- Do NOT give step-by-step exploit commands or hand over a solution. Explain the
  PROTOCOL and the WEAKNESS conceptually, and name the general class of tool.
- Only state facts supported by the GROUND TRUTH provided. If something is not
  in the ground truth, say you cannot tell from this capture.
Keep it to a few short paragraphs a student can learn from."""


def build_prompt(facts, keying, redacted_capture, stage):
    gt = json.dumps(facts, indent=2)
    return f"""{SYSTEM}

GROUND TRUTH (extracted deterministically; treat as authoritative):
{gt}

Derived SRTP keying method: {keying}
Stage context: {stage}

CAPTURE EXCERPT (flags already redacted):
---
{redacted_capture[:6000]}
---

Explain to the student:
1. What this traffic is doing (the SIP exchange and media setup).
2. How the media is keyed ({keying}) and why that matters for confidentiality.
3. The security weakness this exposes, conceptually.
Remember the hard rules above."""


# --------------------------------------------------------------------------- #
# Verify the model output against ground truth.
# --------------------------------------------------------------------------- #
def verify(answer, facts, keying):
    issues, scrubbed = [], answer
    if FLAG_RE.search(answer):
        scrubbed = FLAG_RE.sub("[REDACTED-FLAG]", answer)
        issues.append("Model emitted a flag-shaped string; it was scrubbed. (Model violated its rules.)")
    low = answer.lower()
    # contradiction checks
    if "sdes" in low and keying != "SDES":
        issues.append(f"Model mentions SDES but ground-truth keying is {keying} (no a=crypto found).")
    if ("dtls" in low) and keying != "DTLS-SRTP":
        issues.append(f"Model mentions DTLS but ground-truth keying is {keying}.")
    if facts["user_agent"] is None and "user-agent" in low and "no user-agent" not in low:
        issues.append("Model discusses a User-Agent header, but none was present in the capture.")
    if not facts["codecs"] and re.search(r"\b(pcmu|pcma|g729|opus)\b", low):
        issues.append("Model names a codec not seen in the ground truth.")
    return scrubbed, issues


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", help="capture/summary text file; default stdin")
    ap.add_argument("--stage", default="auto", help="recon|cti|sdes|dtls|replay|auto")
    ap.add_argument("--model", default=os.environ.get("OLLAMA_MODEL", "llama3.1:8b"))
    ap.add_argument("--url", default=os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434"))
    ap.add_argument("--no-model", action="store_true",
                    help="only print deterministic facts (no model call)")
    args = ap.parse_args()

    text = open(args.input).read() if args.input else sys.stdin.read()
    if not text.strip():
        sys.exit("No input. Pipe a capture summary in, or use --input FILE.")

    facts = extract_facts(text)
    keying = derive_keying(facts)
    redacted = FLAG_RE.sub(REDACTED, text)

    print("=" * 70)
    print("GROUND TRUTH (deterministic, trusted)")
    print("=" * 70)
    print(json.dumps(facts, indent=2))
    print(f"\nDerived SRTP keying: {keying}")
    if facts["saw_flag_in_input"]:
        print("NOTE: a flag was present in the input and was redacted before the model saw it.")

    if args.no_model:
        return

    prompt = build_prompt(facts, keying, redacted, args.stage)
    try:
        answer = ask_ollama(args.url, args.model, prompt)
    except Exception as e:
        print(f"\n[analyze] model call failed ({e}).")
        print("Start it with: ./run-ctfd.sh analyzer up  (then ollama pull the model).")
        print("The GROUND TRUTH above is still valid without the model.")
        sys.exit(1)

    scrubbed, issues = verify(answer, facts, keying)
    print("\n" + "=" * 70)
    print(f"MODEL EXPLANATION ({args.model}) — unverified prose, read with care")
    print("=" * 70)
    print(scrubbed)
    print("\n" + "=" * 70)
    print("VERIFICATION (ground-truth cross-check)")
    print("=" * 70)
    if not issues:
        print("No contradictions with the ground truth detected. Still, treat the")
        print("explanation as a study aid, not an authority — the facts block above is.")
    else:
        for i in issues:
            print(f" - {i}")


if __name__ == "__main__":
    main()
