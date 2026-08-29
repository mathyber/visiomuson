import type { QuickJSContext, QuickJSHandle } from 'quickjs-emscripten-core';
import type { Ctx2D, Gradient } from '../../canvas.js';

// The real underlying context (real DOM CanvasRenderingContext2D / OffscreenCanvasRenderingContext2D
// in both engines) supports these — the hand-rolled `Ctx2D` TS interface just never declared them
// (an incidental typing gap, not a deliberate exclusion like drawImage). Cast, don't extend Ctx2D
// itself: keeps this cast localized to the one place that needs it.
interface RealCtx2DExtras {
  clearRect(x: number, y: number, w: number, h: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  resetTransform(): void;
  getTransform(): DOMMatrix;
}

// Kept in sync BY HAND with backend/src/aiEffects/systemPrompt.ts — that's what tells the model
// which of these it's allowed to use.
//
// drawImage IS supported, but not the way real Canvas2D's is: the generated code never gets to
// name a URL. It only ever receives an opaque string handle (params.<key>, itself just the key
// name — see AiCustomEffect.ts's buildParamsHandle) for an image the *user* picked through a file
// picker (SchemaParamsPanel's `type: 'image'` param — see definitions.ts), which AiCustomEffect
// decodes host-side and pushes in here via setImage(). There is no path from generated code to an
// arbitrary URL/fetch — the images map below is only ever populated by the host, keyed by a name
// the host already controls, which is exactly the property that keeps this from reopening the
// fetch/SSRF surface the sandbox exists to close.
const STYLE_ACCESSORS = [
  'lineWidth', 'lineCap', 'lineJoin', 'lineDashOffset', 'shadowColor', 'shadowBlur',
  'globalAlpha', 'globalCompositeOperation', 'textAlign', 'textBaseline', 'font',
] as const satisfies readonly (keyof Ctx2D)[];

/** Whether `source` reads `params.font` — the CSS font-family name resolved from whatever the
 * user picked in the (conditionally shown, see EffectLayerPanel.tsx) font selector for this
 * layer, same selector text/subtitle layers already use. Deliberately checked as a property
 * access on `params`, not a bare `font` identifier: the generated function's own signature always
 * contains the word "params" (harmless, not a usage signal), but `params.font` specifically only
 * appears if the code actually reads it — unlike trying to detect a literal font-name string,
 * which would miss any effect that builds its font string from a variable instead of a literal. */
export function aiSourceUsesFont(source: string): boolean {
  return /\bparams\.font\b/.test(source);
}

/** For the "use this step's own palette instead of the layer/project one" section
 * (`ProcessorPaletteSection.tsx`) — only worth offering if the generated code actually reads the
 * palette at all. Unlike `font`, palette is NOT a `params` property: `AI_PROCESSOR_SYSTEM_PROMPT`'s
 * required signature is `function process(ctx, data, width, height, palette, params)`, and
 * `AiCustomProcessor.runFrame` passes it as that separate 5th positional argument (built from the
 * host-side `params.palette` the engine computes, but never named that inside the sandboxed code
 * itself — see `buildPaletteHandle`'s call site). So this checks for real *use* of the bare
 * `palette` identifier (indexed or property access, `palette[...]`/`palette.length`) rather than a
 * `params.` prefix — merely naming it in the signature would otherwise always match, since that
 * parameter name is present in every generated processor whether the body reads it or not. */
export function aiSourceUsesPalette(source: string): boolean {
  return /\bpalette\s*[[.]/.test(source);
}

export interface HostCtxBridge {
  /** Persistent VM-side `ctx` object, built once per compile and passed to every draw() call. */
  ctxHandle: QuickJSHandle;
  /** Call once per frame before invoking draw(): points the bridge at this frame's real Ctx2D and clears the gradient registry. */
  setLiveCtx(ctx: Ctx2D): void;
  /** Registers a decoded image under `key` (an image-type param's key — see the file-level doc
   * comment above) so generated code calling ctx.drawImage(params.<key>, ...) can draw it.
   * Persists across frames (unlike gradients, which are per-draw) until replaced or the bridge is
   * disposed — AiCustomEffect calls this once a freshly-picked/decoded image is ready. */
  setImage(key: string, img: CanvasImageSource): void;
  dispose(): void;
}

export function buildHostCtxBridge(context: QuickJSContext): HostCtxBridge {
  let liveCtx: Ctx2D | null = null;
  // Snapshot of the transform already on `liveCtx` the moment the host hands control to generated
  // code (i.e. AFTER the engine's own `ctx.scale(resScale, resScale)` — see CLAUDE.md's resScale
  // section and generatorResScale()'s doc comment). Generated code routinely calls
  // ctx.setTransform(1,0,0,1,0,0)/resetTransform() defensively to clear any transform it applied
  // earlier in its own draw() — reasonable as authored, since the code has no visibility into the
  // host's pre-applied scale. Composing against this base instead of overwriting it outright means
  // that defensive reset lands back on "whatever the host gave me", not identity, so it can no
  // longer wipe out the resolution normalization and make the effect draw at a fixed device-pixel
  // size regardless of output resolution (cropped at 360p, tiny in a corner at 4K).
  let baseTransform: DOMMatrix | null = null;
  let nextGradientId = 1;
  const gradients = new Map<number, Gradient>();
  const images = new Map<string, CanvasImageSource>();

  // Built up with every explicitly-supported member, then wrapped in a passthrough Proxy (below)
  // before being handed to generated code — the raw object itself is never exposed directly.
  const rawCtxHandle = context.newObject();

  const method = (name: string, impl: (...args: QuickJSHandle[]) => QuickJSHandle | void) => {
    const fnHandle = context.newFunction(name, impl);
    context.setProp(rawCtxHandle, name, fnHandle);
    fnHandle.dispose();
  };

  const num = (h: QuickJSHandle | undefined): number => (h ? context.getNumber(h) : 0);
  const str = (h: QuickJSHandle | undefined): string => (h ? context.getString(h) : '');
  const extras = (): RealCtx2DExtras | null => liveCtx as unknown as RealCtx2DExtras | null;

  const wrapGradient = (gradient: Gradient): QuickJSHandle => {
    const id = nextGradientId++;
    gradients.set(id, gradient);

    const obj = context.newObject();
    const idHandle = context.newNumber(id);
    context.setProp(obj, '__gradientId', idHandle);
    idHandle.dispose();

    const addColorStopHandle = context.newFunction('addColorStop', (offsetH, colorH) => {
      gradient.addColorStop(num(offsetH), str(colorH));
    });
    context.setProp(obj, 'addColorStop', addColorStopHandle);
    addColorStopHandle.dispose();

    return obj;
  };

  const resolveStyleValue = (valueHandle: QuickJSHandle): unknown => {
    if (context.typeof(valueHandle) === 'string') return str(valueHandle);
    const idHandle = context.getProp(valueHandle, '__gradientId');
    const isGradient = context.typeof(idHandle) === 'number';
    const id = isGradient ? context.getNumber(idHandle) : null;
    idHandle.dispose();
    if (id !== null) return gradients.get(id);
    return undefined;
  };

  // Style accessor properties — real get/set so generated code can write `ctx.fillStyle = '#fff'`.
  for (const key of STYLE_ACCESSORS) {
    context.defineProp(rawCtxHandle, key, {
      enumerable: true,
      get: () => {
        const value = liveCtx ? liveCtx[key] : '';
        return typeof value === 'number' ? context.newNumber(value) : context.newString(String(value ?? ''));
      },
      set: (valueHandle) => {
        if (!liveCtx) return;
        const value = context.typeof(valueHandle) === 'number' ? num(valueHandle) : str(valueHandle);
        (liveCtx as unknown as Record<string, unknown>)[key] = value;
      },
    });
  }

  context.defineProp(rawCtxHandle, 'fillStyle', {
    enumerable: true,
    get: () => context.newString(''),
    set: (valueHandle) => {
      const value = resolveStyleValue(valueHandle);
      if (liveCtx && value !== undefined) liveCtx.fillStyle = value;
    },
  });
  context.defineProp(rawCtxHandle, 'strokeStyle', {
    enumerable: true,
    get: () => context.newString(''),
    set: (valueHandle) => {
      const value = resolveStyleValue(valueHandle);
      if (liveCtx && value !== undefined) liveCtx.strokeStyle = value;
    },
  });

  method('save', () => liveCtx?.save());
  method('restore', () => liveCtx?.restore());
  method('translate', (x, y) => liveCtx?.translate(num(x), num(y)));
  method('rotate', (angle) => liveCtx?.rotate(num(angle)));
  method('scale', (x, y) => liveCtx?.scale(num(x), num(y)));
  method('transform', (a, b, c, d, e, f) => liveCtx?.transform(num(a), num(b), num(c), num(d), num(e), num(f)));
  // Both compose against `baseTransform` rather than overwriting the real ctx outright — see
  // `baseTransform`'s doc comment above for why an absolute reset here would be wrong.
  method('setTransform', (a, b, c, d, e, f) => {
    const real = extras();
    if (!real || !baseTransform) return;
    const m = baseTransform.multiply(new DOMMatrix([num(a), num(b), num(c), num(d), num(e), num(f)]));
    real.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  });
  method('resetTransform', () => {
    const real = extras();
    if (!real || !baseTransform) return;
    real.setTransform(baseTransform.a, baseTransform.b, baseTransform.c, baseTransform.d, baseTransform.e, baseTransform.f);
  });
  method('beginPath', () => liveCtx?.beginPath());
  method('moveTo', (x, y) => liveCtx?.moveTo(num(x), num(y)));
  method('lineTo', (x, y) => liveCtx?.lineTo(num(x), num(y)));
  method('arc', (x, y, r, start, end) => liveCtx?.arc(num(x), num(y), num(r), num(start), num(end)));
  method('ellipse', (x, y, rx, ry, rot, start, end, acw) =>
    liveCtx?.ellipse(num(x), num(y), num(rx), num(ry), num(rot), num(start), num(end), acw ? context.dump(acw) === true : undefined));
  method('quadraticCurveTo', (cpx, cpy, x, y) => liveCtx?.quadraticCurveTo(num(cpx), num(cpy), num(x), num(y)));
  method('bezierCurveTo', (cp1x, cp1y, cp2x, cp2y, x, y) =>
    liveCtx?.bezierCurveTo(num(cp1x), num(cp1y), num(cp2x), num(cp2y), num(x), num(y)));
  method('closePath', () => liveCtx?.closePath());
  method('stroke', () => liveCtx?.stroke());
  method('fill', () => liveCtx?.fill());
  method('clip', () => liveCtx?.clip());
  method('fillRect', (x, y, w, h) => liveCtx?.fillRect(num(x), num(y), num(w), num(h)));
  method('strokeRect', (x, y, w, h) => void liveCtx?.strokeRect(num(x), num(y), num(w), num(h)));
  method('clearRect', (x, y, w, h) => extras()?.clearRect(num(x), num(y), num(w), num(h)));
  method('rect', (x, y, w, h) => liveCtx?.rect(num(x), num(y), num(w), num(h)));
  method('roundRect', (x, y, w, h, r) => void liveCtx?.roundRect(num(x), num(y), num(w), num(h), num(r)));
  method('fillText', (text, x, y) => liveCtx?.fillText(str(text), num(x), num(y)));
  method('strokeText', (text, x, y) => liveCtx?.strokeText(str(text), num(x), num(y)));
  method('measureText', (text) => {
    const result = liveCtx?.measureText(str(text)) ?? { width: 0 };
    const obj = context.newObject();
    const widthHandle = context.newNumber(result.width);
    context.setProp(obj, 'width', widthHandle);
    widthHandle.dispose();
    return obj;
  });
  method('setLineDash', (segmentsHandle) => {
    const dumped = segmentsHandle ? context.dump(segmentsHandle) : [];
    if (Array.isArray(dumped) && dumped.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      liveCtx?.setLineDash(dumped);
    }
  });
  method('createLinearGradient', (x0, y0, x1, y1) => {
    if (!liveCtx) return context.undefined;
    return wrapGradient(liveCtx.createLinearGradient(num(x0), num(y0), num(x1), num(y1)));
  });
  method('createRadialGradient', (x0, y0, r0, x1, y1, r1) => {
    if (!liveCtx) return context.undefined;
    return wrapGradient(liveCtx.createRadialGradient(num(x0), num(y0), num(r0), num(x1), num(y1), num(r1)));
  });
  // (image, x, y) or (image, x, y, w, h) — the two most useful forms; the 9-arg source-cropping
  // overload isn't offered, same "cover the common cases, not the whole real API" approach as the
  // rest of this bridge. Silently no-ops (like every other guarded call here) if the handle isn't
  // a recognized key or that image hasn't finished decoding yet, rather than throwing.
  method('drawImage', (imgH, ...rest) => {
    if (!liveCtx || !imgH) return;
    const img = images.get(str(imgH));
    if (!img) return;
    const args = rest.map(num);
    if (args.length >= 4) liveCtx.drawImage(img, args[0], args[1], args[2], args[3]);
    else if (args.length >= 2) liveCtx.drawImage(img, args[0], args[1]);
  });

  // Passthrough Proxy: any ctx.<method> the generated code calls that isn't one of the above
  // becomes a harmless no-op instead of throwing "X is not a function" and faulting the whole
  // effect. The system prompt lists exactly what's real, but LLMs reliably reach for common
  // real-world Canvas2D methods anyway (setTransform was the first one this bit us on) — this is
  // a safety net for the *next* one we haven't thought to add yet, not a substitute for adding
  // genuinely useful methods when we notice them missing.
  const noopHandle = context.newFunction('noop', () => context.undefined);
  const makeProxyHandle = context.unwrapResult(context.evalCode(
    '(target, fallback) => new Proxy(target, { get(t, prop) { const v = Reflect.get(t, prop); return v === undefined ? fallback : v; } })',
  ));
  const ctxHandle = context.unwrapResult(context.callFunction(makeProxyHandle, context.undefined, [rawCtxHandle, noopHandle]));
  noopHandle.dispose();
  makeProxyHandle.dispose();

  return {
    ctxHandle,
    setLiveCtx(ctx: Ctx2D) {
      liveCtx = ctx;
      baseTransform = (ctx as unknown as RealCtx2DExtras).getTransform();
      gradients.clear();
      nextGradientId = 1;
    },
    setImage(key: string, img: CanvasImageSource) {
      images.set(key, img);
    },
    dispose() {
      gradients.clear();
      images.clear();
      // See hostAudioBridge.ts's dispose() comment — same defensive `.alive` guard.
      if (ctxHandle.alive) ctxHandle.dispose();
      if (rawCtxHandle.alive) rawCtxHandle.dispose();
    },
  };
}
