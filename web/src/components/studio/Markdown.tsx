"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/**
 * Small, safe Markdown renderer for model output: builds React elements only (no HTML injection).
 * Supports headings, lists, tables, code fences, bold/italic/code, evidence citations [E1] and 0x addresses.
 */
export function Markdown({ text, onCite, known }: { text: string; onCite?: (id: string) => void; known?: Set<string> }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const inl = (s: string) => inline(s, onCite, known);
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(
        <pre key={out.length} className="md__pre">
          <code>{buf.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const Tag = (["h3", "h3", "h4", "h5"] as const)[h[1].length - 1];
      out.push(
        <Tag key={out.length} className="md__h">
          {inl(h[2])}
        </Tag>,
      );
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const row = (s: string) => s.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = row(l);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
      out.push(
        <div key={out.length} className="md__table">
          <table className="t">
            <thead>
              <tr>
                {head.map((c, k) => (
                  <th key={k}>{inl(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, k) => (
                <tr key={k}>
                  {r.map((c, j) => (
                    <td key={j}>{inl(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      const L = ordered ? "ol" : "ul";
      out.push(
        <L key={out.length} className="md__list">
          {items.map((it, k) => (
            <li key={k}>{inl(it)}</li>
          ))}
        </L>,
      );
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(l)) {
      out.push(<hr key={out.length} className="md__hr" />);
      i++;
      continue;
    }
    if (!l.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*([-*•]|\d+[.)])\s+|\s*\|)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    out.push(
      <p key={out.length} className="md__p">
        {inl(para.join(" "))}
      </p>,
    );
  }
  return <div className="md">{out}</div>;
}

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[E\d+(?:\s*,\s*E\d+)*\]|0x[0-9a-fA-F]{40}|\*[^*\s][^*]*\*)/g;

function inline(s: string, onCite?: (id: string) => void, known?: Set<string>): ReactNode {
  const parts = s.split(TOKEN);
  return parts.map((p, k) => {
    if (!p) return null;
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={k}>{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`")) return <code key={k}>{p.slice(1, -1)}</code>;
    if (/^\[E\d+/.test(p)) {
      const ids = p.slice(1, -1).split(",").map((x) => x.trim());
      return (
        <Fragment key={k}>
          {ids.map((id) => (
            <button key={id} type="button" className={`cite ${known && !known.has(id) ? "cite--stale" : ""}`} onClick={() => onCite?.(id)} title={known && !known.has(id) ? "Evidence from an earlier answer" : `Show evidence ${id}`}>
              {id}
            </button>
          ))}
        </Fragment>
      );
    }
    if (/^0x[0-9a-fA-F]{40}$/.test(p))
      return (
        <Link key={k} href={`/wallet?address=${p}`} className="md__addr mono" title="Open in Wallet Intelligence">
          {p.slice(0, 6)}…{p.slice(-4)}
        </Link>
      );
    if (p.length > 2 && p.startsWith("*") && p.endsWith("*")) return <em key={k}>{p.slice(1, -1)}</em>;
    return <Fragment key={k}>{p}</Fragment>;
  });
}
