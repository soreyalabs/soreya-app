// Re-mounts on every navigation: a mint scan line sweeps the viewport and the page rises in.
// Both are disabled under prefers-reduced-motion.
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="route-scan" aria-hidden />
      <div className="page-enter">{children}</div>
    </>
  );
}
