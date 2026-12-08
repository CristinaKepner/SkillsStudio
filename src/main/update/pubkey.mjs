// Public halves of the keys that sign update feeds (raw Ed25519, base64). A feed is accepted if
// any of these signed it, so a new key is added here one release before the old one is retired.
// Make a key with scripts/update-keygen.mjs; the private half lives only in the UPDATE_SIGNING_KEY
// repository secret and the maintainer's own keychain or password manager.
export const UPDATE_PUBLIC_KEYS = [
  'r4IRbdr3UsextoFato/xXQJRGuLZwfQcWpVrWHZGkjE=', // d0ce2cf849ac2d27, 2026-12-08
];
