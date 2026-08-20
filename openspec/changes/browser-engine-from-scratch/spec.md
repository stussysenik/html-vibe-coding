# Spec: Browser Engine from Scratch (Nim → WASM)

## What this is

A web browser engine built **from scratch in Nim**, compiled to WebAssembly, that
runs **embedded inside a host browser** and **re-imagines the browsing experience**.

This is a rendering-kernel study. The point is not "a Chrome clone in a canvas" — it is
to own the entire pipeline from bytes on the wire to pixels on a surface, and to use
that ownership to build a browsing experience that cannot exist inside a conventional
tab-and-address-bar shell.

The engine renders real web content itself. The experience shell then lets you open
**either this from-scratch renderer or an actual browser (Chrome / a lightweight web
view)** as live surfaces inside a new kind of workspace. The two classes of surface —
"our renderer" and "a real browser" — are first-class and composable.

## Stated assumptions (correct these — they are load-bearing)

These are decisions I am committing to so the spec is concrete. Each one is a fork;
say the word and I rewrite that section.

1. **Nim → C → WASM** via Emscripten. Nim is the engine; the host page is a thin
   HTML/JS shell that loads the `.wasm`, owns a `<canvas>`, and forwards input/network.
   We do not transpile to JS; we compile Nim to C to WASM so the engine is a real
   native-grade binary that happens to run in a browser sandbox.

2. **The novel experience is a spatial/composed workspace** — a zoomable, pannable
   canvas. Pages are live surfaces you place, resize, and arrange freely; navigation
   is by moving through the space, not by tabs. (This is the "re-imagine" half. If you
   mean something else — graph-of-pages, reader-first, agent shell — say so and I
   rewrite §Experience.)

3. **"Open Chrome or a lightweight browser in it" = two surface types in one shell:**
   - **Engine surface** — a live page rendered by *our* from-scratch Nim pipeline.
   - **WebView surface** — a real browser context (v1: an `<iframe>` sandbox; the
     long-term intent is an embeddable light browser, but iframe is the honest v1
     primitive that gives real Chrome-grade rendering with zero engine work).
   Both surface types share the same workspace, transforms, and compositor.

4. **Scope of "browser engine" = layout + paint, not a JS engine.** v1 owns HTML
   parsing, CSS cascade, the box model, layout (block + flex), and rasterization to a
   framebuffer the host canvas displays. Scripting is out of scope for v1 (no JS VM);
   pages render as static documents. This is already a PhD-scale rendering kernel.

## Core technical premise

The whole thing is a rendering-pipeline study. The architecture is one directed data
flow, every stage a pure-ish transform, the framebuffer the only shared mutable state:

```
bytes (HTTP/iframe-postMessage)
  → HTML tokenizer → DOM tree
  → CSS parser → CSSOM
  → style resolution (cascade + inheritance) → styled tree
  → layout (box model: block + flex) → box tree with geometry
  → paint (display list) → raster (framebuffer)
  → blit to host canvas (ImageData)  ← the only WASM↔JS boundary that moves pixels
```

The host shell owns the spatial workspace, holds N surfaces (each either an Engine
surface bound to the above pipeline, or a WebView surface bound to an iframe), and
composites them with pan/zoom/rotate. The engine never touches the DOM of the host
page — it writes a flat RGBA framebuffer, and the shell `putImageData`s it.

## Architecture

### Layer 0 — Foundation (Nim stdlib + Emscripten)

- Pure Nim. No JS in the engine. `system`/`core` only at first; pull in `knwang` /
  `illuint` etc. only when a real need exists.
- Allocator: start with Nim's GC (Emscripten supports it); move to a manual region
  allocator for the layout/paint hot path only if the profiler proves GC pauses cost
  frames. Do not speculatively bypass the GC.
- WASM boundary (the only FFI): a small, explicit, capability-limited API the host
  calls *into*, and a small set of callbacks the engine calls *out*:
  - host → engine: `init`, `loadHtml(url | string)`, `resize(w,h)`, `pointerEvent`,
    `keyEvent`, `tick(dt)`.
  - engine → host: `requestUrl(url)` (host does fetch, calls back with bytes),
    `invalidateRect(x,y,w,h)`, `setTitle(s)`, `setCursor(c)`.
  This boundary is the contract. Keep it tiny and versioned.

### Layer 1 — Parser (bytes → trees)

- **HTML tokenizer + tree builder.** Implement the WHATWG tokenization + insertion
  mode state machine over a byte stream. v1 handles the subset that matters:
  elements, attributes, text, comments, doctype, self-closing, implied end tags
  (the `p`, `li`, `td`/`th`, `dd`/`dt` recovery that real documents lean on). The
  output is a real DOM tree (not a flat token list).
- **CSS parser.** Tokenizer → parser producing a list of rules (selectors +
  declaration blocks). v1 selectors: type, class, id, attribute, universal,
  descendant/child/sibling combinators, `:hover`/`:focus`/`:active`. v1 properties:
  the box-model + visual subset (see Requirements).
- Parsers are the spec-compliance engine. They are not regex hacks. Tokenizer states
  are explicit; tree-builder insertion modes are a transition table. This is the part
  you rewrite once and trust forever, so it is where the rigor goes.

### Layer 2 — Style resolution (styled tree)

- Cascade: origin/importance → specificity → source order. Specificity is the
  `(a,b,c)` tuple (id, class, type). Inheritance walks the tree for inheritable
  properties (`color`, `font-*`, `line-height`, …).
- Every value resolved to used-value types where the spec dictates (e.g. `em`→px at
  resolve time against the parent font size). No stringly values downstream of this
  layer. The output: a styled node tree carrying resolved, unit-normalized values.

### Layer 3 — Layout (box model → geometry)

- The box model, correct: content / padding / border / margin. `content-box` and
  `border-box`. Collapsing margins. Percentage and `auto` resolution against the
  containing block.
- Two layout modes for v1: **block flow** (the backbone) and **flex** (the mode that
  proves the engine is real — flex is where naive engines break). Inline layout with
  line breaking (texts flow inside blocks).
- Output: every node gets `{x, y, w, h}` plus content/padding/border/margin rects.
  Positioning: `static`, `relative`, `absolute`, `fixed` (v1: static/relative/absolute;
  fixed is a compositor concern in the spatial shell).
- Layout is a tree of pure functions over the styled tree + viewport width; geometry
  is recomputed on resize and on reflow-triggering changes.

### Layer 4 — Paint + Raster (framebuffer)

- Paint produces a **display list** (rects, borders, text runs, background images,
  clips) per surface, in z-order. Raster turns it into the surface's RGBA framebuffer.
- Text: a glyph atlas + rasterizer (v1: bundle a compact truetype rasterizer —
  `stb_tringle`-style via Nim — or ship a prebuilt atlas for a fixed face; subsetting
  and shaping are v2). The rule from the city study holds: **no per-frame `fillText`**
  on the host canvas for engine surfaces — we own the pixels, we blit an image.
- The framebuffer is the engine's only product. The shell never sees the display
  list; it sees a flat `Uint8ClampedArray` it can `putImageData`. This keeps the
  engine's rendering honest and self-contained.

### Layer 5 — Experience shell (the "re-imagine" half, host side)

- A spatial workspace: pan/zoom canvas. Each open page is a **surface** with a
  transform `{x, y, scale, rotation}` and a type:
  - `Engine` — bound to one pipeline instance + its framebuffer.
  - `WebView` — bound to an `<iframe>` (sandboxed) showing real Chrome-grade content.
- Compositor: surfaces are drawn back-to-front into the workspace. Engine surfaces
  blit their framebuffer; WebView surfaces are composited by the host (the iframe is
  positioned/clipped over the canvas region — `iframe` in a transformed overlay, or
  `drawWindow` where allowed).
- Navigation model (v1): a surface spawns child surfaces; you pan to them; pinch/scroll
  zooms the workspace. No tab strip, no address bar as the primary affordance — the
  space *is* the navigation. A minimal command palette (`Ctrl+K`) is the escape hatch
  for "go to URL."

## Requirements

### R1 — The engine renders a real static HTML/CSS document end-to-end

#### Scenario: a hand-written page renders correctly
- **GIVEN** an HTML document with nested block + flex containers, classes, ids,
  margins, padding, borders, colors, and text
- **WHEN** the engine loads it through the full pipeline
- **THEN** the framebuffer matches a reference render pixel-for-pixel within the
  tolerance of text rasterization, AND flex items are sized/placed per the Flexbox
  spec (not hand-tuned per instance).

#### Scenario: resize reflows
- **GIVEN** a laid-out surface
- **WHEN** the host resizes the surface
- **THEN** layout recomputes against the new viewport width and the framebuffer is
  repainted; percentage/`auto` widths track the new size.

#### Scenario: no JS is executed
- **GIVEN** a document containing `<script>`
- **WHEN** the engine parses it
- **THEN** the script tag is parsed into the DOM but never executed; the page renders
  as its static structure. (v1 honesty: we are a rendering engine, not a VM.)

### R2 — The parser is spec-structured, not regex

#### Scenario: malformed nesting recovers per HTML5
- **GIVEN** `<div><p>text</div>` (unclosed `p`)
- **WHEN** the tree builder runs
- **THEN** it closes the `p` on `</div>` per the insertion-mode rules, producing the
  same tree a spec parser would — not a regex-matched guess.

#### Scenario: CSS specificity orders the cascade
- **GIVEN** two rules matching one element, one by id (`.a #b`) and one by element
  (`div`)
- **WHEN** style resolves
- **THEN** the id rule wins regardless of source order, and source order breaks ties.

### R3 — The spatial shell composites Engine + WebView surfaces

#### Scenario: open a page in our renderer
- **GIVEN** the workspace
- **WHEN** the user enters a URL in the command palette and chooses "engine"
- **THEN** a new Engine surface appears on the canvas, renders the page through the
  Nim pipeline, and the user can pan/zoom/resize it like any surface.

#### Scenario: open the same page in a real browser
- **GIVEN** the workspace
- **WHEN** the user enters the URL and chooses "webview"
- **THEN** a new WebView surface (sandboxed iframe) renders the same URL with a real
  browser engine, composited into the same workspace beside the engine surface.

#### Scenario: the two surfaces coexist and are independently interactive
- **GIVEN** one Engine surface and one WebView surface on the canvas
- **WHEN** the user scrolls/clicks inside each
- **THEN** each surface handles its own input; panning the workspace moves both
  together; zooming scales both.

### R4 — The WASM boundary is small and explicit

#### Scenario: every cross-boundary call is in the API
- **GIVEN** the engine compiled to WASM
- **WHEN** the host wants to load a page, resize, or feed input
- **THEN** it calls only the host→engine functions in the boundary; the engine calls
  host services (fetch) only via the engine→host callbacks. No leaked globals, no
  implicit DOM access from Nim.

### R5 — Performance is honest

#### Scenario: a static page hits the budget
- **GIVEN** a 1280×720 engine surface with a moderately complex static document
- **WHEN** it reflows and repaints
- **THEN** the pipeline runs in < 16 ms on a 2023-class laptop (cold; warm budget is
  tighter). Instrument with a frame timer in `tick`; the budget is the constraint,
  not a target.

## Non-goals (v1)

JS engine / DOM API / `eval`, networking beyond host-fetch (no own HTTP/TLS), webfonts
with full shaping, `position:fixed` as an engine concern (the shell owns it), iframes-
inside-the-engine, mobile/touch (keyboard + mouse first), accessibility tree (real,
but v2), devtools. Those are real features; they are not v1.

## Constraints

- Nim, compiled to WASM via Emscripten. Engine code is platform-independent Nim; only
  the thin FFI shim knows about WASM/JS.
- The engine writes a flat RGBA framebuffer; the host blits it. The engine must never
  touch the host DOM.
- Parsers follow WHATWG/W3C specs as the source of truth; spec sections are cited in
  tokenizer/insertion-mode comments, not summarized from memory.
- Deterministic render for a given (document, viewport). Same input ⇒ same framebuffer.
- Vanilla host shell (plain HTML/JS + one canvas), no framework. The shell is
  plumbing, not the product.

## Definition of done (v1)

A single HTML page loads the WASM. The user opens a URL as an **Engine surface** and
sees it rendered by the Nim pipeline (block + flex + text, correct box model, correct
cascade). The user opens the same URL as a **WebView surface** and sees real browser
rendering. Both surfaces live on one pan/zoom workspace, composited, independently
interactive. Resize reflows. No per-frame host `fillText`. Reflow+paint < 16 ms cold.
Then stop.
