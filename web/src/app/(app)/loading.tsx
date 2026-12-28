import { LogoMark } from "@/components/Wordmark";

export default function Loading() {
  return (
    <div className="loading" role="status">
      <LogoMark />
      <span className="sr-only">Loading</span>
    </div>
  );
}
