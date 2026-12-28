import { createConfig, http, cookieStorage, createStorage } from "wagmi";
import { injected } from "wagmi";
import type { Address, Chain } from "viem";
import { xLayer, xLayerTestnet } from "viem/chains";

/** X Layer, OKX's OP Stack L2; gas is OKB. RPCs from X Layer's docs, each checked with eth_chainId. */
const explorer = (url: string) => ({ default: { name: "OKLink", url } });
const rpc = (url: string) => ({ default: { http: [url] } });
export const xlayerMainnet: Chain = { ...xLayer, name: "X Layer", rpcUrls: rpc("https://rpc.xlayer.tech"), blockExplorers: explorer("https://www.oklink.com/xlayer") };
export const xlayerTestnet: Chain = { ...xLayerTestnet, name: "X Layer Testnet", rpcUrls: rpc("https://testrpc.xlayer.tech/terigon"), blockExplorers: explorer("https://www.oklink.com/x-layer-testnet") };

/** Only the two X Layer networks can be selected. A setting left over from another chain stops the build instead of guessing. */
const envChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || xlayerTestnet.id);
if (envChainId !== xlayerMainnet.id && envChainId !== xlayerTestnet.id) throw new Error(`NEXT_PUBLIC_CHAIN_ID is ${envChainId}; SOREYA runs on X Layer only: ${xlayerTestnet.id} (X Layer Testnet) or ${xlayerMainnet.id} (X Layer).`);
const envRpc = process.env.NEXT_PUBLIC_RPC_URL;
export const activeChain: Chain = envChainId === xlayerMainnet.id ? xlayerMainnet : xlayerTestnet;
export const isMainnet = activeChain.id === xlayerMainnet.id;

/** $SORE, a plain ERC-20. */
export const TOKEN_ADDRESS = (process.env.NEXT_PUBLIC_TOKEN_ADDRESS ?? "") as Address;
export const TOKEN_CONFIGURED = /^0x[0-9a-fA-F]{40}$/.test(TOKEN_ADDRESS);

export const wagmiConfig = createConfig({
  chains: [activeChain],
  connectors: [injected({ shimDisconnect: true })],
  transports: { [activeChain.id]: http(envRpc || activeChain.rpcUrls.default.http[0]) },
  ssr: true,
  storage: createStorage({ storage: cookieStorage }),
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}

export function explorerTx(hash: string) {
  const url = activeChain.blockExplorers?.default.url;
  return url ? `${url}/tx/${hash}` : undefined;
}
export function explorerAddress(addr: string) {
  const url = activeChain.blockExplorers?.default.url;
  return url ? `${url}/address/${addr}` : undefined;
}
