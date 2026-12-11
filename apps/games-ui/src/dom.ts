/**
 * عارضٌ صغير بلا مكتبة (القاعدة ٥٥٤): `h` يبني وصفاً للعناصر، و`render` يقارنه بما رُسم
 * قبله ويغيّر الفرق وحده — فالعنصرُ الذي بقي يبقى نفسَه، وانتقالاتُ CSS عليه تتحرّك بدل أن
 * تقفز. والمكوّناتُ دوالٌّ تُنادى ساعة البناء؛ الحالُ في `store` لا داخلها.
 */
export type Child = VNode | string | number | null | undefined | false | true | Child[];
export type VNode = { tag: string; props: Record<string, any>; children: VNode[]; key?: string | number; dom?: Node; text?: string };

const SVG_NS = "http://www.w3.org/2000/svg";
const TEXT = "#text";

function flat(children: Child[], out: VNode[] = []): VNode[] {
  for (const c of children) {
    if (c === null || c === undefined || c === false || c === true) continue;
    if (Array.isArray(c)) flat(c, out);
    else if (typeof c === "object") out.push(c);
    else out.push({ tag: TEXT, props: {}, children: [], text: String(c) });
  }
  return out;
}

export function h(tag: string | ((props: any) => Child), props: Record<string, any> | null, ...children: Child[]): any {
  const kids = flat(children);
  if (typeof tag === "function") {
    const out = tag({ ...(props ?? {}), children: kids }) as any;
    // مفتاحُ المكوّن يصير مفتاحَ ما يرسمه، فيبقى عنصرُه نفسَه بين الرسمات.
    if (props?.key !== undefined && out && typeof out === "object" && !Array.isArray(out)) out.key = props.key;
    return out;
  }
  return { tag, props: props ?? {}, children: kids, key: props?.key };
}
export const Fragment = (props: { children: VNode[] }) => props.children;

type El = (HTMLElement | SVGElement) & { __l?: Record<string, (e: Event) => void> };

function listen(this: El, e: Event) {
  this.__l?.[e.type]?.(e);
}

function setProp(el: El, name: string, value: any, old: any, svg: boolean) {
  if (name === "key" || name === "children" || name === "ref") return;
  if (name.startsWith("on")) {
    const type = name.slice(2).toLowerCase();
    el.__l ??= {};
    if (value && !old) el.addEventListener(type, listen);
    if (!value && old) el.removeEventListener(type, listen);
    el.__l[type] = value;
    return;
  }
  if (name === "style") {
    const style = (el as HTMLElement).style;
    if (typeof value === "string") style.cssText = value;
    else {
      const prev = typeof old === "object" && old ? old : {};
      for (const k in prev) if (!value || !(k in value)) k.startsWith("--") ? style.removeProperty(k) : ((style as any)[k] = "");
      for (const k in value ?? {}) if (!prev || prev[k] !== value[k]) k.startsWith("--") ? style.setProperty(k, value[k]) : ((style as any)[k] = value[k]);
    }
    return;
  }
  if (!svg && (name === "value" || name === "checked" || name === "disabled")) {
    if ((el as any)[name] !== value) (el as any)[name] = value;
    return;
  }
  const attr = name === "className" ? "class" : name;
  if (value === null || value === undefined || value === false) el.removeAttribute(attr);
  else el.setAttribute(attr, value === true ? "" : String(value));
}

function create(v: VNode, svg: boolean): Node {
  if (v.tag === TEXT) return (v.dom = document.createTextNode(v.text!));
  const inSvg = svg || v.tag === "svg";
  const el = (inSvg ? document.createElementNS(SVG_NS, v.tag) : document.createElement(v.tag)) as El;
  for (const k in v.props) setProp(el, k, v.props[k], undefined, inSvg);
  for (const c of v.children) el.appendChild(create(c, inSvg && v.tag !== "foreignObject"));
  v.dom = el;
  v.props.ref?.(el);
  return el;
}

function same(a: VNode, b: VNode) {
  return a.tag === b.tag && a.key === b.key;
}

function patchNode(old: VNode, next: VNode, svg: boolean) {
  const dom = old.dom!;
  next.dom = dom;
  if (next.tag === TEXT) {
    if (old.text !== next.text) dom.nodeValue = next.text!;
    return;
  }
  const inSvg = svg || next.tag === "svg";
  const el = dom as El;
  for (const k in old.props) if (!(k in next.props)) setProp(el, k, undefined, old.props[k], inSvg);
  for (const k in next.props) if (old.props[k] !== next.props[k] || k === "value") setProp(el, k, next.props[k], old.props[k], inSvg);
  patchChildren(el, old.children, next.children, inSvg && next.tag !== "foreignObject");
}

function patchChildren(parent: Node, olds: VNode[], nexts: VNode[], svg: boolean) {
  const keyed = new Map<string | number, VNode>();
  const loose: VNode[] = [];
  for (const o of olds) (o.key !== undefined ? keyed.set(o.key, o) : loose.push(o));
  const used = new Set<VNode>();
  let li = 0;
  nexts.forEach((n, i) => {
    let match: VNode | undefined;
    if (n.key !== undefined) match = keyed.get(n.key);
    else {
      while (li < loose.length && used.has(loose[li])) li++;
      if (li < loose.length && loose[li].tag === n.tag) match = loose[li++];
    }
    if (match && same(match, n)) {
      used.add(match);
      patchNode(match, n, svg);
    } else create(n, svg);
    const at = parent.childNodes[i];
    if (at !== n.dom) parent.insertBefore(n.dom!, at ?? null);
  });
  for (const o of olds) if (!used.has(o) && o.dom?.parentNode === parent) parent.removeChild(o.dom);
}

const roots = new WeakMap<Node, VNode[]>();
export function render(tree: Child, container: Node) {
  const next = flat([tree]);
  patchChildren(container, roots.get(container) ?? [], next, false);
  roots.set(container, next);
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    type Element = any;
    interface IntrinsicAttributes {
      key?: string | number;
    }
    interface IntrinsicElements {
      [name: string]: any;
    }
  }
}
