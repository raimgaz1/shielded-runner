# Shielded Runner

**A provably fair daily arcade tournament on Zcash.**
Zcash Build Weekend Kazakhstan · Category: **Games & Entertainment** · Team: Raim Gaziev (solo) · License: MIT

Shielded Runner is a 75-second browser runner. You play Zee, a small robot in a yellow scarf, who runs through a neon city collecting coins, picking up shields and dodging tracker drones. One run lasts exactly one Zcash target block time.

The game itself is simple on purpose. The interesting part is how a tournament works with no server, no accounts and no way to fake a score:

1. **The track comes from the blockchain.** Every daily round is tied to a Zcash block (one round per 1152 blocks, about a day). The track is generated from `SHA-256("ShieldRunner/v1/<height>/<blockHash>")`, so nobody, not even the organizer, knows the track before that block is mined. Everyone plays the same track.
2. **You submit your score inside a shielded payment memo.** At the end of a run the game builds a ZIP-321 payment request: a tiny entry fee (default 0.001 TAZ, testnet) to the organizer's shielded address, with a memo like
   `SR1|h=3168000|s=2490|n=RAIM|m=<your moves>`. Your wallet sends it as a shielded transaction, so the entry, your nickname and your score are visible only to the organizer, not to the public chain.
3. **The organizer verifies by replaying.** The engine is fully deterministic (integer math only, fixed 60 ticks per second, a seeded sfc32 PRNG). The memo carries the whole input log, packed as varints, so a full entry is usually around 100-200 bytes and fits easily in a 512-byte memo. The organizer pastes the memos into the **Verify** tab: each run is replayed on the same block and the replayed score must match the claimed one. A typed-in fake score is caught at once.
4. **Prizes are paid in one shielded multi-payment.** The Verify tab builds one ZIP-321 multi-payment request for the top 3 verified runs that left a prize address (default 0.5 / 0.3 / 0.2 TAZ, editable), with a congratulation memo for each winner. The organizer scans one QR code and pays all three.

No game server, no database, no logins. The blockchain is the random source, the memo field is the submission channel, and the shielded pool is the leaderboard's privacy.

## Why Zcash, and why shielded

- **Memos** (512 bytes, encrypted) are a ready-made private message channel. A score plus a full replay fits in about 120 bytes.
- **Shielded addresses** hide who entered, how much they paid and how they scored. In public-chain game tournaments every player's wallet and history is exposed; here only the organizer (who holds the viewing key) sees the entries.
- **Block hashes** are a public, unpredictable seed that everyone agrees on.
- **ZIP-321 URIs** mean the game never touches keys or funds. It only builds a payment request; the player's own wallet (Zashi, YWallet, Zingo, ...) signs and sends it.

## Try it

It is a static site with no build step.

```bash
npx http-server .        # or: python3 -m http.server 8080
# open http://localhost:8080
```

- **Play → Daily round** loads the current Zcash tip from Blockchair and plays today's round. If the explorer can't be reached (some sandboxes block it), use:
- **Play → Pick a block**: paste any block height and its hash (from any explorer or `zcash-cli getblockhash <height>`).
- **Play → Practice**: a random track, no memo.
- **Organizer → Load sample memos → Verify all**: three sample entries, one of which claims a score it didn't earn. It is marked ✗ with the replayed score. **Watch** replays any run.
- Controls: ↑/↓ or W/S to change lanes, Space to pause; on a phone tap above or below Zee.

URL parameters: `?to=<shielded address>` sets the organizer address, `?fee=0.001` sets the entry fee. The default address is the ZIP-321 specification's example **testnet** Sapling address, so nothing here points at real money.

### Tests

```bash
npm test     # node --test, no dependencies
```

10 tests: seed derivation, determinism, different blocks give different tracks, the 75 s cap, the move-log round trip and its size, memo verification (fake score and wrong block are both caught), the memo inside a ZIP-321 URI, the multi-payment prize request, and the daily round height.

## Code map

| File | What it does |
|---|---|
| `src/engine.js` | Deterministic engine: seed, PRNG, track patterns, collisions, scoring, input-log encoding, memo build/parse/verify |
| `src/render.js` | Canvas drawing (original art: Zee, drones, coins, city) |
| `src/zcash.js` | ZIP-321 URI builder/parser, base64url memos, address checks, SHA-256 |
| `src/chain.js` | Reads the tip height and block hashes from Blockchair, caches hashes |
| `app.js` | The browser app: game loop, input, sound, result panel with QR, verify and prize tabs |
| `tools/bot.mjs` | A simple bot that plays through the real engine (used for samples, tests and the video) |
| `tools/render-video.mjs`, `tools/music.py` | Render the demo video from the real code, with original chiptune music |
| `test/engine.test.mjs` | Tests |

### Scoring

Coin +10 (+20 while shielded) · passing a drone while shielded +15 · memo gem +50 · +1 every 64 ticks · finishing the 75 s run +200 · a drone hit without a shield costs a life (3 lives).

## Limitations, honestly

- **Bots.** Replay proves a score is *possible* on that track, not that a human played it. A strong bot could win. Mitigations for later: shorter submission windows, rate limits per address, human review of the top runs.
- **Trust in the explorer.** The browser reads block hashes from Blockchair. Anyone can cross-check a hash with their own node (`zcash-cli getblockhash`), and the organizer verifies against their own node.
- **The organizer sees entries.** Shielded means private from the public, not from the organizer, who needs the viewing key to read memos. A later version could use a multisig or FROST-based organizer.
- **Testnet only.** The demo uses TAZ. Paying prizes in real ZEC with a fee is a legal question in many countries, so this project stays a skill tournament prototype on testnet.
- **Pasting memos is manual.** A future version would read memos straight from a lightwalletd node with the organizer's viewing key.

## How AI was used

This project was built over the hackathon weekend with heavy help from an AI assistant (Claude by Anthropic). The AI wrote most of the code (engine, renderer, app, tests), the demo video pipeline and the music, and drafted this README. I chose the idea and the rules, reviewed and ran the code, tested the game, and can explain how every part works (see `docs/how-it-works-ru.md`). The ZIP-321 helpers in `src/zcash.js` are shared with my other project from the same weekend.

## Third-party code

- `vendor/qrcode.mjs`: qrcode-generator 2.0.4 by Kazuhiko Arase, MIT.
- Everything else, including all art and music, is original and MIT licensed.

## License

MIT, see `LICENSE`.
