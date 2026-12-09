# Local-model capture helper

A teaching aid that explains captured SIP/SDP/SRTP to students using a **local**
model (ollama) — no hosted API, to save credits per the project goal.

It is deliberately **not a solver**:

- **Flags are never revealed.** Any `FLAG{...}` in the input is redacted before
  the model sees it, and the output is scrubbed and flagged if the model emits a
  flag-shaped string anyway.
- **No step-by-step exploits.** The prompt constrains the model to explain the
  protocol and the *class* of weakness, not hand over commands.
- **Output is verified.** `analyze.py` first extracts hard facts from the capture
  deterministically (SIP methods, User-Agent, SDES `a=crypto`, DTLS
  `a=fingerprint`, codecs, RTP ports, SRTP profile). That facts block is the
  thing to trust. The model's prose is then cross-checked against it and any
  contradiction or unsupported claim is listed under **Verification**.

## Run

```bash
# from ctf-lab/ctfd
../run-ctfd.sh analyzer up                 # or: docker compose -f docker-compose.analyzer.yml up -d
docker exec -it ctf-ollama ollama pull llama3.1:8b    # pick any local model you have room for
```

GPU is used automatically if the NVIDIA container toolkit is installed (see the
commented block in `docker-compose.analyzer.yml`); otherwise CPU.

## Use

```bash
# facts only, no model (always works, fully trusted):
python3 -I analyze.py --input capture-summary.txt --no-model

# with the local model explanation + verification:
/opt/ctf/sip-summary.sh /var/captures/lab-*.pcap | \
    OLLAMA_URL=http://<host>:11434 OLLAMA_MODEL=llama3.1:8b \
    python3 -I analyze.py

python3 -I analyze.py --input sdp.txt --stage sdes --model mixtral:8x7b
```

Env: `OLLAMA_URL` (default `http://127.0.0.1:11434`), `OLLAMA_MODEL`
(default `llama3.1:8b`). Larger local models give better prose; the verification
layer guards accuracy either way.

## Larger / better local models

Point `OLLAMA_MODEL` at whatever the host can run — e.g. `llama3.1:70b`,
`mixtral:8x7b`, `qwen2.5:32b`. The script's temperature is low (0.2) for
consistency, and the verification step is model-agnostic.
