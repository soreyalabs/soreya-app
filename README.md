<p align="center">
  <a href="https://soreya.run"><img src=".github/assets/banner.png" alt="SOREYA app. Every figure says where it came from. Next.js app and server for X Layer." width="100%"></a>
</p>

<p align="center">
  <a href="https://soreya.run"><img src="https://img.shields.io/badge/site-soreya.run-55E6A5?style=flat-square&labelColor=171717" alt="Website: soreya.run"></a>
  <a href="https://www.okx.com/xlayer"><img src="https://img.shields.io/badge/X_Layer-chain_196-55E6A5?style=flat-square&labelColor=171717" alt="Network: X Layer, chain 196"></a>
  <a href="https://x.com/soreyarun"><img src="https://img.shields.io/badge/X-@soreyarun-F5F5F5?style=flat-square&labelColor=171717" alt="X: @soreyarun"></a>
</p>

**$SORE contract address on X Layer**

```
0xBE8BD43cF1258C0Eb0fFB162c68c2De209434d9f
```

This is the source of the app at [soreya.run](https://soreya.run): the pages, the API and the server that read X Layer, bill in USDC and rent GPUs. It is a snapshot for reading and running locally. Production settings, operating guides and test suites are not included.

[Screens](#screens) · [How a report is built](#how-a-report-is-built) · [Code map](#code-map) · [Run it](#run-it) · [Use the readers](#use-the-readers-in-code) · [Security](#security)

## Screens

**Token Scanner.** Each value is tagged RPC, indexed, derived or unavailable. An unavailable value gives its reason instead of an estimate.

![Token Scanner report for USDC on X Layer](.github/assets/scanner.jpg)

**AI Studio.** A model reads the same reports through two read-only tools and cites each reading it used.

![AI Studio, ready for a question about a token or wallet](.github/assets/ai-studio.jpg)

**GPU Cloud.** Pick a template and a live GPU. Billing is by the second against a reserved amount.

![GPU Cloud template list](.github/assets/gpu-cloud.jpg)

| Feature | On soreya.run, 30 December 2026 |
|---|---|
| Scanner, Wallet, AI Studio, Arena, Agent | Live |
| USDC credits, paid answers | Live, not in every region |
| GPU Cloud | Live, not in every region. PyTorch, ComfyUI, AI video, Blender and Model training open |
| $SORE token | Live: `0xBE8BD43cF1258C0Eb0fFB162c68c2De209434d9f` |

## How a report is built

```mermaid
flowchart TD
    A[Token or wallet address] --> P[Pin one block]
    P --> R[Read the contract over RPC]
    P --> X[Read the Transfer log index]
    X --> V[Re-read each balance on-chain]
    R --> T[Tag every value with its source]
    V --> T
    T --> S[Scanner and Wallet pages]
    T --> E[Numbered evidence E1, E2]
    E --> M[Model answers with citations]
    M --> C[Server flags citations that don't exist]
```

The Onchain Agent uses the same evidence. The model picks an action and its parameters; code builds the transaction, simulates it, and checks it again in the browser. It can prepare a USDC deposit or an approval revoke, and nothing else. The wallet signs, never the server.

## Code map

| Path | Contents |
|---|---|
| `web/src/app` | Pages and API routes |
| `web/src/lib/intel` | Token and wallet readers, usable without React |
| `web/src/server/indexer` | Index of ERC-20 Transfer logs from the public RPC |
| `web/src/server/studio.ts`, `arena.ts`, `agent` | AI Studio, Model Arena, Onchain Agent |
| `web/src/server/credits` | Wallet sign-in, deposits, append-only ledger |
| `web/src/server/compute` | GPU provider client, rentals, machine start script |
| `web/src/lib/templates.ts` | GPU templates and their real-machine test records |
| `web/src/lib/die` | WebGL scene on the home page |
| [`DESIGN.md`](DESIGN.md) | Colour, type and motion rules |

Built with Next.js 15, React 19, TypeScript, Tailwind CSS 4, viem, wagmi, PostgreSQL and the Anthropic SDK.

## Run it

Needs Node.js 20 or later.

```bash
cd web
npm ci
cp .env.example .env.local
npm run dev
```

The example settings use X Layer Testnet (chain 1952). Each addition opens more:

| Add | Opens |
|---|---|
| Nothing | Pages, and contract reads in Scanner and Wallet |
| `DATABASE_URL` | Holder lists, history and sign-in |
| `ANTHROPIC_API_KEY` | AI Studio, Arena and Agent |
| Deposit, payment and provider settings | Credits, paid answers and rentals |

[`web/.env.example`](web/.env.example) explains each one. Anything that isn't ready stays closed and says why.

## Use the readers in code

```ts
import { analyzeWallet, intelContext, scanToken } from "@/lib/intel";

const ctx = intelContext();
const token = await scanToken(ctx, "0xB6CEceAB302E2E4948951eE7843FC24E92933061");
const wallet = await analyzeWallet(ctx, "0xYourAddress");
```

## Security

- SOREYA never asks for a private key or recovery phrase.
- Keep secrets out of any setting that starts with `NEXT_PUBLIC_`; those reach the browser.
- The credit ledger has had no independent audit.
- Report a vulnerability privately through this repository's Security tab, not in an issue.

## Related repositories

Parts of this code that also work on their own: [soreya-indexer](https://github.com/soreyalabs/soreya-indexer), [soreya-intelligence](https://github.com/soreyalabs/soreya-intelligence) and [soreya-compute](https://github.com/soreyalabs/soreya-compute). Guides and architecture are in [soreya-docs](https://github.com/soreyalabs/soreya-docs).

## Links

[soreya.run](https://soreya.run) · [Docs](https://soreya.run/docs) · [Risks](https://soreya.run/docs#risks) · [x.com/soreyarun](https://x.com/soreyarun)

No licence is granted for this code. All rights reserved.
