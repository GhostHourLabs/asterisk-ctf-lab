# GhostHourSec scoreboard dashboard (GitHub Pages)

Static page that reads the encrypted phone-home reports from the collector and
decrypts them in the browser with the GhostHourSec private key (WebCrypto, no
third-party JS, key never uploaded).

Publish it by copying `index.html` to `scoreboard/index.html` in the
`GhostHourLabs.github.io` repository, so it lives at
https://ghosthourlabs.github.io/scoreboard/.

Before publishing, set `DEFAULT_COLLECTOR` and `DEFAULT_APIKEY` at the top of
the script to the same Supabase URL and anon key as `COLLECTOR_URL` /
`COLLECTOR_APIKEY` in `ctfd/plugins/ghosthour_phonehome/__init__.py`.

For local testing, `?collector=URL&apikey=KEY` overrides both (see
`ctfd/README.md`, "Scoreboard phone-home").
