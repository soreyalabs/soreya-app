import type { Metadata } from "next";
import { AppCloud } from "@/components/v2/AppPages";

export const metadata: Metadata = { title: "GPU Cloud", description: "Live GPUs, checked templates, SSH and web access, billed by the second from Compute Credits." };

export default function Page() {
  return <AppCloud />;
}
