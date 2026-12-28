// Re-mounts per route inside the persistent workspace: a short settle, no full-page sweep.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="ws-enter">{children}</div>;
}
