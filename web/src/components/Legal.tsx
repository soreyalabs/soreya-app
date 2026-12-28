import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { LEGAL_DATE, OPERATOR } from "@/lib/legal";

type Operator = NonNullable<typeof OPERATOR>;

export function Legal({ title, intro, children }: { title: string; intro: string; children: (o: Operator) => ReactNode }) {
  if (!OPERATOR) notFound();
  return (
    <div className="wrap page">
      <PageHeader title={title}>{intro}</PageHeader>
      <article className="prose">
        <p>In effect from {LEGAL_DATE}.</p>
        {children(OPERATOR)}
        <h2>Contact</h2>
        <p>
          SOREYA is operated by {OPERATOR.name}, {OPERATOR.country}. Write to <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>.
        </p>
      </article>
    </div>
  );
}
