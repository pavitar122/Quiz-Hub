import { Fragment, memo } from "react";
import { readMaths } from "@/lib/fractions.mjs";

// The text of a question, option or explanation. With `maths` on, its fractions
// are drawn one above the other: "wL²/8EI" in the database, a real fraction here.
export default memo(function MathText({ text, maths }) {
  return maths ? draw(readMaths(text)) : text;
});

function draw(nodes, inPower) {
  return nodes.map((n, i) => {
    if (typeof n === "string") return n;
    if (n.tall) return <span key={i} className="tall">{n.tall}</span>;
    if (n.sup) return <sup key={i} className={n.high ? "high" : undefined}>{draw(n.sup, true)}</sup>;
    // a power is too small for two lines: H³ᐟ²
    if (inPower) return <Fragment key={i}>{draw(n.top, true)}/{draw(n.bottom, true)}</Fragment>;
    // the slash is hidden: it is there for screen readers and for copied text
    return <span key={i} className="frac"><span>{draw(n.top)}</span><i>/</i><span>{draw(n.bottom)}</span></span>;
  });
}
