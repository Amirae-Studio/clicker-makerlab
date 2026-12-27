/** Ask once on the real canvas. A blocked context is a normal fallback case,
 * and passing it to Three avoids a second request with different attributes. */
export function webglContext(canvas: HTMLCanvasElement) {
  try {
    const context = canvas.getContext("webgl2", {
      alpha: true, antialias: true, stencil: false, preserveDrawingBuffer: false,
    });
    return context && !context.isContextLost() ? context : null;
  } catch {
    return null;
  }
}
