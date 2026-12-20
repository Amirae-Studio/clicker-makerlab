import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The official package ships wasm-bindgen for Node. Keep its generated bindings
 * intact and replace only the filesystem bootstrap for a browser module worker. */
export function prepareVTracer(root: string) {
  const pkg = join(root, "node_modules/@visioncortex/vtracer/pkg");
  const dest = join(root, "public/vtracer");
  const glue = readFileSync(join(pkg, "vtracer_wasm.js"), "utf8");
  const bootstrap = glue.indexOf("const wasmPath =");
  if (bootstrap < 0 || !glue.includes("exports.vectorize_rgba =")) {
    throw new Error("Unexpected VTracer wasm-bindgen format. Check the installed version.");
  }
  mkdirSync(dest, { recursive: true });
  copyFileSync(join(pkg, "vtracer_wasm_bg.wasm"), join(dest, "vtracer.wasm"));
  writeFileSync(join(dest, "worker.js"), `// Generated from @visioncortex/vtracer (MIT OR Apache-2.0).
const exports = {};
${glue.slice(0, bootstrap)}
let wasm;
self.onmessage = async ({ data }) => {
  try {
    const response = await fetch("./vtracer.wasm");
    if (!response.ok) throw new Error("Could not load VTracer.");
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), __wbg_get_imports());
    wasm = instance.exports;
    wasm.__wbindgen_start();
    const { rgba, width, height, options } = data;
    self.postMessage({ svg: exports.vectorize_rgba(rgba, width, height, options) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
`);
}
