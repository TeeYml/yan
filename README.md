# Yan

Social tipping and price-check bot on X, powered by Sui. Mention [@yantheyeti](https://x.com/yantheyeti) in a post or reply to send SUI or LOFI, split tabs, pull live charts, or donate to clean water.

## Commands on X

- `@yantheyeti send 2 SUI to @friend`: Tips `@friend` directly, or escrows the funds for 14 days if they haven't linked a wallet yet.
- `@yantheyeti split 10 SUI between @ann @ben`: Splits an amount across up to five handles; also supports `undo that` and `anything for me?`.
- `@yantheyeti bounty 5 SUI for best knit meme`: Locks a community bounty on-chain (within your per-tip and weekly limits). Reply `@yantheyeti pay @winner` (or `award @winner`) to pay out directly or create a claimable gift, or `refund my bounty` to take it back.
- `@yantheyeti lofi price?` / `lofi this week?`: Replies with live pricing and a knitted chart image.
- `@yantheyeti give 1 SUI to water`: Sends straight to the Lofi Foundation clean-water fund (`0xb1a99b...6ce69c`).

Yan understands casual phrasing and multiple languages, attaches a knitted receipt card (archived to Walrus with automatic multi-publisher fallback and a "Walrus proof" link in Activity when reachable) and automatically refunds unclaimed tips after 14 days (or routes them to clean water if you opt in).

## Web Wallet & Passkey Auth

The companion web app creates a self-custodial Sui wallet backed by a WebAuthn passkey in your browser or OS keychain, with no seed phrase required. From the wallet dashboard you can link your X handle, send or receive SUI/LOFI and fund a separate tipping allowance for Yan.

> **Domain note:** WebAuthn passkey credentials are scoped to the exact RP hostname (`location.hostname`) where they were registered. Lock in your production domain before users create wallets, since a passkey created on one hostname cannot unlock a wallet on another.

## Security Model

- **Passkey-only wallet access:** Only your WebAuthn passkey can sign transactions from your main wallet. Yan never has access to your main balance.
- **Isolated tipping allowance:** Funds you deposit for Yan live in a dedicated on-chain `Account` object (`move/sources/gifts.move`). You can top up, withdraw, or pause at any time.
- **On-chain spending caps:** The Move contract enforces per-tip caps, rolling 7-day limits, single execution per post ID and verified X-to-wallet linkage. Funds can only exit as a tip, a clean-water donation or a withdrawal back to the owner.
- **Pre-flight balance & limit checks:** If a mention exceeds your remaining allowance or cap, Yan reports the shortfall and moves nothing.
- **Strict intent verification:** The LLM only parses natural language into structured commands; `checked()` in `server/brain.js` verifies that the parsed amount, token and handles actually appear in the original post before anything executes.
- **Scoped address-balance gas sponsorship:** When `SPONSOR_PRIVATE_KEY` is configured, `/api/sponsor-claim` lets zero-SUI newcomers claim their waiting X gifts gas-free using Sui address-balance gas (`gasData.payment = []`) so concurrent claims do not contend on sponsor gas coins. `validateSponsoredClaim()` enforces empty `gasData.payment`, bounded gas budget (`<= 30_000_000`) and gas price (`<= 10_000`) plus a single `gifts::claim` call for a waiting gift belonging to the verified X session.
- **Templated replies:** All bot copy is hand-authored in `server/lines.js` rather than LLM-generated.
- **Trust boundaries:** You still rely on the bot operator to honestly link an X account to a wallet on first registration and to relay accurate post contents. Within your configured spending caps, a compromised bot key could misroute tips.

## Project Layout

- `shared.js`: App identity, token registry, clean-water fund address and default limits.
- `server/`: Mention parser (`brain.js`), price feeds (`price.js`), reply templates (`lines.js`), Sui client (`chain.js`), Walrus receipt uploader (`walrus.js`), X API integration (`x.js`) and an in-memory contract mirror (`ledger.js`) for tests.
- `src/`: React frontend (`App.jsx`, `Home.jsx`, `Wallet.jsx`, `Send.jsx`, `Allowance.jsx`, `Activity.jsx`), state context (`useYan.js`), passkey wallet client (`wallet.js`) and knitted canvas renderer (`knit.js`, `art.js`).
- `move/`: Sui Move contract (`gifts.move`) and unit tests.

## Local Development

```bash
npm install
npm start
```

Open `http://localhost:5190` in your browser. Run the test suite with `npm test` and create a production bundle with `npm run build`.

## Production Deployment

Open `http://127.0.0.1:5190/setup.html` on the host running Yan to configure your X OAuth Client ID/Secret, connect `@yantheyeti`, add your AI API key and publish the Move package (testnet first, then mainnet). Credentials are saved under `data/` (git-ignored).

When running live on X, enable the "Automated" account label, note in the bio that it is a bot with operator info and link to your hosted wallet URL. Any user can reply with `stop` to opt out of bot replies.

---

*Yan is an independent community-built X tipping bot created for the CLAY Hackathon on Sui. It is not affiliated with X or the Lofi Foundation.*
