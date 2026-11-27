// 3d pc preview (three.js). createRig(element) returns { set(slot, product), clear() }.
// units are roughly decimetres: the case is 22 x 46 x 46 cm, the glass side faces +x.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

const W = 2.2, H = 4.6, D = 4.6;
const WALL = -W / 2 + 0.06; // inner face of the motherboard wall
// 3500X side fans: an opening in the tray wall in front of the board (starting past the cable
// grommets at z 0.53-0.71), and a chamber behind it
const FAN_Z0 = 0.75, FAN_Z1 = 2.1,   FAN_Y0 = 0.45, FAN_Y1 = 4.3, CHAMBER = 0.32;

function text(p) {
  return p ? (p.description + ' ' + (p.additionalInfo || '')) : '';
}

function isWhite(p) {
  return /white/i.test(text(p));
}

// three looks from the catalog: panoramic "fish tank" glass (3500X), frame rails (FRAME 4000D), mesh front (4000D AIRFLOW)
function caseStyle(p) {
  const t = text(p);
  return /3500X/i.test(t) ? 'panoramic' : /FRAME/i.test(t) ? 'frame' : 'airflow';
}

function mat(color, extra) {
  return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.55, metalness: 0.25 }, extra));
}

// textures are drawn once on a canvas and cached by key
const texCache = {};
function canvasTex(key, size, draw, srgb) {
  if (!texCache[key]) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    texCache[key] = t;
  }
  return texCache[key];
}

// same image, its own tiling
function tiled(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

// fine streaks for brushed aluminium: drives roughness and a faint bump
function brushed() {
  return canvasTex('brushed', 256, function (ctx, n) {
    ctx.fillStyle = '#9a9a9a';
    ctx.fillRect(0, 0, n, n);
    for (let i = 0; i < 1400; i++) {
      const v = 120 + Math.floor(Math.random() * 90);
      ctx.strokeStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      ctx.lineWidth = Math.random() < 0.8 ? 1 : 2;
      const y = Math.random() * n, x = Math.random() * n;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 30 + Math.random() * 180, y);
      ctx.stroke();
    }
  });
}

function metal(color, roughness) {
  const tex = brushed();
  return new THREE.MeshPhysicalMaterial({
    color: color, metalness: 0.9, roughness: (roughness || 0.3) * 1.5,
    roughnessMap: tex, bumpMap: tex, bumpScale: 0.4,
    anisotropy: 0.6
  });
}

// green or black fibreglass with copper traces, vias and pads
function pcbTex(base, trace) {
  return canvasTex('pcb' + base + trace, 512, function (ctx, n) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, n, n);
    ctx.strokeStyle = trace;
    ctx.lineCap = 'round';
    for (let i = 0; i < 160; i++) {
      let x = Math.random() * n, y = Math.random() * n;
      ctx.lineWidth = Math.random() < 0.85 ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      // traces run straight, bend at 45 degrees, then run straight again
      const a = Math.random() * 120, b = Math.random() * 40, c = Math.random() * 120;
      const dir = Math.random() < 0.5 ? 1 : -1;
      if (Math.random() < 0.5) { x += a; ctx.lineTo(x, y); x += b; y += b * dir; ctx.lineTo(x, y); y += c * dir; ctx.lineTo(x, y); }
      else { y += a; ctx.lineTo(x, y); x += b * dir; y += b; ctx.lineTo(x, y); x += c * dir; ctx.lineTo(x, y); }
      ctx.stroke();
      ctx.fillStyle = trace;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(200,170,90,0.55)';                  // gold pads
    for (let i = 0; i < 40; i++) ctx.fillRect(Math.random() * n, Math.random() * n, 6 + Math.random() * 10, 4);
  }, true);
}

// braided cable sleeve: map + bump
function sleeveTex() {
  return canvasTex('sleeve', 64, function (ctx, n) {
    ctx.fillStyle = '#151515';
    ctx.fillRect(0, 0, n, n);
    ctx.lineWidth = 5;
    for (let i = -n; i < n * 2; i += 10) {
      ctx.strokeStyle = '#3a3a3a';
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + n, n); ctx.stroke();
      ctx.strokeStyle = '#262626';
      ctx.beginPath(); ctx.moveTo(i + n, 0); ctx.lineTo(i, n); ctx.stroke();
    }
  }, true);
}

// rounded rectangle centred on 0,0
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// a rounded frame (rectangle with a rectangular hole), extruded with a soft chamfer, centred on z
function ring(w, h, border, r, depth) {
  const s = roundedRect(w, h, r);
  s.holes.push(roundedRect(w - border * 2, h - border * 2, Math.max(0.02, r - border * 0.5)));
  const bevel = Math.min(0.03, depth / 3);
  return new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 12 })
    .translate(0, 0, -depth / 2 + bevel);
}

function box(w, h, d, material, x, y, z) {
  const r = Math.min(0.04, Math.min(w, h, d) * 0.4);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), material);
  m.position.set(x || 0, y || 0, z || 0);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// a tube along points (x, y, z triples), for heatpipes and cables
function tube(points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, radius, 10), material);
  m.castShadow = true;
  return m;
}

// printed text on a flat plate facing +z. rotate the result to face elsewhere
function label(str, w, h, color, opts) {
  opts = opts || {};
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round(512 * h / w);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = (opts.weight || '800') + ' ' + Math.round(c.height * 0.62) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (opts.spacing) ctx.letterSpacing = opts.spacing;
  ctx.fillText(str, c.width / 2, c.height / 2, c.width * 0.94);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, depthWrite: false }));
  m.scale.x = -1; // the rig is mirrored (see createRig), so text is flipped back here to read the right way
  return m;
}

// perforated steel: white plate, black holes, used as an alphaMap. kinds: round, tri, slot
function meshPattern(kind, rx, ry) {
  const tex = canvasTex('mesh-' + kind, 64, function (ctx) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#000';
    if (kind === 'tri') {
      // rows of alternating up/down triangles (the 4000D airflow look), second row shifted half a step
      [0, 1].forEach(function (row) {
        const y = row * 32 + 3;
        for (let k = -1; k <= 4; k++) {
          const cx = k * 16 + row * 16, up = k % 2 === 0;
          ctx.beginPath();
          ctx.moveTo(cx - 12, up ? y + 26 : y);
          ctx.lineTo(cx + 12, up ? y + 26 : y);
          ctx.lineTo(cx, up ? y : y + 26);
          ctx.fill();
        }
      });
    } else if (kind === 'y') {
      // corsair's Y-shaped holes, two per tile so the rows interlock
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      [[16, 18], [48, 50]].forEach(function (c) {
        [-Math.PI / 2, Math.PI / 6, 5 * Math.PI / 6].forEach(function (a) {
          ctx.beginPath();
          ctx.moveTo(c[0], c[1]);
          ctx.lineTo(c[0] + Math.cos(a) * 11, c[1] - Math.sin(a) * 11);
          ctx.stroke();
        });
      });
    } else if (kind === 'slot') {
      [6, 22, 38, 54].forEach(function (x, i) {
        ctx.beginPath();
        ctx.roundRect(x, i % 2 ? 0 : 32, 8, 28, 4);
        ctx.roundRect(x, i % 2 ? 32 : 0, 8, 28, 4);
        ctx.fill();
      });
    } else {
      [[16, 16], [48, 16], [0, 48], [32, 48], [64, 48]].forEach(function (p) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], 12, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  });
  return tiled(tex, rx, ry);
}

// rgb parts register their materials here so the render loop can cycle the hue
const glowing = [];
function glowMat(offset) {
  const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff00ff, emissiveIntensity: 5 });
  glowing.push({ mat: m, offset: offset || 0 });
  return m;
}

// shared fan geometry: a square frame with a round throat, and one swept blade
const FAN = 1.2, FAN_T = 0.25;
const fanFrameGeo = (function () {
  const s = FAN / 2, r = 0.1;
  const shape = new THREE.Shape();
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s);
  shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r);
  shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s);
  shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r);
  shape.quadraticCurveTo(-s, -s, -s + r, -s);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.55, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, { depth: FAN_T, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 32 })
    .translate(0, 0, -FAN_T / 2);
})();
const bladeGeo = (function () {
  const shape = new THREE.Shape();
  shape.moveTo(0.15, -0.07);
  shape.quadraticCurveTo(0.36, -0.06, 0.53, 0.1);
  shape.quadraticCurveTo(0.46, 0.22, 0.15, 0.09);
  shape.lineTo(0.15, -0.07);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments: 10 });
})();

// a 120 mm fan facing +z. spinning blades live in userData.spin
function fan(white, rgb, offset) {
  const g = new THREE.Group();
  const frameMat = mat(white ? 0xf2f2f2 : 0x1b1b1b, { roughness: 0.6 });
  const frame = new THREE.Mesh(fanFrameGeo, frameMat);
  frame.castShadow = true;
  g.add(frame);
  if (rgb) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.03, 8, 48), glowMat(offset));
    ring.position.z = FAN_T / 2;
    g.add(ring);
  }
  const spin = new THREE.Group();
  const bladeMat = rgb ? mat(0xffffff, { transparent: true, opacity: 0.55, roughness: 0.2, side: THREE.DoubleSide })
    : mat(white ? 0xffffff : 0x262626, { roughness: 0.5, side: THREE.DoubleSide });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 32).rotateX(Math.PI / 2), frameMat);
  spin.add(hub);
  const sticker = new THREE.Mesh(new THREE.CircleGeometry(0.12, 32), mat(white ? 0xdddddd : 0x3a3a3a, { metalness: 0.6 }));
  sticker.position.z = 0.081;
  spin.add(sticker);
  for (let i = 0; i < 9; i++) {
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.rotation.x = 0.45; // pitch
    const arm = new THREE.Group();
    arm.rotation.z = (i / 9) * Math.PI * 2;
    arm.add(blade);
    spin.add(arm);
  }
  // four struts holding the motor at the back
  for (let i = 0; i < 4; i++) {
    const strut = box(0.5, 0.035, 0.03, frameMat, 0.34, 0, -FAN_T / 2 + 0.02);
    const arm = new THREE.Group();
    arm.rotation.z = Math.PI / 4 + i * Math.PI / 2;
    arm.add(strut);
    g.add(arm);
  }
  g.add(spin);
  g.userData.spin = spin;
  return g;
}

// one builder per slot: returns a group positioned where the part belongs
const BUILD = {
  case: function (p) {
    const g = new THREE.Group();
    const t = text(p), white = isWhite(p);
    const style = caseStyle(p);
    const model = style === 'panoramic' ? '3500X' : style === 'frame' ? 'FRAME 4000D' : '4000D AIRFLOW';
    const shell = mat(white ? 0xeeeeee : 0x151515, { roughness: 0.45, metalness: 0.35 });
    const trim = mat(white ? 0xdcdcdc : 0x0b0b0b, { roughness: 0.3, metalness: 0.5 });
    const rubber = mat(0x050505, { roughness: 0.95, metalness: 0 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xdde8ee, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0, envMapIntensity: 0.45, depthWrite: false, side: THREE.DoubleSide });
    const frit = new THREE.MeshBasicMaterial({ color: 0x050505, side: THREE.DoubleSide, transparent: true });
    function perforated(kind, w, h) {
      // blended, not alphaTest: from a distance the holes average out and alphaTest would drop the whole panel
      return mat(white ? 0xe4e4e4 : 0x1d1d1d, { alphaMap: meshPattern(kind, w * 7, h * 7), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 });
    }
    function plane(geo, material, x, y, z, ry) {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.rotation.y = ry || 0;
      g.add(m);
      return m;
    }

    // chassis: motherboard tray wall, floor, rear
    if (style === 'panoramic') {
      // dual chamber: the tray wall has a fan opening in front of the board (z FAN_Z0..FAN_Z1,
      // y FAN_Y0..FAN_Y1) and a closed chamber behind it, CHAMBER deep, that the side fans sit in
      const tx = -W / 2 + 0.03;
      g.add(box(0.06, H, FAN_Z0 + D / 2, shell, tx, H / 2, (FAN_Z0 - D / 2) / 2));          // behind the board
      g.add(box(0.06, H, D / 2 - FAN_Z1, shell, tx, H / 2, (FAN_Z1 + D / 2) / 2));          // front strip
      g.add(box(0.06, FAN_Y0, FAN_Z1 - FAN_Z0, shell, tx, FAN_Y0 / 2, (FAN_Z0 + FAN_Z1) / 2)); // below the fans
      g.add(box(0.06, H - FAN_Y1, FAN_Z1 - FAN_Z0, shell, tx, (H + FAN_Y1) / 2, (FAN_Z0 + FAN_Z1) / 2)); // above
      const bracket = new THREE.Mesh(ring(FAN_Z1 - FAN_Z0, FAN_Y1 - FAN_Y0, 0.06, 0.05, 0.04), trim);
      bracket.rotation.y = Math.PI / 2;
      bracket.position.set(-W / 2 + 0.065, (FAN_Y0 + FAN_Y1) / 2, (FAN_Z0 + FAN_Z1) / 2);
      g.add(bracket);
      const cx = -W / 2 - CHAMBER / 2;
      g.add(box(0.06, H, D, shell, -W / 2 - CHAMBER + 0.03, H / 2));                      // outer side panel
      g.add(box(CHAMBER, 0.06, D, shell, cx, H - 0.03));
      g.add(box(CHAMBER, 0.06, D, shell, cx, 0.03));
      g.add(box(CHAMBER, H, 0.06, shell, cx, H / 2, -D / 2 + 0.03));
      g.add(box(CHAMBER, H, 0.06, shell, cx, H / 2, D / 2 - 0.03));
    } else {
      g.add(box(0.06, H, D, shell, -W / 2 + 0.03, H / 2));
    }
    g.add(box(W, 0.06, D, shell, 0, 0.03));
    g.add(box(W, H, 0.06, shell, 0, H / 2, -D / 2 + 0.03));

    // roof: steel rims around a perforated dust filter, front i/o on the front rim
    g.add(box(W, 0.08, 0.35, shell, 0, H - 0.04, D / 2 - 0.175));
    g.add(box(W, 0.08, 0.2, shell, 0, H - 0.04, -D / 2 + 0.1));
    g.add(box(0.12, 0.08, D, shell, -W / 2 + 0.06, H - 0.04, 0));
    g.add(box(0.12, 0.08, D, shell, W / 2 - 0.06, H - 0.04, 0));
    const roof = plane(new THREE.PlaneGeometry(W - 0.24, D - 0.55), perforated('round', W - 0.24, D - 0.55), 0, H - 0.03, -0.075);
    roof.rotation.x = -Math.PI / 2;
    // front i/o (power with led ring, 2x usb-a, usb-c, audio): on top for the 4000D and 3500X,
    // along the bottom of the front panel for the frame. built facing up, tipped forward for the frame
    const io = new THREE.Group();
    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 24), trim);
    button.position.set(-0.55, 0.015, 0);
    const led = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.008, 6, 32).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2 }));
    led.position.set(-0.55, 0.031, 0);
    const jack = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 12), rubber);
    jack.position.set(-0.3, 0.002, 0);
    io.add(button, led, jack);
    [0.0, 0.2].forEach(function (x) { io.add(box(0.14, 0.02, 0.05, rubber, x, 0.002)); }); // usb-a
    io.add(box(0.08, 0.02, 0.03, rubber, 0.38, 0.002));                                  // usb-c
    g.add(io);

    // glass side panel in a frame. the 3500X has no front pillar so its glass wraps the corner
    const sx = W / 2 - 0.03;
    g.add(box(0.06, 0.12, D, trim, sx, H - 0.06, 0));
    g.add(box(0.06, 0.12, D, trim, sx, 0.06, 0));
    g.add(box(0.06, H, 0.1, trim, sx, H / 2, -D / 2 + 0.05));
    if (style !== 'panoramic') g.add(box(0.06, H, 0.1, trim, sx, H / 2, D / 2 - 0.05));
    const gw = D - 0.04, gh = H - 0.12;
    const sideGlass = plane(new THREE.ShapeGeometry(roundedRect(gw, gh, 0.06)), glass.clone(), W / 2 + 0.005, H / 2, 0, Math.PI / 2);
    const fritShape = roundedRect(gw, gh, 0.06);
    fritShape.holes.push(roundedRect(gw - 0.12, gh - 0.12, 0.04));
    const sideFrit = plane(new THREE.ShapeGeometry(fritShape), frit, W / 2 + 0.007, H / 2, 0, Math.PI / 2);
    g.userData.panel = [sideGlass, sideFrit];

    // front
    if (style === 'panoramic') {
      // front glass between a thin top rail and a deeper bottom strip carrying the logo
      g.add(box(W, 0.12, 0.06, trim, 0, H - 0.06, D / 2 - 0.03));
      g.add(box(W, 0.3, 0.06, trim, 0, 0.15, D / 2 - 0.03));
      g.add(box(0.1, H, 0.06, trim, -W / 2 + 0.05, H / 2, D / 2 - 0.03));
      plane(new THREE.ShapeGeometry(roundedRect(W - 0.06, H - 0.42, 0.06)), glass, 0.02, (H + 0.18) / 2, D / 2 + 0.005);
      const sails = label('CORSAIR', 0.5, 0.07, '#8a8a8a', { spacing: '6px' });
      sails.position.set(0, 0.15, D / 2 + 0.002);
      g.add(sails);
      io.position.set(0, H, D / 2 - 0.17);
    } else {
      // a separate bezel standing proud of the chassis, chamfered, with the mesh set inside it
      const border = style === 'frame' ? 0.22 : 0.14;
      const bw = W + 0.06, bh = H + 0.04, depth = 0.12;
      const bezel = new THREE.Mesh(ring(bw, bh, border, 0.14, depth), trim);
      bezel.position.set(0, H / 2, D / 2 + depth / 2);
      bezel.castShadow = true;
      g.add(bezel);
      const iw = bw - border * 2, ih = bh - border * 2;
      plane(new THREE.PlaneGeometry(iw, ih), perforated(style === 'frame' ? 'y' : 'tri', iw, ih), 0, H / 2, D / 2 + depth * 0.4);
      // dark dust filter behind the mesh, so the front reads solid like the product photos
      plane(new THREE.PlaneGeometry(iw, ih), mat(0x0d0d0d, { transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, roughness: 0.9 }), 0, H / 2, D / 2 + depth * 0.4 - 0.03);
      const logo = label('CORSAIR', 0.55, 0.08, white ? '#555' : '#9a9a9a', { spacing: '6px' });
      g.add(logo);
      if (style === 'frame') {
        // logo at the foot of the mesh, ports in the bottom border
        logo.position.set(0, -ih / 2 + H / 2 + 0.1, D / 2 + depth * 0.4 + 0.01);
        io.rotation.x = Math.PI / 2;
        io.position.set(0, -bh / 2 + border / 2 + H / 2, D / 2 + depth + 0.002);
      } else {
        logo.position.set(0, -bh / 2 + border / 2 + H / 2, D / 2 + depth + 0.005);
        io.position.set(0, H, D / 2 - 0.17);
      }
    }

    // frame 4000D: exposed rails on every vertical edge
    if (style === 'frame') {
      [-1, 1].forEach(function (ex) {
        [-1, 1].forEach(function (ez) { g.add(box(0.16, H + 0.24, 0.16, trim, ex * (W / 2 + 0.02), H / 2 - 0.08, ez * (D / 2 - 0.02))); }); // to y -0.2: they're the legs
      });
      g.add(box(0.5, 0.06, 0.14, rubber, 0, H + 0.05, -D / 2 + 0.3)); // carry handle grip
    }

    // psu shroud over the front half of the floor, with the model name and cable cutouts.
    // on the 3500X it only runs under the board, leaving the side fan column clear down to the floor
    {
      const sz0 = -0.45, sz1 = style === 'panoramic' ? FAN_Z0 - 0.05 : D / 2 - 0.45, sl = sz1 - sz0, sc = (sz0 + sz1) / 2;
      g.add(box(W - 0.12, 0.05, sl, shell, 0, 1.1, sc));
      g.add(box(0.05, 1.1, sl, shell, W / 2 - 0.1, 0.55, sc));
      g.add(box(W - 0.12, 1.1, 0.05, shell, 0, 0.55, sz0));
      [0.05, 1.0].forEach(function (z) { g.add(box(0.28, 0.02, 0.42, rubber, -0.72, 1.12, z)); });
      const name = label(model, 1.4, 0.18, white ? '#444' : '#bdbdbd', { spacing: '8px' });
      name.rotation.y = Math.PI / 2;
      name.position.set(W / 2 - 0.074, 0.55, sc);
      g.add(name);
    }

    // cable grommets beside the motherboard, rear fan grille, pcie covers, io cutout
    [1.7, 2.55, 3.4].forEach(function (y) { g.add(box(0.012, 0.6, 0.18, rubber, WALL + 0.006, y, 0.62)); });
    [-D / 2 - 0.003, -D / 2 + 0.063].forEach(function (z) {
      plane(new THREE.PlaneGeometry(1.15, 1.15), mat(0x050505, { alphaMap: meshPattern('round', 9, 9), transparent: true, depthWrite: false, side: THREE.DoubleSide }), 0, H - 0.95, z);
    });
    g.add(box(0.02, 0.5, 0.18, rubber, -0.75, H - 0.75, -D / 2 + 0.07));
    for (let i = 0; i < 7; i++) g.add(box(0.03, 0.1, 0.02, metal(white ? 0xdddddd : 0x2a2a2a), -0.6 + i * 0.12, 1.9, -D / 2 + 0.08));

    // feet: four angled blocks (the frame stands on its rails instead)
    if (style !== 'frame') {
      const foot = new THREE.Shape();
      foot.moveTo(-0.25, 0);
      foot.lineTo(0.25, 0);
      foot.lineTo(0.18, -0.2);
      foot.lineTo(-0.18, -0.2);
      foot.lineTo(-0.25, 0);
      const footGeo = new THREE.ExtrudeGeometry(foot, { depth: 0.32, bevelEnabled: false }).translate(0, 0, -0.16);
      [-1, 1].forEach(function (x) {
        [-1, 1].forEach(function (z) {
          const m = new THREE.Mesh(footGeo, trim);
          m.position.set(x * (W / 2 - 0.3), 0, z * (D / 2 - 0.3));
          m.castShadow = true;
          g.add(m);
        });
      });
    }
    return g;
  },

  motherboard: function (p) {
    const g = new THREE.Group();
    const t = text(p);
    const micro = /micro-atx/i.test(t);
    const rog = /rog|strix/i.test(t);
    const h = micro ? 2.44 : 3.05, w = 2.44;
    const pcb = mat(0xffffff, { map: pcbTex(rog ? '#121417' : '#1f2328', rog ? '#262a31' : '#343a42'), roughness: 0.7 });
    const sink = metal(rog ? 0x2b2e33 : 0xa9afb7, 0.35);
    const slot = mat(0x2a2d31, { roughness: 0.6 });
    g.add(box(0.05, h, w, pcb));
    // vrm heatsinks in an L around the socket, plus the rear io shroud
    g.add(box(0.2, 0.6, 0.32, sink, 0.1, h / 2 - 0.62, -w / 2 + 0.28));
    g.add(box(0.2, 0.32, 0.95, sink, 0.1, h / 2 - 0.28, -w / 2 + 0.95));
    g.add(box(0.26, 0.9, 0.22, mat(rog ? 0x1d1f22 : 0xd0d4d9, { metalness: 0.5 }), 0.14, h / 2 - 0.55, -w / 2 + 0.11));
    // socket backplate under the cpu
    g.add(box(0.03, 0.55, 0.55, metal(0x6c7178), 0.035, h / 2 - 1.05, -0.17));
    // dimm slots
    [0.25, 0.4, 0.55, 0.7].forEach(function (dz) { g.add(box(0.08, 1.35, 0.05, slot, 0.05, h / 2 - 1.05, dz)); });
    // 24-pin header on the front edge
    g.add(box(0.12, 0.6, 0.08, slot, 0.06, h / 2 - 1.2, w / 2 - 0.08));
    // pcie x16 (steel-armoured) + a second slot
    const pcieY = h / 2 - 1.75;
    g.add(box(0.1, 0.09, 0.95, metal(0xb9bec5), 0.05, pcieY, -w / 2 + 0.6));
    g.add(box(0.08, 0.07, 0.95, slot, 0.05, pcieY - 0.8, -w / 2 + 0.6));
    // chipset heatsink with the series name
    g.add(box(0.12, 0.75, 0.8, sink, 0.08, -h / 2 + 0.5, w / 2 - 0.55));
    const name = label(rog ? 'ROG STRIX' : 'PRIME', 0.7, 0.16, rog ? '#ff2b4a' : '#1b1e22');
    name.rotation.y = Math.PI / 2;
    name.position.set(0.145, -h / 2 + 0.5, w / 2 - 0.55);
    g.add(name);
    // capacitors under the top vrm heatsink
    for (let i = 0; i < 6; i++) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 12).rotateZ(Math.PI / 2), metal(0x6a6f76));
      cap.position.set(0.06, h / 2 - 0.52, -w / 2 + 0.6 + i * 0.09);
      g.add(cap);
    }
    g.position.set(WALL + 0.025, H - 0.3 - h / 2, -D / 2 + 0.25 + w / 2);
    return g;
  },

  cpu: function (p) {
    const g = new THREE.Group();
    const intel = /intel/i.test(text(p));
    g.add(box(0.06, 0.45, 0.45, mat(0x2a6a2a)));
    g.add(box(0.06, 0.36, 0.36, metal(0xb8bcc2, 0.25), 0.05));
    // a tower cooler so the cpu reads as installed (the catalog has no cpu coolers)
    g.add(box(0.12, 0.42, 0.42, metal(0xc58a52, 0.3), 0.14));                // copper base
    const fins = metal(0xc9ced6, 0.35);
    for (let i = 0; i < 26; i++) g.add(box(0.95, 0.95, 0.012, fins, 0.68, 0, -0.35 + i * 0.028));
    g.add(box(0.06, 0.95, 0.75, metal(0x1c1c1c, 0.4), 1.17, 0, 0.0));        // top cap
    const copper = metal(0xc8763c, 0.25);
    [-0.25, -0.09, 0.09, 0.25].forEach(function (z, i) {                       // u-shaped heatpipes
      const y = i % 2 ? 0.12 : -0.12;
      g.add(tube([[0.18, y, z * 0.4], [0.5, y * 1.6, z], [1.2, y * 1.8, z]], 0.035, copper));
    });
    const cf = fan(false, false);
    cf.scale.setScalar(0.8);
    cf.rotation.y = Math.PI;
    cf.position.set(0.68, 0, -0.48);
    g.add(cf);
    g.userData.spin = cf.userData.spin;
    const brand = label(intel ? 'intel' : 'AMD RYZEN', 0.6, 0.12, intel ? '#3aa0ff' : '#ff3b30');
    brand.rotation.y = Math.PI / 2;
    brand.position.set(1.205, 0.3, 0);
    g.add(brand);
    g.position.set(WALL + 0.1, H - 1.35, -D / 2 + 0.25 + 1.05);
    return g;
  },

  memory: function (p) {
    const g = new THREE.Group();
    const t = text(p);
    const white = isWhite(p) || /titanium/i.test(t);
    const rgb = /rgb/i.test(t);
    const spreader = metal(white ? 0xe8e8e8 : 0x1a1a1a, 0.35);
    const line = (t.match(/DOMINATOR|VENGEANCE/i) || ['CORSAIR'])[0].toUpperCase();
    [0, 1].forEach(function (i) {
      const z = 0.2 + i * 0.3;
      g.add(box(0.05, 1.33, 0.03, mat(0x0d4d2a), 0.03, 0, z));                // pcb edge in the slot
      g.add(box(0.36, 1.33, 0.08, spreader, 0.24, 0, z));
      for (let f = 0; f < 6; f++) g.add(box(0.04, 1.2, 0.085, spreader, 0.1 + f * 0.05, 0, z)); // ridges
      g.add(box(0.07, 1.3, 0.07, rgb ? glowMat(i * 0.15) : mat(0x333333), 0.45, 0, z));
      const tag = label(line, 0.9, 0.14, white ? '#222' : '#ddd', { spacing: '6px' });
      tag.rotation.z = Math.PI / 2;
      tag.position.set(0.24, 0, z + 0.042);
      g.add(tag);
    });
    g.position.set(WALL + 0.05, H - 1.35, -D / 2 + 0.25 + 1.22 + 0.05);
    return g;
  },

  cooling: function (p, ctx) {
    const g = new THREE.Group();
    const white = isWhite(p), rgb = /rgb/i.test(text(p));
    const spinners = [];
    const side = ctx.caseStyle === 'panoramic';
    [1.15, 2.4, 3.65].forEach(function (y, i) {
      const f = fan(white, rgb, i * 0.2);
      if (side) {
        // 3500X: a column in the tray wall beside the board, facing the side glass, set back into
        // the rear chamber so long graphics cards pass in front of them
        f.rotation.y = Math.PI / 2;
        f.position.set(-W / 2 - 0.12, y, (FAN_Z0 + FAN_Z1) / 2);
      } else {
        f.position.set(0, y, D / 2 - 0.25);                 // front intakes behind the mesh
      }
      g.add(f);
      spinners.push(f.userData.spin);
    });
    const rear = fan(white, rgb, 0.6);                      // rear exhaust
    rear.position.set(0, H - 0.95, -D / 2 + 0.24);                   // clear of the rear glass pillar
    g.add(rear);
    spinners.push(rear.userData.spin);
    g.userData.spinners = spinners;
    return g;
  },

  gpu: function (p) {
    const g = new THREE.Group();
    const t = text(p);
    const mm = Number((t.match(/(\d+) mm long/) || [])[1]) || 300;
    const len = mm / 100, white = isWhite(p);
    const shroud = mat(white ? 0xf0f0f0 : 0x1c1c1e, { metalness: 0.55, roughness: 0.35 });
    const fins = metal(0xaab0b8, 0.35);
    // backplate on top, fin stack in the middle, shroud underneath with the fans
    g.add(box(1.25, 0.05, len, metal(white ? 0xe6e6e6 : 0x2b2d31, 0.35), 0.62, 0.3, len / 2));
    g.add(box(1.2, 0.04, len - 0.05, mat(0xffffff, { map: pcbTex('#0c3a1d', '#1d5c33') }), 0.62, 0.25, len / 2)); // pcb
    for (let i = 0; i < Math.floor(len / 0.035); i++) g.add(box(1.1, 0.3, 0.01, fins, 0.62, 0.08, 0.06 + i * 0.035));
    g.add(box(1.28, 0.18, len, shroud, 0.62, -0.17, len / 2));
    g.add(box(0.12, 0.42, len, shroud, 1.2, 0.06, len / 2));                  // outer edge cover
    const copper = metal(0xc8763c, 0.25);
    [-0.06, 0.02, 0.1].forEach(function (dy, i) {                              // heatpipes curling out the top
      g.add(tube([[0.3, dy + 0.08, len * 0.3], [1.0, dy + 0.1, len * 0.32 + i * 0.05], [1.15, dy + 0.08, len * 0.55], [1.0, dy + 0.08, len * 0.8]], 0.03, copper));
    });
    // name on the edge facing the glass, over an rgb strip
    const model = (t.match(/RTX \d{4}( Ti)?|RX \d{4}/) || ['GPU'])[0];
    const name = label((/radeon/i.test(t) ? 'RADEON ' : 'GEFORCE ') + model, Math.min(1.8, len * 0.6), 0.16, white ? '#222' : '#f2f2f2', { spacing: '3px' });
    name.rotation.y = Math.PI / 2;
    name.position.set(1.262, 0.12, len * 0.45);
    g.add(name);
    g.add(box(0.02, 0.05, len * 0.6, /rog|astral/i.test(t) ? glowMat(0.3) : mat(0x76b900, { emissive: 0x2a4000 }), 1.262, -0.03, len * 0.45));
    g.add(box(0.14, 0.12, 0.08, mat(0x111111), 1.0, 0.3, Math.min(len - 0.2, 2.2))); // power connector, where the psu cable lands
    const spinners = [];
    const fans = len > 2.5 ? 3 : 2;
    for (let i = 0; i < fans; i++) {
      const f = fan(white, false);
      f.scale.setScalar(0.85);
      f.rotation.x = Math.PI / 2;                            // face down
      f.position.set(0.62, -0.28, (len / fans) * (i + 0.5));
      g.add(f);
      spinners.push(f.userData.spin);
    }
    g.add(box(0.03, 0.6, 0.12, metal(0x9aa0a8, 0.4), 0.05, 0, 0.03));       // io bracket
    g.userData.spinners = spinners;
    g.position.set(WALL + 0.05, H - 0.3 - 1.85, -D / 2 + 0.1);
    return g;
  },

  storage: function (p) {
    const g = new THREE.Group();
    const short = /2230/.test(text(p));
    const len = short ? 0.3 : 0.8;
    g.add(box(0.03, 0.22, len, mat(0x0d3b1e)));
    g.add(box(0.05, 0.22, len * 0.82, metal(0x18191b, 0.4), 0.035, 0, -len * 0.06));
    const tag = label('MP600', len * 0.6, 0.1, '#e8e8e8', { spacing: '2px' });
    tag.rotation.y = Math.PI / 2;
    tag.position.set(0.061, 0, -len * 0.06);
    g.add(tag);
    g.position.set(WALL + 0.06, 1.6, -D / 2 + 0.25 + 1.0);            // lower m.2 slot, under the graphics card
    return g;
  },

  psu: function (p) {
    const g = new THREE.Group();
    const t = text(p);
    g.add(box(1.5, 0.86, 1.6, mat(0x101010, { metalness: 0.5, roughness: 0.45 })));
    const model = (t.match(/RM\d+e/i) || [''])[0];
    const watts = (t.match(/(\d+) ?W\b/) || [])[1];
    const name = label('CORSAIR ' + model, 1.1, 0.18, '#f2f2f2', { spacing: '4px' });
    name.rotation.y = Math.PI / 2;
    name.position.set(0.752, 0.12, 0);
    g.add(name);
    const w = label(watts ? watts + 'W' : '', 0.5, 0.16, '#ffc700');
    w.rotation.y = Math.PI / 2;
    w.position.set(0.752, -0.15, 0);
    g.add(w);
    const f = fan(false, false);
    f.scale.setScalar(0.85);
    f.rotation.x = -Math.PI / 2;                             // intake faces the floor
    f.position.y = -0.33;                                    // recessed: only its face shows under the psu
    [-1, 1].forEach(function (x) {
      [-1, 1].forEach(function (z) { g.add(box(0.2, 0.04, 0.2, mat(0x050505, { roughness: 0.95 }), x * 0.6, -0.45, z * 0.65)); }); // rubber pads
    });
    g.add(f);
    g.userData.spin = f.userData.spin;
    // sleeved cables: 24-pin out of the grommet beside the board (routed behind the tray), 12V-2x6 up to the graphics card.
    // points are world positions minus the psu's own position
    const sleeve = mat(0xffffff, { map: tiled(sleeveTex(), 40, 2), bumpMap: tiled(sleeveTex(), 40, 2), bumpScale: 2, roughness: 0.8, metalness: 0 });
    const at = new THREE.Vector3(-0.25, 0.53, -D / 2 + 0.95);     // pads rest on the floor (top at 0.06)
    function local(pts) { return pts.map(function (q) { return [q[0] - at.x, q[1] - at.y, q[2] - at.z]; }); }
    g.add(tube(local([[-1.0, 3.25, 0.62], [-0.84, 3.2, 0.56], [-0.86, 3.12, 0.46], [-0.92, 3.1, 0.38]]), 0.07, sleeve));
    g.add(tube(local([[0.1, 0.9, -1.0], [0.45, 1.4, -0.6], [0.45, 2.4, -0.05], [0.05, 2.8, -0.05]]), 0.045, sleeve));
    g.position.copy(at);
    return g;
  }
};

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

// fades a whole part. each material remembers its own resting opacity the first time
function setOpacity(group, f) {
  group.traverse(function (o) {
    if (!o.material) return;
    const m = o.material;
    if (!m.userData.base) m.userData.base = { opacity: m.opacity, transparent: m.transparent };
    m.transparent = f < 1 || m.userData.base.transparent;
    m.opacity = m.userData.base.opacity * f;
  });
}

export function createRig(el) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(10.4, 6, -6);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false }); // smaa pass does the edges
  } catch (err) {
    // no webgl (old gpu, locked-down browser): the picker still works without the preview
    el.innerHTML = '<p class="rig-fallback"><i class="bi bi-badge-3d"></i> 3D preview needs WebGL, which this browser has turned off.</p>';
    return { set: function () {}, clear: function () {} };
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps whites white and colours true, made for product shots
  // a soft studio room for the metal and glass to reflect
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  // studio backdrop. kept at or under 1.0 so the bloom threshold never catches it
  scene.background = canvasTex('backdrop', 256, function (ctx, n) {
    const g = ctx.createRadialGradient(n / 2, n * 0.35, 0, n / 2, n * 0.35, n * 0.75);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#dfe3d8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, n, n);
  }, true);
  el.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, H / 2, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 6;
  controls.maxDistance = 18;
  // sway around the glass side until someone grabs it (a full spin would show the solid back wall)
  let sway = true;
  controls.addEventListener('start', function () { sway = false; });

  scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(6, 10, -6); // over the glass side and front
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -4;
  sun.shadow.camera.right = sun.shadow.camera.top = 4;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const inside = new THREE.PointLight(0xa2e436, 6, 6);
  inside.position.set(0.3, H / 2 + 0.5, 0);
  scene.add(inside);

  // soft round shadow under the case
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.21; // just under the feet
  scene.add(floor);

  // placeholder outline until a case is picked
  const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)),
    new THREE.LineDashedMaterial({ color: 0x888888, dashSize: 0.2, gapSize: 0.12 }));
  ghost.computeLineDistances();
  ghost.position.y = H / 2;
  scene.add(ghost);

  // parts are modelled with the front at +z, which comes out as a mirror image of a real case:
  // looking through the side glass, the front belongs on the right and the rear i/o on the left.
  // mirroring the whole rig in z fixes that (three.js flips face culling for negative scale)
  const rig = new THREE.Group();
  rig.scale.z = -1;
  scene.add(rig);

  const parts = {};    // slot -> { id, product, style, slot, group, from, to, offset, start, shown }
  const leaving = [];
  const EXIT = 450;

  // parts slide in and out sideways through the open glass side at their final height, with no
  // overshoot, so their path never crosses what's already installed. the case cross-fades in place
  // (anything that moves would sweep its floor through the parts). PSU starts a little high to clear
  // the bottom glass rail.
  const SLIDE = new THREE.Vector3(3.5, 0.2, 0);
  const NONE = new THREE.Vector3();

  function set(slot, product) {
    const old = parts[slot];
    if (old && old.id === (product && product.id)) return;
    if (old) {
      old.start = performance.now();
      old.from = old.group.position.clone();
      old.to = old.from.clone().add(old.offset);
      leaving.push(old);
      delete parts[slot];
    }
    if (!product) return;
    const group = BUILD[slot](product, { caseStyle: parts.case ? parts.case.style : null });
    const offset = slot === 'case' ? NONE : SLIDE;
    const to = group.position.clone();
    const from = to.clone().add(offset);
    group.position.copy(from);
    if (slot === 'case') group.scale.setScalar(1.04);
    setOpacity(group, 0);
    rig.add(group);
    // a replacement waits for the old part to clear out first
    parts[slot] = { id: product.id, product: product, style: slot === 'case' ? caseStyle(product) : null, slot: slot, group: group, from: from, to: to, offset: offset, start: performance.now() + (old ? EXIT : 0) };
    ghost.visible = !parts.case;
    // fan layout depends on the case, so new case style = refit the fans
    const fans = parts.cooling;
    if (slot === 'case' && fans && (!old || old.style !== parts.case.style)) {
      set('cooling', null);
      set('cooling', fans.product);
    }
  }

  function clear() {
    Object.keys(parts).forEach(function (slot) { set(slot, null); });
    ghost.visible = true;
  }

  // post: bloom so the rgb glows, smaa for edges. GTAO was tried and washed the whole image grey, so it's out
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.15, 1.3); // threshold above any lit surface, below the rgb
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(new SMAAPass(1, 1));

  let pixelRatio = Math.min(window.devicePixelRatio, 2);
  function resize() {
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // zq: steps quality down on sustained slow frames (bloom off, then 1x pixels) and never back up.
  // A visible quality toggle would replace this if people want bloom on slow machines.
  let slow = 0, level = 2, last = 0;
  function adapt(now) {
    const dt = now - last;
    last = now;
    slow = dt > 45 ? slow + 1 : Math.max(0, slow - 1);
    if (slow < 40 || level === 0) return;
    slow = 0;
    level--;
    if (level === 1) bloom.enabled = false;
    if (level === 0) { pixelRatio = 1; resize(); }
  }
  new ResizeObserver(resize).observe(el);
  resize();

  const color = new THREE.Color();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let panelFade = 1;
  renderer.setAnimationLoop(function (now) {
    const DUR = reduceMotion ? 1 : 900;
    let busy = leaving.some(function (p) { return p.slot !== 'case'; });
    Object.keys(parts).forEach(function (slot) {
      const p = parts[slot];
      const t = Math.max(0, Math.min(1, (now - p.start) / DUR));
      const e = easeOutCubic(t);
      p.group.position.lerpVectors(p.from, p.to, e);
      if (slot === 'case') p.group.scale.setScalar(1.04 - 0.04 * e);
      if (t < 1 || !p.shown) { setOpacity(p.group, Math.min(1, t * 2.5)); p.shown = t === 1; }
      if (slot !== 'case' && t < 1) busy = true;
      const ud = p.group.userData;
      (ud.spinners || (ud.spin ? [ud.spin] : [])).forEach(function (s) { s.rotation.z += reduceMotion ? 0 : 0.12; });
    });
    for (let i = leaving.length - 1; i >= 0; i--) {
      const p = leaving[i];
      const t = Math.min(1, (now - p.start) / (reduceMotion ? 1 : EXIT));
      p.group.position.lerpVectors(p.from, p.to, t * t);
      setOpacity(p.group, 1 - t);
      if (t === 1) { rig.remove(p.group); leaving.splice(i, 1); }
    }
    // the side panel comes off while a part goes in or out, and goes back on after
    panelFade += ((busy ? 0 : 1) - panelFade) * 0.15;
    if (parts.case && parts.case.shown) {
      parts.case.group.userData.panel.forEach(function (m) { m.material.opacity = m.material.userData.base.opacity * panelFade; });
    }
    const hue = (now / 4000) % 1;
    glowing.forEach(function (g) { g.mat.emissive.setHSL((hue + g.offset) % 1, 1, 0.6); }); // 0.6, not 0.5: pure blue needs the extra luminance to bloom
    inside.color.copy(color.setHSL(hue, 0.9, 0.55));
    if (sway && !reduceMotion) {
      const a = 1.05 + Math.sin(now / 3500) * 0.5;  // radians from the front: front three-quarter to straight-on glass
      camera.position.set(12 * Math.sin(a), 6, -12 * Math.cos(a)); // front is world -z (the rig is mirrored)
    }
    controls.update();
    adapt(now);
    composer.render();
  });

  return { set: set, clear: clear };
}
