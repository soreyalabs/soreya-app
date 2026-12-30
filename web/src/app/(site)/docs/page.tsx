import { CHECKED, TEMPLATES } from "@/lib/templates";
import { PARTS, PAY } from "@/lib/v2";
import { AI_NOTICE } from "@/lib/models";
import { CopyCa } from "@/components/CopyCa";
import { TOKEN_CONFIGURED, activeChain } from "@/lib/config";
import { PageHeader } from "@/components/ui";
import { DocsToc } from "@/components/DocsToc";

const SECTIONS = [
  ["overview", "Overview"],
  ["compute", "GPU Cloud"],
  ["models", "Models"],
  ["payments", "USDC payments"],
  ["intel", "Scanner & Wallet intel"],
  ["studio", "AI Studio"],
  ["arena", "Model Arena"],
  ["agent", "Onchain Agent"],
  ["token", "$SORE and fees"],
  ["risks", "Risks"],
  ["contracts", "Contracts"],
] as const;

export default function DocsPage() {
  return (
    <div className="wrap page">
      <PageHeader title="How SOREYA works.">
        What works today, what is closed and why, and what can go wrong.
      </PageHeader>
      <div className="docs">
        <DocsToc sections={SECTIONS.map(([id, label]) => ({ id, label }))} />
        <article className="prose">
          <h2 id="overview">Overview</h2>
          <p>
            SOREYA has three parts. <strong>GPU Cloud</strong> rents real GPUs. <strong>Models</strong> bills AI answers by use. <strong>Intelligence</strong> is the set of
            on-chain instruments, open now. One USDC balance pays for GPU Cloud and Models.
          </p>
          <ul>
            {PARTS.map((x) => (
              <li key={x.id}>
                <strong>{x.name}:</strong> {x.state}.
              </li>
            ))}
            <li>
              <strong>USDC payments:</strong> Built. Open when the Credits page lists nothing it is waiting for.
            </li>
          </ul>
          <p>
            SOREYA runs on {activeChain.name} (chain id {activeChain.id}), an OP Stack Layer 2 built by OKX. It settles to Ethereum and uses OKB for gas. X Layer Testnet is chain
            1952 and mainnet 196. Network details come from X Layer&apos;s documentation, and each RPC was checked to answer with its chain id.
          </p>

          <h2 id="compute">GPU Cloud</h2>
          <p>
            One provider so far, Runpod. The site reads its public catalogue about once a minute: GPU types, memory, list prices and whether one is free. If the provider
            doesn&apos;t answer, a reading up to ten minutes old may be shown with its age. After that, no price is shown.
          </p>
          <h3>Templates</h3>
          <p>
            A template is a public Docker image whose start script, SSH and web log-in SOREYA read on {CHECKED}. It lists what is inside, what is installed at start, and
            what is missing. Model weights, datasets and licences are always yours to bring. A template can be started only after it passes a test on a real machine.
          </p>
          <ul>
            {TEMPLATES.map((t) => (
              <li key={t.id}>
                <strong>{t.name}.</strong> {t.has.join(", ")}.{t.setup ? ` Installs at start: ${t.setup.what}.` : ""} {t.not}
              </li>
            ))}
          </ul>
          <h3>Access and isolation</h3>
          <ul>
            <li><strong>One renter, one machine.</strong> Each machine has its own container, disk volume, keys and log-ins. It runs on the provider&apos;s hosts, which may hold other customers&apos; containers. Only the wallet that started a machine can see, pause, resume, delete or read it.</li>
            <li><strong>SSH.</strong> Your public key only. SOREYA never asks for a private key and can&apos;t log in as you, though the provider operates the host and could reach what runs on it.</li>
            <li><strong>Web.</strong> JupyterLab and ComfyUI are closed unless you open them. Their addresses are public, so each has a 40-character log-in derived for that machine and never stored.</li>
            <li><strong>The provider&apos;s key.</strong> Runpod places a key that controls the machine inside it, and an early test found it readable by root in the container. SOREYA now replaces it with a dummy, and you work as an ordinary user without root. In the real machine tests since, you couldn&apos;t read a key in any process or file open to you, before or after a pause.</li>
          </ul>
          <h3>Billing and limits</h3>
          <ul>
            <li><strong>Reservation.</strong> The longest session and the longest pause are reserved before a machine is requested, so it can never cost more. If the provider would charge more than the quote, it is cancelled and nothing is charged.</li>
            <li><strong>Metering.</strong> By the second, from when the machine answers to when you asked it to pause or go. Starting, including downloading the image, is free; after five machines deleted before they answered, new ones wait a day.</li>
            <li><strong>Pausing.</strong> Ends GPU billing and keeps the disk at a lower, disk-only rate. The same GPU may be taken when you resume. A machine paused longer than the limit is deleted.</li>
            <li><strong>Deleting.</strong> By you, or when the session ends. The disk is wiped. A slow provider doesn&apos;t add to your bill.</li>
            <li><strong>Your limit.</strong> A daily amount for GPUs. A machine that would pass it won&apos;t start.</li>
            <li><strong>SOREYA&apos;s limits.</strong> Machines per account and in total, an hourly price cap, a daily cap across everyone, and a provider balance that must cover every open session with a margin.</li>
          </ul>
          <h3>Switching off</h3>
          <ul>
            <li><strong>Shut-off job.</strong> Checks every machine each minute, ends overdue ones, and ends any SOREYA doesn&apos;t recognise.</li>
            <li><strong>Watchdog.</strong> Runs on a separate server, apart from the site and its database. Each machine carries its limits in its name, and the watchdog deletes any that outlive them.</li>
            <li><strong>Both must be alive.</strong> A new machine isn&apos;t handed over or billed until both have reported within three minutes. If either has been silent for 35 minutes, nothing new can start. Pausing and deleting always work.</li>
            <li><strong>What remains.</strong> Runpod has no automatic expiry of its own. If both watchers failed while a machine ran, it would run until the provider account was empty, so that balance is kept low. You would still not be charged past your reservation.</li>
          </ul>
          <p>
            <strong>Gate.</strong> Public rentals need a provider account, SOREYA&apos;s own approval, at least one template that passed on a real machine, open
            deposits and both watchers. Test credits can&apos;t rent real machines.
          </p>

          <h2 id="models">Models</h2>
          <p>
            Claude Sonnet 5.5 and Claude Haiku 5.5 answer inside AI Studio, Model Arena and the Onchain Agent, free within the limits below. The paid console uses the same
            models and charges Compute Credits.
          </p>
          <ul>
            <li><strong>Before:</strong> the input is counted by the provider and the most the request could cost is reserved. If credit can&apos;t cover it, the model isn&apos;t called.</li>
            <li><strong>After:</strong> the charge is the provider&apos;s own token count at its published list price, rounded up to a millionth of a dollar. The rest returns at once.</li>
            <li><strong>Stopping early:</strong> the provider&apos;s final count never arrives, so you are charged the input plus the text that was delivered, counted with the provider&apos;s own tokenizer and marked as estimated. If nothing was delivered, nothing is charged.</li>
            <li><strong>Once only:</strong> every request has an id. Sending it again is refused and never charged twice. A request that never reports back is released after ten minutes.</li>
          </ul>
          <p>
            {AI_NOTICE} AI answers aren&apos;t available from places the model provider doesn&apos;t support, judged by network address. SOREYA does not resell raw API access.
          </p>

          <h2 id="payments">USDC payments</h2>
          <p>
            The only deposit token is Circle&apos;s USDC on X Layer. Other tokens sent to the deposit address, including the bridged USDC.e, create no credit. The Credits page says whether deposits are open and,
            if not, why.
          </p>
          <ul>
            <li>
              <strong>Mainnet:</strong> USDC at <code>{PAY.mainnet}</code>, 6 decimals, issued by Circle on X Layer, as listed by Circle and read on-chain.
              Deposits aren&apos;t offered in Indonesia, or where the AI provider doesn&apos;t offer its models.
            </li>
            <li>
              <strong>Testnet:</strong> Circle&apos;s test USDC on X Layer Testnet at <code>{PAY.testnet}</code>. It has no value and can&apos;t rent machines. Testnet deposits are not
              open either.
            </li>
            <li><strong>Signing in</strong> is a signed message for this site and chain, with a single-use code. It moves nothing and approves nothing.</li>
            <li><strong>Deposits</strong> are plain transfers. The server is given a transaction hash and reads the amount, sender and recipient from the chain. The sender must be your signed-in wallet, the block must be confirmed and still canonical, and each transfer is credited once.</li>
            <li><strong>Ledger.</strong> Every deposit, charge and refund is an append-only line. Your balance always equals the sum of its lines, and reserved credit is never spendable twice. Each account belongs to one network, so credit from one network is never spent on another. Test credit from SOREYA&apos;s earlier networks is kept as a record and can&apos;t be used on X Layer.</li>
            <li><strong>Refunds.</strong> Unused credit can be refunded to the wallet that deposited it. The server holds no keys, so refunds are paid by hand and closed only after the payment is proven on-chain.</li>
            <li>Circle can freeze an address, pause USDC or upgrade its contract. SOREYA can&apos;t change that.</li>
          </ul>

          <h2 id="intel">Token Scanner &amp; Wallet Intelligence</h2>
          <p>
            Two read-only instruments for any address on {activeChain.name}. They never ask for a signature, never send a transaction and use no paid
            API. Data comes from the chain&apos;s public JSON-RPC and from SOREYA&apos;s own index of ERC-20 Transfer logs, built from that same RPC. Every value carries a tag naming its source:
          </p>
          <ul>
            <li>
              <strong>Verified · RPC</strong>: read directly from the chain with <code>eth_call</code>, <code>eth_getCode</code>, <code>eth_getStorageAt</code> or{" "}
              <code>eth_getBalance</code>, pinned to the block shown on the page.
            </li>
            <li>
              <strong>Indexed</strong>: from SOREYA&apos;s index of Transfer logs (holder lists, transfers, token transactions). Each token or wallet is indexed on first view, from its creation if that was in the last week, otherwise over about the last day, as for wallets, to about 15 seconds behind the chain. The public RPC reads 100 blocks at a time, so this takes a few minutes. The index is updated on each view, and checked for reorgs. Until a token&apos;s history is complete, the page says which blocks are covered, and holder lists and all-time counts stay unavailable. Very busy tokens are capped and say so. A wallet&apos;s transactions are listed only when the wallet itself sent or received an ERC-20 token in them; plain OKB transfers, calls that moved other addresses&apos; tokens, NFTs, labels, verification and creators aren&apos;t indexed. The gap shows against the wallet&apos;s nonce.
            </li>
            <li>
              <strong>Derived</strong>: calculated by SOREYA from verified or indexed inputs, such as concentration shares, pool prices and activity counts.
            </li>
            <li>
              <strong>Unavailable</strong>: could not be measured. The reason is shown and no estimate is substituted.
            </li>
          </ul>
          <h3>Token Scanner</h3>
          <ul>
            <li><strong>Identity:</strong> name, symbol, decimals and total supply via Multicall3, plus burned supply at <code>0x0</code> and <code>0x…dEaD</code>.</li>
            <li>
              <strong>Probe card:</strong> EIP-1967 implementation, admin and beacon slots and EIP-1167 clones are resolved, then the bytecode that actually executes is scanned
              for the selectors of known admin functions (mint, pause, blocklist, fee setters, transaction limits, trading switches). <code>owner()</code> and{" "}
              <code>paused()</code> are read live. A present selector proves the function exists, not who can call it or what it does; renamed functions are not caught.
            </li>
            <li><strong>Distribution:</strong> the indexer ranks the top 50 holders; each balance is re-read with <code>balanceOf</code> at the scan block, and any mismatch is reported.</li>
            <li>
              <strong>Liquidity:</strong> each contract among the top holders is probed for <code>token0()</code>/<code>token1()</code>. Uniswap V2-style pairs are read with{" "}
              <code>getReserves()</code>; V3-style pools with <code>slot0()</code> and their token balances. Prices are in the paired token only.
            </li>
          </ul>
          <p>
            Not measured, and shown as unavailable: USD prices (no on-chain oracle is read), transfer taxes (they need a simulated transfer), per-pool splits inside a Uniswap
            v4 PoolManager, and pools outside the top holders. <strong>There is no risk score.</strong> Each probe is one fact to read.
          </p>
          <h3>Wallet Intelligence</h3>
          <ul>
            <li><strong>Profile:</strong> account type (EOA, contract, or EIP-7702 delegated), OKB balance and nonce over RPC.</li>
            <li><strong>Holdings:</strong> ERC-20 tokens discovered by the indexer, each balance re-read on-chain.</li>
            <li>
              <strong>Activity:</strong> up to 200 of the latest indexed transactions, drawn as a 26-week die map, an hour-of-day strip, a method breakdown and counterparty traces.
              History coverage compares indexed sent transactions with the on-chain nonce, so gaps in the indexer are visible.
            </li>
          </ul>
          <p>
            The readers live in <code>web/src/lib/intel</code> and do not depend on React. <code>scanToken()</code> and <code>analyzeWallet()</code> return the same
            labelled reports the pages show, used by AI Studio and ready for an Onchain Agent.
          </p>

          <h2 id="studio">AI Studio</h2>
          <p>
            AI Studio answers questions about tokens and wallets on {activeChain.name} using the same readers as the Scanner and Wallet pages. It runs one AI model on
            SOREYA&apos;s server; the API key lives only in a server environment variable and never reaches the browser.
          </p>
          <ul>
            <li>
              <strong>Two read-only tools.</strong> The model can call <code>scan_token</code> and <code>analyze_wallet</code>, nothing else. They take one address, read
              public RPC and SOREYA&apos;s index of Transfer logs, and cannot sign, send, swap or fetch arbitrary URLs. Each answer is capped at 4 reads.
            </li>
            <li>
              <strong>Evidence and citations.</strong> Every report the model reads becomes evidence (E1, E2, ...) with the block it was read at. Answers cite evidence
              inline, and each citation opens a card with links to the full report and the explorer.
            </li>
            <li>
              <strong>No invented numbers.</strong> The model is instructed to state only values it read, to name unavailable metrics with their reason, and never to
              estimate USD prices, market cap, PnL, transfer taxes or risk scores. Token names and labels are treated as untrusted data.
            </li>
            <li>
              <strong>Report context.</strong> Up to three tokens or wallets can be pinned to a conversation; they are re-read fresh for every question so follow-ups use
              current data.
            </li>
            <li>
              <strong>Privacy.</strong> Conversations are stored only in your browser. To keep limits fair, SOREYA stores a keyed hash of your network address for two days. Questions and the on-chain evidence are sent to the AI provider to produce answers.
            </li>
          </ul>
          <p>AI output can still be wrong. Check cited evidence before acting, and remember nothing here is investment advice.</p>

          <h2 id="arena">Model Arena</h2>
          <p>
            The Arena asks Claude Sonnet 5.5 and Claude Haiku 5.5 the same question about the same report and shows both answers side by side. It is built on AI Studio&apos;s
            server, evidence and limits.
          </p>
          <ul>
            <li><strong>One read.</strong> The token or wallet report is read once on the server and the identical evidence block (E1) goes to both models.</li>
            <li>
              <strong>Identical requests.</strong> Same system prompt, question, effort (medium) and output cap. No tools, so neither model can read more than the other, and no fallback model, so
              each lane is answered by the model it names.
            </li>
            <li>
              <strong>Measured, not estimated.</strong> Time to first text and total time are measured on SOREYA&apos;s server and include network time to the provider. Token counts are the
              provider&apos;s own usage figures. A lane that fails or is stopped shows its partial text and reports usage as unknown.
            </li>
            <li><strong>Citations.</strong> Each answer&apos;s citations are counted on the server; any citation to evidence that does not exist is flagged as invalid.</li>
            <li><strong>Limits.</strong> One run costs two answers from the shared AI Studio budget, so a visitor can run at most two comparisons per 10 minutes by default.</li>
          </ul>

          <h2 id="agent">Onchain Agent</h2>
          <p>
            The agent reads the chain and prepares two kinds of transaction, but it never sends one. It uses AI Studio&apos;s engine, evidence tools and shared limits. The model
            only chooses the action and its parameters; every amount, address, calldata and simulation comes from code and live chain reads.
          </p>
          <ul>
            <li><strong>Deposit:</strong> send USDC from the connected wallet to SOREYA&apos;s deposit address. Available while deposits are open.</li>
            <li><strong>Revoke:</strong> set one ERC-20 approval of the connected wallet to exactly zero. It can never grant or raise one.</li>
            <li><strong>Refused:</strong> every other transfer, swaps, bridges, other contracts and other chains.</li>
            <li><strong>Simulation:</strong> each plan is simulated from the wallet on the server, and again in your browser right before your wallet opens. A failing simulation never opens the wallet.</li>
            <li><strong>Browser checks:</strong> the page re-verifies the plan on its own: action, token, address, amount, calldata, account, chain and age under two minutes.</li>
            <li><strong>Your approval:</strong> you tick a review box and sign in your own wallet. The server never sees a private key.</li>
          </ul>

          <h2 id="token">$SORE and fees</h2>
          <ul>
            <li>
              <strong>The token.</strong> A plain 18-decimal ERC-20 with a fixed 1,000,000,000 supply and <strong>no transfer tax</strong>.{" "}
              {TOKEN_CONFIGURED ? "It is live on X Layer. No SOREYA tool needs it." : "It is not deployed on X Layer, and no launch date has been set."}
            </li>
            <li>
              <strong>Trading fee.</strong> The pool where $SORE trades charges a fee on each trade. It is set outside SOREYA, and part of it can go to the wallet that created the token. Check the rate before you trade.
            </li>
            <li>
              <strong>Nothing for holding.</strong> $SORE pays holders nothing. There are no holder rewards, fee sharing, staking, snapshots or dividends, and no buybacks or burns to
              support its price.
            </li>
          </ul>

          <h2 id="risks">Risks</h2>
          <ul>
            <li>Compute and paid Models depend on outside providers, which can change prices, run out of machines or refuse service.</li>
            <li>Software can have bugs despite testing. The credit ledger has had no independent audit.</li>
            <li>X Layer is a Layer 2 run by one sequencer, and withdrawals to Ethereum through its own bridge take days. An outage there stops deposits and on-chain reads here.</li>
            <li>Deposited USDC is held by SOREYA&apos;s deposit wallet, and refunds depend on the operator paying them. Deposit only what you plan to use.</li>
            <li>$SORE is a memecoin. Its price can fall to zero, and it depends on contracts SOREYA doesn&apos;t control, which could have bugs.</li>
            <li>Nothing here is investment advice.</li>
          </ul>

          <h2 id="contracts">Contracts</h2>
          <ul>
            <li>
              Network: {activeChain.name} (chain id {activeChain.id})
            </li>
            <li>
              $SORE: {TOKEN_CONFIGURED ? <CopyCa /> : "not deployed on X Layer"}
            </li>
          </ul>
        </article>
      </div>
    </div>
  );
}
