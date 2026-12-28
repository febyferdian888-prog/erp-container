import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";

export interface Destination {
  href: string;
  name: string;
  /** What the reader finds there, in one sentence. */
  text: string;
  icon?: LucideIcon;
}

/** Pages to choose from, each with a sentence about what is behind it. */
export function LinkList({ title, note, items, children }: { title: string; note?: string; items: Destination[]; children?: React.ReactNode }) {
  return (
    <section className="panel" aria-label={title}>
      <div className="panel-head">
        <div>
          <h2 className="panel-title">{title}</h2>
          {note && <p className="panel-note">{note}</p>}
        </div>
      </div>
      {children}
      <ul>
        {items.map(({ href, name, text, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="go">
              {Icon && <span className="go-icon"><Icon aria-hidden="true" /></span>}
              <span className="go-body"><span className="go-name">{name}</span><span className="go-text">{text}</span></span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
