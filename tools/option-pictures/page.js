import * as THREE from "three";
import { cover, facing } from "./view.mjs";

const W = 320, H = 240;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(W * 2, H * 2, false);
renderer.shadowMap.enabled = true;
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

/** The gallery thumbnails' lights, seen from the direction the picture asks for. */
function draw({ dir, parts, cut, frame, close }, aspect) {
  const scene = new THREE.Scene(), group = new THREE.Group();
  group.quaternion.setFromRotationMatrix(facing(dir));
  const plane = cut === undefined ? null : new THREE.Plane(new THREE.Vector3(0, 1, 0), -cut);
  for (const p of parts) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(p.nrm, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: p.color, side: THREE.DoubleSide, roughness: .5, clipShadows: true,
      clippingPlanes: plane && !p.face ? [plane] : [] }));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  // Frame only what the cut leaves.
  const box = new THREE.Box3();
  for (const { pos } of parts) cover(box, dir, pos, cut);
  const far = box.getSize(new THREE.Vector3()).length();
  const seen = frame ? new THREE.Box3(new THREE.Vector3(...frame.min), new THREE.Vector3(...frame.max)) : box;
  const size = seen.getSize(new THREE.Vector3()), centre = seen.getCenter(new THREE.Vector3());
  group.position.set(-centre.x, -centre.y, -box.getCenter(new THREE.Vector3()).z);
  group.updateMatrixWorld();
  plane?.applyMatrix4(group.matrixWorld);
  const h = Math.max(size.y, size.x / aspect) * (close ? .62 : .53), w = h * W / H;
  const view = new THREE.OrthographicCamera(-w, w, h, -h, .01, far * 3);
  view.position.z = far * 2;
  const key = new THREE.DirectionalLight(0xfff8ee, 2.6);
  key.position.set(-.6, 1, .7).normalize().multiplyScalar(far);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera = new THREE.OrthographicCamera(-far * .55, far * .55, far * .55, -far * .55, .01, far * 2);
  key.shadow.normalBias = far * .002;
  const rim = new THREE.DirectionalLight(0xfff5ff, 1.2);
  rim.position.set(1, .5, -.7);
  const front = new THREE.DirectionalLight(0xffffff, 1.1);
  front.position.set(.3, .1, 1);
  scene.add(group, key, rim, front, new THREE.HemisphereLight(0xffffff, 0xe8dbe3, 1.4));
  renderer.render(scene, view);
  key.shadow.dispose();
  for (const mesh of group.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
}

async function load(name) {
  const data = await (await fetch("/" + name)).arrayBuffer();
  const line = new Uint8Array(data).indexOf(10);
  const { parts, ...view } = JSON.parse(new TextDecoder().decode(data.slice(0, line)));
  let at = line + 1;
  const floats = (n) => { const a = new Float32Array(data.slice(at, at + n * 4)); at += n * 4; return a; };
  return { ...view, parts: parts.map((p) => ({ ...p, pos: floats(p.length), nrm: floats(p.length) })) };
}

for (const name of await (await fetch("/pictures.json")).json()) {
  // Shrink it for smooth edges and a small file.
  const gallery = name.startsWith("gallery-");
  draw(await load(name), gallery ? 480 / 400 : W / H);
  const w = gallery ? 480 : name.includes("/") ? 240 : W;
  const small = Object.assign(document.createElement("canvas"), { width: w, height: gallery ? 400 : w * H / W });
  const ctx = small.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  const width = small.height * W / H;
  ctx.drawImage(renderer.domElement, (w - width) / 2, 0, width, small.height);
  const blob = await new Promise((done) => small.toBlob(done, gallery ? "image/png" : "image/webp", .86));
  await fetch("/" + name, { method: "POST", body: blob });
  small.style.width = "110px";
  const figure = Object.assign(document.createElement("figure"), { style: "display:inline-block;margin:2px;text-align:center" });
  figure.append(small, document.createElement("br"), name);
  document.body.append(figure);
}
document.body.append(" done");
