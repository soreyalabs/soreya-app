"use client";

import Link from "next/link";
import { Split } from "@/components/Split";
import { Templates, useRentals } from "@/components/v2/Cloud";
import { GpuMarket } from "@/components/v2/GpuMarket";
import { Facts, Head, Opener, Page, Path, StockGpu } from "@/components/v2/parts";

export default function ComputePage() {
  const { data } = useRentals();
  return (
    <Page>
      <Opener id="compute" title={"Rent the card.\n~Stop when\n~you're done."}>
        <p>A real GPU set aside for you, billed by the second. Render, generate, train or just open a notebook. Runpod is the first provider.</p>
      </Opener>
      <StockGpu />
      <section className="wrap section" aria-labelledby="rack">
        <Head id="rack" title={"The whole rack,\n~as it stands now."}>
          The longer the line, the more memory. Mint lines have a machine free.
        </Head>
        <GpuMarket action={() => <Link className="btn" href="/app/cloud">Configure in GPU Cloud</Link>} />
      </section>
      <section className="wrap section" aria-labelledby="run">
        <Head id="run" title={"Arrive with\n~the tools laid out."}>
          Each image was opened and read before it was listed. What isn&apos;t inside is said as plainly as what is.
        </Head>
        <Templates tested={data?.limits.tested} />
      </section>
      <section className="slab" aria-labelledby="session">
        <div className="wrap">
          <Head id="session" title={"A session, start to stop."}>
            Every step is tested against a stand-in for the provider, and the main ones on real GPUs too.
          </Head>
          <Path
            steps={[
              ["Deposit", "USDC becomes credit after it confirms."],
              ["Reserve", "Credit for the whole session is set aside before a machine is requested, so it can't cost more."],
              ["Connect", "You get a direct SSH address. JupyterLab and ComfyUI open on the web only if you ask, each behind its own log-in."],
              ["Run", "Billed by the second from the moment the machine answers. Pause to end GPU billing and keep the disk."],
              ["End", "You delete it, or a limit does. The disk is wiped and the rest of the reservation comes back."],
            ]}
          />
        </div>
      </section>
      <section className="wrap section duo" aria-labelledby="off">
        <div>
          <Split id="off" className="statement" text={"Three ways\n~it switches off."} />
        </div>
        <Facts
          rows={[
            ["Your limit", "A longest session and a daily amount you choose. The first ends a machine, the second refuses a new one. Pauses have a limit too."],
            ["The shut-off job", "Checks every machine each minute, ends overdue ones, and ends any it doesn't recognise."],
            ["The watchdog", "Runs on a separate server, with no access to SOREYA's site or database. Each machine carries its limits in its name, and the watchdog acts on that alone."],
            ["If either is quiet", "A new machine isn't handed over or billed until both have reported within three minutes. If either has been silent for 35 minutes, nothing new can start."],
          ]}
        />
      </section>
      <section className="wrap section duo" aria-labelledby="stand">
        <div>
          <Split id="stand" className="statement" text={"Where it stands."} />
          <Link className="v2go" href="/docs#compute">
            GPU Cloud in the docs
          </Link>
        </div>
        <Facts
          rows={[
            ["Working", "Live catalogue, prices and stock. Templates, reservation, start, SSH and web access, live readings, pause, resume, delete, metering and every limit, tested against a stand-in for Runpod's API. Start, access, readings, pause, resume and delete were also proven on real GPUs."],
            ["Small at first", "Few machines at a time and short sessions. When every place is taken, or the provider balance can't cover another session, nothing new starts. GPU Cloud shows whether renting is open to you."],
            ["Not a Runpod partner", "SOREYA rents from Runpod with its own account and isn't endorsed by it. If Runpod objects to this use, renting stops."],
            ["Templates", "Each must pass a test on a real GPU before it can be rented. PyTorch and ComfyUI have."],
          ]}
        />
      </section>
    </Page>
  );
}
