#!/bin/bash
# Run a command with the vendor keys from the macOS keychain in its environment, never printed or written anywhere:
# dx-ark-api-key (Volcengine Ark), dx-mosi-api-key (Moss API), dx-hf-token (Hugging Face).
#   apps/desktop/scripts/with-keys.sh npx electron apps/desktop
#   apps/desktop/scripts/with-keys.sh node apps/desktop/out/cli.mjs scenarios run 35 36
# The app uses a key saved in its Settings first; one from here only fills a gap.
key() { security find-generic-password -s "$1" -w 2>/dev/null; }
export ARK_API_KEY="$(key dx-ark-api-key)" MOSS_API_KEY="$(key dx-mosi-api-key)" HF_TOKEN="$(key dx-hf-token)"
exec "$@"
