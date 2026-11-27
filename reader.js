/* cyph-appendix: the reader. Draws the appendix PDF as one sheet, page under page, the way the about page
   shows its paper, with the contents on the ground beside it.

   gate.js hands over the PDF's bytes (decrypted from payload.enc.json, or read straight from
   content/latex/appendix.pdf on localhost) through window.AppendixReader.open(bytes).

   - Pages are laid out at once at their true shape and drawn only as they come near the screen.
   - Each drawn page carries pdf.js's text layer (select, copy, find) and its links: the PDF's own contents
     page and cross-references jump within the sheet; web links open in a new tab.
   - The contents rail is the PDF's outline (chapters and their sections). The chapter being read is lit
     and its sections open under it. */
import * as pdfjs from "./vendor/pdfjs/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdfjs/pdf.worker.min.mjs";

/** How far ahead of the screen a page is drawn, in pixels. */
const AHEAD = 1600;
/** The widest the paper is drawn, in CSS pixels; US Letter at 96 to the inch is 816. */
const MAX_WIDTH = 900;

const state = {
  pdf: null,
  base: null, // page 1's viewport at scale 1, in PDF points
  scale: 1, // CSS pixels per PDF point
  leaves: [], // one per page: { el, drawn, task }
  marks: [], // the outline flattened: { y, li, chapterLi }
};

const sheet = () => document.getElementById("sheet");

function fitScale() {
  const rail = window.matchMedia("(max-width: 899px)").matches ? 0 : 320;
  const room = window.innerWidth - rail - 48 - 24;
  const width = Math.max(320, Math.min(MAX_WIDTH, room));
  return width / state.base.width;
}

function layout() {
  state.scale = fitScale();
  const w = state.base.width * state.scale;
  const h = state.base.height * state.scale;
  const s = sheet();
  s.style.setProperty("--pw", `${w}px`);
  s.style.setProperty("--ph", `${h}px`);
}

function leafTop(index) {
  const el = state.leaves[index].el;
  return el.getBoundingClientRect().top + window.scrollY;
}

/** Scroll the sheet to a page, and a point on it given in PDF points from the page's bottom (a PDF's y). */
function goTo(pageIndex, pdfY) {
  if (pageIndex == null || !state.leaves[pageIndex]) return;
  let y = leafTop(pageIndex);
  if (typeof pdfY === "number") y += Math.max(0, (state.base.height - pdfY) * state.scale - 24);
  window.scrollTo({ top: Math.max(0, y - 24), behavior: "smooth" });
}

/** A PDF destination (a name or an explicit array) to { page, y }. */
async function resolveDest(dest) {
  try {
    const explicit = typeof dest === "string" ? await state.pdf.getDestination(dest) : dest;
    if (!Array.isArray(explicit)) return null;
    const ref = explicit[0];
    const page = typeof ref === "number" ? ref : await state.pdf.getPageIndex(ref);
    const kind = explicit[1] && explicit[1].name;
    const y = kind === "XYZ" ? explicit[3] : kind === "FitH" || kind === "FitBH" ? explicit[2] : null;
    return { page, y: typeof y === "number" ? y : null };
  } catch (_) {
    return null;
  }
}

async function drawLeaf(index) {
  const leaf = state.leaves[index];
  if (leaf.drawn) return;
  leaf.drawn = true;
  const page = await state.pdf.getPage(index + 1);
  const viewport = page.getViewport({ scale: state.scale });
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5);

  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width * ratio);
  canvas.height = Math.floor(viewport.height * ratio);
  const ctx = canvas.getContext("2d");
  leaf.task = page.render({
    canvasContext: ctx,
    viewport,
    transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null,
  });

  const text = document.createElement("div");
  text.className = "textLayer";
  text.style.setProperty("--scale-factor", String(state.scale));
  const links = document.createElement("div");
  links.className = "links";

  leaf.el.replaceChildren(canvas, text, links);
  try {
    await leaf.task.promise;
  } catch (_) {
    return; // cancelled by a re-layout
  }

  const layer = new pdfjs.TextLayer({
    textContentSource: page.streamTextContent(),
    container: text,
    viewport,
  });
  layer.render().catch(() => {});

  const annotations = await page.getAnnotations({ intent: "display" });
  for (const a of annotations) {
    if (a.subtype !== "Link" || !a.rect) continue;
    const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(a.rect);
    const el = document.createElement("a");
    el.style.left = `${Math.min(x1, x2)}px`;
    el.style.top = `${Math.min(y1, y2)}px`;
    el.style.width = `${Math.abs(x2 - x1)}px`;
    el.style.height = `${Math.abs(y2 - y1)}px`;
    if (a.url) {
      el.href = a.url;
      el.target = "_blank";
      el.rel = "noopener noreferrer";
    } else if (a.dest) {
      el.href = "#";
      el.addEventListener("click", async (e) => {
        e.preventDefault();
        const to = await resolveDest(a.dest);
        if (to) goTo(to.page, to.y);
      });
    } else continue;
    links.appendChild(el);
  }
}

function clearLeaves() {
  for (const leaf of state.leaves) {
    if (leaf.task) leaf.task.cancel();
    leaf.task = null;
    leaf.drawn = false;
    leaf.el.replaceChildren();
  }
}

let observer = null;
function watch() {
  if (observer) observer.disconnect();
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) drawLeaf(Number(e.target.dataset.index));
    },
    { rootMargin: `${AHEAD}px 0px` }
  );
  for (const leaf of state.leaves) observer.observe(leaf.el);
}

/* ---------------- contents ---------------- */

function splitNumber(title) {
  const m = /^(\d+)\s+(.*)$/.exec(title.trim());
  return m ? { num: m[1], text: m[2] } : { num: "", text: title.trim() };
}

function row(title, onClick) {
  const a = document.createElement("a");
  a.href = "#";
  const { num, text } = splitNumber(title);
  const n = document.createElement("span");
  n.className = "toc-num";
  n.textContent = num;
  const t = document.createElement("span");
  t.textContent = text;
  a.append(n, t);
  a.addEventListener("click", (e) => {
    e.preventDefault();
    onClick();
  });
  return a;
}

async function buildContents() {
  const toc = document.getElementById("toc");
  toc.replaceChildren();
  state.marks = [];
  const outline = (await state.pdf.getOutline()) || [];
  // resolve every destination at once (one by one, 200-odd lookups hold the rail empty for seconds)
  const all = [];
  for (const item of outline) {
    all.push(item);
    for (const sub of item.items || []) {
      all.push(sub);
      for (const subsub of sub.items || []) all.push(subsub);
    }
  }
  const resolved = new Map(
    await Promise.all(all.map(async (it) => [it, await resolveDest(it.dest)]))
  );
  let chapterNo = 0;
  for (const item of outline) {
    const li = document.createElement("li");
    const isChapter = item.items && item.items.length > 0;
    li.className = "toc-chapter";
    const to = resolved.get(item);
    let title = item.title;
    if (!/^\d+\s/.test(title)) title = `${++chapterNo} ${title}`;
    li.appendChild(row(title, () => to && goTo(to.page, to.y)));
    if (to) state.marks.push({ to, li, chapterLi: li });
    if (isChapter) {
      const parts = document.createElement("ol");
      parts.className = "toc-parts";
      // a section's own subsections are listed after it, so every heading in the chapter is in the rail
      const flat = [];
      for (const sub of item.items) {
        flat.push(sub);
        for (const subsub of sub.items || []) flat.push(subsub);
      }
      for (const sub of flat) {
        const sli = document.createElement("li");
        const sto = resolved.get(sub);
        sli.appendChild(row(sub.title, () => sto && goTo(sto.page, sto.y)));
        if (sto) state.marks.push({ to: sto, li: sli, chapterLi: li });
        parts.appendChild(sli);
      }
      li.appendChild(parts);
    }
    toc.appendChild(li);
  }
}

function markY(m) {
  let y = leafTop(m.to.page);
  if (typeof m.to.y === "number") y += (state.base.height - m.to.y) * state.scale;
  return y;
}

let lit = { chapter: null, part: null };
function lightCurrent() {
  if (!state.marks.length) return;
  const line = window.scrollY + window.innerHeight * 0.3;
  let current = null;
  for (const m of state.marks) if (markY(m) <= line) current = m;
  const chapter = current ? current.chapterLi : null;
  const part = current && current.li !== current.chapterLi ? current.li : null;
  if (chapter !== lit.chapter) {
    if (lit.chapter) lit.chapter.classList.remove("is-current");
    if (chapter) {
      chapter.classList.add("is-current");
      chapter.scrollIntoView({ block: "nearest" });
    }
  }
  if (part !== lit.part) {
    if (lit.part) lit.part.classList.remove("is-current");
    if (part) part.classList.add("is-current");
  }
  lit = { chapter, part };
}

/* ---------------- open ---------------- */

async function open(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  state.pdf = await pdfjs.getDocument({ data }).promise;
  const first = await state.pdf.getPage(1);
  state.base = first.getViewport({ scale: 1 });

  document.getElementById("reader").hidden = false;
  layout();
  const s = sheet();
  s.replaceChildren();
  state.leaves = [];
  for (let i = 0; i < state.pdf.numPages; i++) {
    const el = document.createElement("div");
    el.className = "leaf";
    el.dataset.index = String(i);
    s.appendChild(el);
    state.leaves.push({ el, drawn: false, task: null });
  }
  watch();
  await buildContents();
  lightCurrent();

  let ticking = false;
  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        lightCurrent();
      });
    },
    { passive: true }
  );

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const before = state.scale;
      const anchor = window.scrollY / document.documentElement.scrollHeight;
      layout();
      if (Math.abs(state.scale - before) < 0.005) return;
      clearLeaves();
      window.scrollTo(0, anchor * document.documentElement.scrollHeight);
      watch();
    }, 160);
  });

  const m = /page=(\d+)/.exec(location.hash);
  if (m) goTo(Number(m[1]) - 1, null);
}

window.AppendixReader = { open };
window.dispatchEvent(new Event("appendix-reader-ready"));
