# SOREYA

Rented GPUs, paid AI answers and on-chain intelligence on [X Layer](https://www.okx.com/xlayer), behind one USDC balance.

Live at [soreya.run](https://soreya.run). Updates at [x.com/soreyarun](https://x.com/soreyarun).

- **GPU Cloud:** rent a machine from a ready template and pay in USDC for the time it runs. A template opens only after its image and start script pass a test on a real GPU.
- **Models:** ask Claude models and pay per answer.
- **Intelligence:** a token scanner, a wallet reader, AI Studio, a model arena and an on-chain agent. Answers cite the readings they came from.

Some features aren't offered in every region.

## Run it locally

```bash
cd web
npm ci
cp .env.example .env.local
npm run dev
```

The example settings use X Layer Testnet (chain 1952). Without a database and keys the site runs, and sign-in, payments and rentals stay closed. `web/.env.example` explains each setting.

## Layout

- `web/src/app` pages and API routes
- `web/src/components`, `web/src/hooks` interface
- `web/src/server` payments ledger, rentals, indexer and AI
- `web/src/lib` chain settings, templates and shared code
- `DESIGN.md` visual language

## Security

Never send anyone a private key or recovery phrase: SOREYA doesn't ask for one. Report a vulnerability privately with GitHub's "Report a vulnerability" button instead of opening an issue.
