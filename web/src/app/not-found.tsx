import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="lost">
      <h1>
        Nothing is seated here. <span>The page doesn&apos;t exist.</span>
      </h1>
      <p>
        <Link className="v2go" href="/">
          Home
        </Link>{" "}
        <Link className="v2go" href="/app">
          App
        </Link>
      </p>
    </main>
  );
}
