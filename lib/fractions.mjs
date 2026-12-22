// Finds the fractions and powers in a line of text, so the app can draw them the
// way they are written by hand. The text in the database stays plain: "wL²/8EI".
//
// What becomes a fraction ("Fractions" in README.md says it for people who add questions):
//   wL²/8EI, 2/3, span/250, (a + b)/(c + d)   symbols, numbers or brackets around the slash
//   stress / strain, stress ÷ strain          words, when there are spaces around the slash
// What stays on the line: units (N/mm², m³/s), words (is/are, water/cement), 1/10th, Rs 500/-

const UNIT_WORDS = "N kN KN MN mN GN kgf tf Pa kPa MPa GPa J kJ MJ W kW MW mm cm dm m km µm μm µ ft in inch mg g gm gms Gm kg Kg KG µg μg cc cum cumec cumecs cu.m cu.cm sqm sqmm sqcm sq.m sq.cm sq.mm t tonne tonnes ton l lit litre litres liter liters ml mL Ml ML MLD L s sec Sec second seconds min minute minutes h hr hrs hour hours day days d year yr ha hect hectare hectares person capita head bag meter metre meters metres mol meq °C dyne Dyne dynes slug lakh vehicle Calories Calorie gram grams KNm kNm Nm kN-m N-m kN.m N.m N·m N·s kN·m kg-cm kgf·s N-sec Ns dyne·s m·s cm-sec Cm M ppm lane rad mho ohm Ω µΩ cu Kgf m2s m²s".split(" ");
const UNITS = new Set(UNIT_WORDS);
// Letters that are units and also symbols: units only after a number or next to a longer unit.
const PAIRS = new Set(["N/m", "m/s", "g/L", "g/l", "m/N", "N/C", "N/s", "m/h", "m/d", "t/m", "W/m", "J/s", "C/s", "s/m", "J/m", "g/m"]);
// Short words that would pass for symbols.
const SHORT = new Set("air leg day non an and or is are was be on off to of in by at as it so if we no do up hot dry wet low tag lap tie rod bar the for per not its has can big top end use one two all kg-m BIS ISO IRC PVC NIT XEN SDO JE CPM PERT RCC CC BG MG NG RF UPV u/s d/s value where than then with from this that gives gave when each".split(" "));
// Names people write with a slash, not divisions: bitumen grades, codes and well-known ratios.
const NAMES = new Set(["c/c", "w/c", "C/N", "F/M", "u/s", "d/s", "v/s", "BM/SF", "wt/vol", "30/40", "60/70", "80/100", "100/120", "80/20", "875/1893", "1980/87"]);
const FUNCTIONS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "cosec", "log", "loge", "ln", "sqrt", "exp", "sinh", "cosh", "tanh"]);
const SYMBOL_WORDS = new Set(["gamma", "sigma", "theta", "alpha", "beta", "delta", "gamma_w", "gamma_d", "gamma_sub", "gamma_sat", "sigma1", "sigma2", "sigma3", "emax", "emin", "NPSH", "Leff", "Zefy", "Agfy", "phi"]);

const OPEN = { "(": ")", "[": "]", "{": "}" };
const LETTER = "\\p{L}∂∇∆ΣƩ∫°%‰∞";
const MARKS = "\\p{M}₀-₉₊₋₌₍₎⁰-⁹⁺⁻⁼⁽⁾²³¹ᵀᴺⁿⁱ′″’'";
const READY = /^[¼-¾⅐-⅞]$/; // ½, ⅓ and the like, as one small character
const TOKEN = new RegExp([
  "(?<space>\\s+)",
  "(?<num>\\d+(?:,\\d+)*(?:\\.\\d+)?[" + MARKS + "]*|\\.\\d+)",
  "(?<mark>[" + MARKS + "]+)",
  "(?<word>[δu]\\*(?![\\p{L}\\d])|[" + LETTER + "](?:[" + LETTER + MARKS + "\\d]|_(?=[" + LETTER + "\\d])|,(?=(?:max|min|lim)\\b))*)",
  "(?<other>[\\s\\S])",
].join("|"), "uy");

// ---------- text -> tokens, with brackets and powers as one token ----------
function scan(text) {
  const flat = [];
  TOKEN.lastIndex = 0;
  for (let m; TOKEN.lastIndex < text.length && (m = TOKEN.exec(text));) {
    const g = m.groups;
    const kind = g.space ? "space" : g.num ? "num" : g.word ? "word" : g.mark ? "mark" : "op";
    if (READY.test(m[0])) {
      const [top, bottom] = m[0].normalize("NFKC").split("⁄").map((s) => [{ kind: "num", s }]);
      flat.push({ kind: "frac", top, bottom });
    } else flat.push({ kind, s: m[0] });
  }
  return flat;
}

function nest(flat) {
  // brackets that have a partner; the others are plain characters, as in "a) one"
  const partner = new Map(), open = [];
  flat.forEach((t, i) => {
    if (t.kind !== "op") return;
    if (OPEN[t.s]) open.push(i);
    else if (")]}".includes(t.s)) {
      const at = open.findLastIndex((j) => OPEN[flat[j].s] === t.s);
      if (at >= 0) { partner.set(open[at], i); open.length = at; }
    }
  });
  const build = (from, to) => {
    const out = [];
    for (let i = from; i < to; i++) {
      const t = flat[i];
      if (partner.has(i) && partner.get(i) < to) {
        const end = partner.get(i);
        out.push({ kind: "group", open: t.s, close: flat[end].s, items: build(i + 1, end) });
        i = end;
      } else out.push(t);
    }
    // ^(1/3), ^2, ^-5, ^0.25
    for (let i = 1; i < out.length - 1; i++) {
      if (out[i].s !== "^" || out[i - 1].kind === "space") continue;
      const minus = /^[-−–]$/.test(out[i + 1].s || "") ? 1 : 0;
      const p = out[i + 1 + minus];
      if (!p || !["num", "word", "group"].includes(p.kind)) continue;
      const items = p.kind === "group" && !minus ? p.items : out.slice(i + 1, i + 2 + minus);
      out.splice(i, 2 + minus, { kind: "sup", items });
    }
    return out;
  };
  return build(0, flat.length);
}

const plain = (items) => items.map((t) => t.kind === "group" ? t.open + plain(t.items) + t.close : t.kind === "sup" ? "^" + plain(t.items) : t.kind === "frac" ? `${plain(t.top)}/${plain(t.bottom)}` : t.s).join("");

// ---------- what a token is ----------
const unitName = (s) => s.replace(/[′']$/, "").replace(/[\d⁰-⁹⁻¹²³]+$/u, "");
const isUnit = (t) => t?.kind === "word" && UNITS.has(unitName(t.s)) && !/^[Ldhl][\d⁰-⁹²³]/.test(t.s);
const isProse = (t) => t?.kind === "word" && !FUNCTIONS.has(t.s) && !SYMBOL_WORDS.has(t.s)
  && (SHORT.has(t.s) || /^[A-Za-z][a-z]{3,}(['’]s)?$/.test(t.s) && /[aeiouy]/i.test(t.s));
const isSlash = (t) => t?.kind === "op" && (t.s === "/" || t.s === "÷");
const isTimes = (t) => t?.kind === "op" && "·*×.∙⋅".includes(t.s);
const isRoot = (t) => t?.s === "√" || t?.s === "∛";
const isFunction = (t) => t?.kind === "word" && FUNCTIONS.has(t.s.replace(/[²³⁻¹]+$/, ""));
const isPower = (t) => t?.kind === "sup" || t?.kind === "mark";
const isFactor = (t) => ["num", "word", "group", "sup", "mark", "frac"].includes(t?.kind) || isRoot(t);

// ---------- the two sides of a slash with no spaces ----------
function leftTight(items, at) {
  let i = at;
  while (i > 0 && (isFactor(items[i - 1]) || (i < at && isTimes(items[i - 1]) && isFactor(items[i - 2])))) {
    i--;
    if (isProse(items[i])) { if (i < at - 1) i++; break; }
  }
  // 4σ cos θ/(wd): the angle belongs to its function
  if (items[i - 1]?.kind === "space" && isFunction(items[i - 2])) return i - 2;
  return i;
}

function rightTight(items, at) {
  let i = at;
  if (/^[-−–]$/.test(items[i]?.s || "") && isFactor(items[i + 1])) i++;
  if (items[i]?.kind === "group") return isPower(items[i + 1]) ? i + 2 : i + 1;
  while (isFactor(items[i])) {
    const t = items[i++];
    if (isProse(t)) break;
    if (isFunction(t) && !/^sec[²³]?$/.test(t.s) && items[i]?.kind === "space" && isFactor(items[i + 1])) { i++; continue; } // P/sin α
    if (t.kind === "num" && /^(st|nd|rd|th)$/.test(items[i]?.s || "")) break;
    if (t.kind === "group") { if (isPower(items[i])) i++; break; }
  }
  return i;
}

function staysOnLine(left, right, before) {
  const a = left.findLast((t) => !isPower(t)) || left[0], b = right[0];
  if (NAMES.has(plain(left) + "/" + plain(right))) return true;
  if (right.length === 1 && b.s?.startsWith("°")) return true; // 12 × 10⁻⁶/°C
  if (left.length === 1 && a.kind === "group" && isProse(before) && isProse(b)) return true; // Pension Scheme (NPS)/Pension Yojana
  if (isProse(a) && right.some(isProse)) return true;
  if (left.length === 1 && isProse(a) && b.kind !== "num" && b.kind !== "group" && !isRoot(b)) return true;
  if (right.length === 1 && isProse(b) && a.kind !== "num" && a.kind !== "group") return true;
  if (isUnit(a) && right.every((t) => isUnit(t) || isPower(t) || (t.kind === "group" && t.items.every((x) => isUnit(x) || isTimes(x) || x.kind === "space")))) {
    const long = [a, b].some((t) => t.kind !== "group" && unitName(t.s).length > 1);
    return long || left.length > 1 || before?.kind === "num" || PAIRS.has(`${unitName(a.s)}/${unitName(plain([b]))}`) || /[²³23]$/.test(plain([b]));
  }
  return false;
}

// ---------- the two sides of a slash with spaces ----------
const ENDS = /^[=≈≅≃≡+\-−–—,;:.?!∝→⇒<>≤≥|“”"]$/;
const isEnd = (t) => !t || (t.kind === "op" && ENDS.test(t.s)) || (isSlash(t) && !t.tight) || (t.kind === "space" && t.s.includes("\n"));
const isHyphen = (items, i) => /^[-–]$/.test(items[i].s) && isProse(items[i - 1]) && isProse(items[i + 1]); // non-volatile
const NOT_IN_NAME = new Set("fits is are so it as that this which gives means shows where when then".split(" "));

function leftLoose(items, at, rightWords) {
  let i = at;
  while (items[i - 1]?.kind === "space") i--;
  const end = i;
  let words = isProse(items[i - 1]) || (items[i - 1]?.kind === "group" && items[i - 2]?.kind === "space" && isProse(items[i - 3]) && !SHORT.has(items[i - 3].s));
  if (!words && rightWords) { // change of e ÷ change of pressure
    let j = i;
    while (j > 0 && !isEnd(items[j - 1]) && !isProse(items[j - 1])) j--;
    words = items[j - 1]?.s === "of";
  }
  while (i > 0 && !(isEnd(items[i - 1]) && !isHyphen(items, i - 1) && !(isTimes(items[i - 1]) && isFactor(items[i - 2]) && items[i]?.kind !== "space"))) {
    if (!words && isProse(items[i - 1])) break;
    i--;
  }
  while (items[i]?.kind === "space") i++;
  const run = items.slice(i, end);
  const clean = i === 0 || /[=:(]/.test(items.slice(0, i).filter((t) => t.kind !== "space").pop()?.s || "") ;
  if (words && (!clean || run.some((t) => NOT_IN_NAME.has(t.s)))) return null;
  return run.length ? [i, end] : null;
}

function rightLoose(items, at) {
  let i = at;
  while (items[i]?.kind === "space") i++;
  const start = i;
  if (/^[-−–]$/.test(items[i]?.s || "")) i++;
  if (items[i]?.kind === "group") {
    i++;
    if (isPower(items[i])) i++;
    return [start, i];
  }
  const words = isProse(items[i]);
  let end = i;
  while (i < items.length) {
    const t = items[i];
    if (isEnd(t) && !isHyphen(items, i) && !(isTimes(t) && isFactor(items[i + 1]) && items[i - 1]?.kind !== "space")) break;
    if ((t.s === "×" || t.s === "x") && items[i - 1]?.kind === "space" && items[i + 1]?.kind === "space") break;
    if (!words && isProse(t)) break;
    i++;
    if (t.kind !== "space") end = i;
  }
  if (words && items.slice(start, end).some((t) => NOT_IN_NAME.has(t.s))) return null;
  return end > start ? [start, end] : null;
}

// ---------- tokens -> tokens with fractions ----------
const unwrap = (items) => (items.length === 1 && items[0].kind === "group" ? items[0].items : items);

function build(items) {
  const out = items.map((t) => (t.items ? { ...t, items: build(t.items) } : { ...t }));
  const isLoose = (i) => out[i].s === "÷" || (out[i - 1]?.kind === "space" && out[i + 1]?.kind === "space");
  const join = (from, l, r, to) => { out.splice(from, to - from, { kind: "frac", top: unwrap(out.slice(from, l)), bottom: unwrap(out.slice(r, to)) }); };

  for (let i = 0; i < out.length; i++) {
    if (!isSlash(out[i]) || isLoose(i)) continue;
    out[i].tight = true;
    const from = leftTight(out, i);
    let to = rightTight(out, i + 1);
    if (isSlash(out[to])) { // litres/person/day
      while (isSlash(out[to]) && !isLoose(to)) { out[to].tight = true; to = rightTight(out, to + 1); }
      i = to - 1;
      continue;
    }
    if (from === i || to === i + 1) continue;
    const before = out[from - 1]?.kind === "space" ? out[from - 2] : out[from - 1];
    if (staysOnLine(out.slice(from, i), out.slice(i + 1, to), before)) continue;
    let start = from;
    if (from === i - 1 && isUnit(out[from]) && out[from - 1]?.kind === "space" && out[from - 2]?.kind === "num") {
      start = from - 2;
      if (out[to]?.kind === "space" && isUnit(out[to + 1])) to += 2;
    }
    join(start, i, i + 1, to);
    i = start;
  }
  for (let i = 0; i < out.length; i++) {
    if (!isSlash(out[i]) || out[i].tight) continue;
    const r = rightLoose(out, i + 1), l = r && leftLoose(out, i, isProse(out[r[0]]));
    if (!l || !r) continue;
    join(l[0], l[1], r[0], r[1]);
    i = l[0];
  }
  return out;
}

// ---------- for the screen: strings, { top, bottom }, { sup } and { tall } ----------
const isTall = (t) => t?.kind === "group" && t.items.some((x) => x.kind === "frac" || isTall(x));

function toNodes(items) {
  const nodes = [];
  const text = (s) => { if (typeof nodes[nodes.length - 1] === "string") nodes[nodes.length - 1] += s; else nodes.push(s); };
  for (const [i, t] of items.entries()) {
    const high = isTall(items[i - 1]); // the power of a tall bracket stands higher
    if (t.kind === "frac") nodes.push({ top: toNodes(t.top), bottom: toNodes(t.bottom) });
    else if (t.kind === "sup") nodes.push({ sup: toNodes(t.items), high });
    else if (t.kind === "mark" && high) nodes.push({ sup: [t.s.normalize("NFKC")], high });
    else if (t.kind === "group") {
      const bracket = (s) => (isTall(t) ? nodes.push({ tall: s }) : text(s));
      bracket(t.open);
      for (const n of toNodes(t.items)) typeof n === "string" ? text(n) : nodes.push(n);
      bracket(t.close);
    } else text(t.s);
  }
  return nodes;
}

const MATHS = /[/÷^¼-¾⅐-⅞]/;
export function readMaths(text) {
  const s = String(text ?? "");
  return MATHS.test(s) ? toNodes(build(nest(scan(s)))) : [s];
}
