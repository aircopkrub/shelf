// Continuous-scroll PDF viewer on pdf.js. Pages render lazily near the viewport and are freed when far away.
let pdfjsP;
export function pdfjs() {
  if (!pdfjsP) {
    pdfjsP = import('./vendor/pdfjs/pdf.min.mjs').then(lib => {
      lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      return lib;
    });
  }
  return pdfjsP;
}

function docOptions(data) {
  return {
    data,
    cMapUrl: new URL('./vendor/pdfjs/cmaps/', import.meta.url).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('./vendor/pdfjs/standard_fonts/', import.meta.url).href,
    isEvalSupported: false,
  };
}

export async function pdfThumbnail(blob, width = 300) {
  const lib = await pdfjs();
  const doc = await lib.getDocument(docOptions(new Uint8Array(await blob.arrayBuffer()))).promise;
  try {
    const page = await doc.getPage(1);
    const vp0 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: width / vp0.width });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const title = (await doc.getMetadata().catch(() => null))?.info?.Title?.trim() || '';
    const cover = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
    return { cover, pages: doc.numPages, title };
  } finally {
    doc.destroy();
  }
}

export class PdfViewer {
  constructor({ scroller, container, onPage }) {
    this.scroller = scroller;
    this.container = container;
    this.onPage = onPage;
    this.zoom = 1;
    this.pages = [];
    this.onScroll = () => { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.update(); }); };
    this.onResize = () => this.relayout();
  }

  async open(blob, { page = 1, zoom = 1 } = {}) {
    const lib = await pdfjs();
    this.doc = await lib.getDocument(docOptions(new Uint8Array(await blob.arrayBuffer()))).promise;
    this.zoom = zoom;
    const first = await this.doc.getPage(1);
    const vp = first.getViewport({ scale: 1 });
    this.container.textContent = '';
    this.pages = [];
    for (let i = 1; i <= this.doc.numPages; i++) {
      const el = document.createElement('div');
      el.className = 'p-page';
      el.innerHTML = `<div class="pn">${i}</div>`;
      this.container.appendChild(el);
      this.pages.push({ n: i, el, w: vp.width, h: vp.height, sized: i === 1, canvas: null, task: null, rendered: 0 });
    }
    this.layout();
    this.goTo(page);
    this.scroller.addEventListener('scroll', this.onScroll, { passive: true });
    window.addEventListener('resize', this.onResize);
    this.installPinch();
    this.update();
    return this.doc.numPages;
  }

  baseWidth() { return Math.min(this.scroller.clientWidth - 16, 1100); }

  layout() {
    const bw = this.baseWidth();
    for (const p of this.pages) {
      const w = Math.round(bw * this.zoom * (p.w / this.pages[0].w));
      p.dispW = w; p.dispH = Math.round(w * p.h / p.w);
      p.el.style.width = p.dispW + 'px';
      p.el.style.height = p.dispH + 'px';
    }
  }

  // keep the reading position while sizes change
  anchor() {
    const top = this.scroller.scrollTop;
    const i = this.pageAt(top + 1);
    const p = this.pages[i];
    return { i, f: (top - p.el.offsetTop) / Math.max(1, p.el.offsetHeight), x: this.scroller.scrollLeft / Math.max(1, this.scroller.scrollWidth) };
  }
  restore(a) {
    const p = this.pages[a.i];
    this.scroller.scrollTop = p.el.offsetTop + a.f * p.el.offsetHeight;
    this.scroller.scrollLeft = a.x * this.scroller.scrollWidth;
  }

  relayout() {
    if (!this.pages.length) return;
    const a = this.anchor();
    this.layout();
    this.restore(a);
    for (const p of this.pages) p.rendered = 0; // force re-render at new size
    this.update();
  }

  setZoom(z) {
    this.zoom = Math.min(5, Math.max(0.4, z));
    this.relayout();
    return this.zoom;
  }

  pageAt(y) {
    let lo = 0, hi = this.pages.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.pages[mid].el.offsetTop <= y) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  goTo(n) {
    const p = this.pages[Math.min(this.pages.length, Math.max(1, n)) - 1];
    if (p) this.scroller.scrollTop = p.el.offsetTop - parseFloat(getComputedStyle(this.scroller).paddingTop) - 8; // below the top bar
  }

  current() {
    const mid = this.scroller.scrollTop + this.scroller.clientHeight * 0.35;
    return this.pageAt(mid) + 1;
  }

  update() {
    if (!this.pages.length) return;
    const top = this.scroller.scrollTop, h = this.scroller.clientHeight;
    const a = this.pageAt(top - h), b = this.pageAt(top + 2 * h);
    for (let i = 0; i < this.pages.length; i++) {
      const p = this.pages[i];
      if (i >= a && i <= b) { if (p.rendered !== p.dispW) this.render(p); }
      else if (p.canvas && (i < a - 3 || i > b + 3)) this.free(p);
    }
    this.onPage?.(this.current(), this.pages.length);
  }

  free(p) {
    p.task?.cancel(); p.task = null;
    if (p.canvas) { p.canvas.width = 0; p.canvas.height = 0; p.canvas.remove(); p.canvas = null; }
    p.rendered = 0;
  }

  async render(p) {
    p.task?.cancel();
    const want = p.dispW;
    p.rendered = want;
    try {
      const page = await this.doc.getPage(p.n);
      const vp1 = page.getViewport({ scale: 1 });
      if (!p.sized) { // real page size (mixed-size PDFs)
        p.sized = true;
        if (Math.abs(vp1.width - p.w) > 1 || Math.abs(vp1.height - p.h) > 1) {
          p.w = vp1.width; p.h = vp1.height;
          const a = this.anchor(); this.layout(); this.restore(a);
        }
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      let scale = (p.dispW / vp1.width) * dpr;
      const maxPx = 16e6; // cap canvas memory
      if (vp1.width * vp1.height * scale * scale > maxPx) scale = Math.sqrt(maxPx / (vp1.width * vp1.height));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      const task = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
      p.task = task;
      await task.promise;
      if (p.rendered !== want) return;
      p.canvas?.remove();
      p.canvas = canvas;
      p.el.appendChild(canvas);
      p.task = null;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') { console.warn(err); }
      if (p.rendered === want) p.rendered = 0;
    }
  }

  installPinch() {
    let startDist = 0, startZoom = 1;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    this.onTouchStart = e => { if (e.touches.length === 2) { startDist = dist(e.touches); startZoom = this.zoom; } };
    this.onTouchMove = e => {
      if (e.touches.length !== 2 || !startDist) return;
      e.preventDefault();
      const s = dist(e.touches) / startDist;
      this.container.style.transformOrigin = 'top center';
      this.container.style.transform = `scale(${s})`;
      this.pendingZoom = startZoom * s;
    };
    this.onTouchEnd = () => {
      if (!startDist) return;
      startDist = 0;
      this.container.style.transform = '';
      if (this.pendingZoom) { const z = this.setZoom(this.pendingZoom); this.pendingZoom = 0; this.onZoom?.(z); }
    };
    this.onWheel = e => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      this.onZoom?.(this.setZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    };
    this.scroller.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.scroller.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.scroller.addEventListener('touchend', this.onTouchEnd);
    this.scroller.addEventListener('wheel', this.onWheel, { passive: false });
  }

  close() {
    this.scroller.removeEventListener('scroll', this.onScroll);
    this.scroller.removeEventListener('touchstart', this.onTouchStart);
    this.scroller.removeEventListener('touchmove', this.onTouchMove);
    this.scroller.removeEventListener('touchend', this.onTouchEnd);
    this.scroller.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('resize', this.onResize);
    for (const p of this.pages) this.free(p);
    this.pages = [];
    this.container.textContent = '';
    this.doc?.destroy();
    this.doc = null;
  }
}
