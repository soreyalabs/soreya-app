import type { CSSProperties, ElementType } from "react";

/**
 * Kinetic headline: each word rises out of its own mask when the element enters view
 * (`.in` is added by useReveal). Screen readers get the plain sentence.
 */
export function Split({ text, as: Tag = "h2", className = "", id }: { text: string; as?: ElementType; className?: string; id?: string }) {
  const lines = text.split("\n");
  let i = 0;
  return (
    <Tag className={`kin ${className}`} id={id} aria-label={text.replace(/\n~?/g, " ")}>
      {lines.map((line, li) => (
        <span key={li} aria-hidden style={{ display: "block" }} className={li > 0 && line.startsWith("~") ? "dim-line" : undefined}>
          {line
            .replace(/^~/, "")
            .split(" ")
            .map((w) => {
              const k = i++;
              return (
                <span key={k} className="w">
                  <span style={{ "--i": k } as CSSProperties}>{w}&nbsp;</span>
                </span>
              );
            })}
        </span>
      ))}
    </Tag>
  );
}
