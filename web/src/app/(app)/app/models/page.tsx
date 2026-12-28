import type { Metadata } from "next";
import { AppModels } from "@/components/v2/AppPages";

export const metadata: Metadata = { title: "Models", description: "Model prices and the tools they run in." };

export default function Page() {
  return <AppModels />;
}
