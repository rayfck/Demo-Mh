// rathalos3d.ts
// Offscreen WebGL 1.0 3D Rathalos renderer for demo1 (Monster Hunter).
// Ported from Rathalos V1.html in Google Drive with transparent compositing
// and real-time gameplay animation (wing flap, breathing, tail sway, roar/enrage).

export interface RathalosRenderParams {
  time: number;
  enraged: boolean;
  roar?: number; // 0..1 intensity
  yaw?: number;  // radians
  pitch?: number;
  width?: number;
  height?: number;
}

interface MeshBuffer {
  pos: WebGLBuffer;
  norm: WebGLBuffer;
  idx: WebGLBuffer;
  count: number;
}

interface PartDraw {
  mesh: MeshBuffer;
  model: Float32Array;
  color: [number, number, number];
  emissive?: [number, number, number];
  shininess?: number;
  rim?: [number, number, number];
  matType: number; // 0=scales, 1=belly ribs, 2=wing membrane, 3=horn/claw, 4=eye
}

const VS_SRC = `
attribute vec3 aPos;
attribute vec3 aNorm;
uniform mat4 uMVP;
uniform mat4 uModel;
varying vec3 vNorm;
varying vec3 vWorld;
varying vec3 vObj;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vObj = aPos;
  vNorm = normalize(mat3(uModel) * aNorm);
  gl_Position = uMVP * vec4(aPos, 1.0);
}
`;

const FS_SRC = `
precision mediump float;
varying vec3 vNorm;
varying vec3 vWorld;
varying vec3 vObj;
uniform vec3 uColor;
uniform vec3 uEmissive;
uniform vec3 uLightDir;
uniform vec3 uCamPos;
uniform float uShininess;
uniform vec3 uRimColor;
uniform float uTime;
uniform float uMatType;
uniform float uRoar;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float scales(vec2 uv) {
  vec2 p = uv * 11.0;
  float row = floor(p.y);
  p.x += mod(row, 2.0) * 0.5;
  vec2 f = fract(p) - 0.5;
  float d = abs(f.x) * 1.15 + abs(f.y) * 0.95;
  return smoothstep(0.56, 0.24, d);
}

void main() {
  vec3 n = normalize(vNorm);
  vec3 l = normalize(uLightDir);
  vec3 v = normalize(uCamPos - vWorld);
  vec3 h = normalize(l + v);

  float diff = max(dot(n, l), 0.0);
  float fill = max(dot(n, normalize(vec3(-0.7, 0.35, -0.55))), 0.0) * 0.38;
  float backLight = max(dot(-n, l), 0.0);
  float ndv = max(dot(n, v), 0.0);
  float rim = pow(1.0 - ndv, 2.6);

  vec3 baseCol = uColor;
  vec3 extraEm = uEmissive;
  float specStrength = 0.52;
  float shin = uShininess;

  if (uMatType > 0.5 && uMatType < 1.5) {
    float rib = 0.5 + 0.5 * sin(vObj.z * 26.0 + vObj.y * 18.0);
    float ribSharp = smoothstep(0.25, 0.85, rib);
    baseCol = mix(uColor * 0.62, uColor * 1.24 + vec3(0.10, 0.06, 0.01), ribSharp);
    n = normalize(n + vec3(0.0, 0.08 * cos(vObj.z * 26.0), 0.14 * cos(vObj.y * 18.0)));
    specStrength = 0.38;
  } else if (uMatType > 1.5 && uMatType < 2.5) {
    vec2 muv = vec2(vObj.x * 3.8, vObj.z * 3.8);
    float n1 = noise(muv * 2.2 + vec2(0.0, uTime * 0.18));
    float n2 = noise(muv * 5.0 - vec2(uTime * 0.1, 0.0));
    float vein = 1.0 - abs(sin((vObj.x * 16.0 + n1 * 2.2) + sin(vObj.z * 9.0) * 1.5));
    vein = pow(smoothstep(0.72, 1.0, vein), 1.8);
    float edgeGrad = clamp(1.0 - abs(vObj.z) * 0.65, 0.0, 1.0);
    float pulse = 0.72 + 0.28 * sin(uTime * (2.6 + uRoar * 3.2) + n1 * 5.0);
    vec3 warmMem = mix(vec3(0.42, 0.13, 0.05), vec3(0.95, 0.48, 0.16), edgeGrad * 0.7 + n2 * 0.3);
    baseCol = mix(uColor, warmMem, 0.68);
    float sss = (0.35 + backLight * 0.85) * (0.45 + 0.55 * edgeGrad);
    extraEm += vec3(1.0, 0.42, 0.08) * (vein * 0.52 * pulse + sss * (0.28 + uRoar * 0.35));
    specStrength = 0.28;
  } else if (uMatType > 2.5 && uMatType < 3.5) {
    float grain = 0.5 + 0.5 * sin(vObj.y * 42.0 + noise(vObj.xz * 12.0) * 2.5);
    float tip = clamp(vObj.y + 0.5, 0.0, 1.0);
    baseCol = mix(uColor * 0.75, vec3(0.62, 0.42, 0.22), tip * 0.45 + grain * 0.15);
    specStrength = 0.78;
    shin = max(uShininess, 52.0);
  } else if (uMatType > 3.5 && uMatType < 4.5) {
    float p = 0.82 + 0.18 * sin(uTime * 6.0 + vWorld.x * 2.0);
    extraEm *= p;
    specStrength = 0.9;
  } else if (uMatType < 0.5) {
    vec2 suv = vec2(vObj.x + vObj.z * 0.8, vObj.y + vObj.z * 0.6);
    float sc = scales(suv);
    float edge = smoothstep(0.18, 0.38, sc) * (1.0 - smoothstep(0.52, 0.88, sc));
    float speck = noise(suv * 18.0);
    vec3 darkPlate = baseCol * (0.58 + 0.45 * sc);
    vec3 goldEdge = vec3(0.76, 0.52, 0.22) * edge * 0.42;
    baseCol = darkPlate + goldEdge + vec3(0.06, 0.03, 0.01) * speck;
    specStrength = 0.45 + sc * 0.32;
  }

  float spec = pow(max(dot(n, h), 0.0), shin) * specStrength;
  vec3 col = baseCol * (0.28 + diff * 0.88 + fill) + vec3(1.0, 0.88, 0.72) * spec + uRimColor * rim * 0.48 + extraEm;
  gl_FragColor = vec4(col, 1.0);
}
`;

function mat4Identity(): Float32Array {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Mul(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      o[j * 4 + i] =
        a[i] * b[j * 4] +
        a[4 + i] * b[j * 4 + 1] +
        a[8 + i] * b[j * 4 + 2] +
        a[12 + i] * b[j * 4 + 3];
    }
  }
  return o;
}

function mat4Translate(x: number, y: number, z: number): Float32Array {
  const m = mat4Identity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

function mat4Scale(x: number, y: number, z: number): Float32Array {
  const m = mat4Identity();
  m[0] = x; m[5] = y; m[10] = z;
  return m;
}

function mat4RotX(a: number): Float32Array {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function mat4RotY(a: number): Float32Array {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function mat4RotZ(a: number): Float32Array {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Perspective(fov: number, asp: number, near: number, far: number): Float32Array {
  const t = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
  return new Float32Array([
    t / asp, 0, 0, 0,
    0, t, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye: [number, number, number], target: [number, number, number], up: [number, number, number]): Float32Array {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

export class Rathalos3DRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext | null;
  private readonly prog: WebGLProgram | null = null;
  private readonly loc: Record<string, WebGLUniformLocation | number | null> = {};
  private readonly sphereMesh: MeshBuffer | null = null;
  private readonly coneMesh: MeshBuffer | null = null;
  private readonly wingMesh: MeshBuffer | null = null;
  private readonly available: boolean = false;

  constructor(width = 256, height = 256) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    const gl = this.canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: "high-performance",
    });
    this.gl = gl;
    if (!gl) return;

    const vs = this.compileShader(gl.VERTEX_SHADER, VS_SRC);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, FS_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    this.prog = prog;

    this.loc = {
      aPos: gl.getAttribLocation(prog, "aPos"),
      aNorm: gl.getAttribLocation(prog, "aNorm"),
      uMVP: gl.getUniformLocation(prog, "uMVP"),
      uModel: gl.getUniformLocation(prog, "uModel"),
      uColor: gl.getUniformLocation(prog, "uColor"),
      uEmissive: gl.getUniformLocation(prog, "uEmissive"),
      uLightDir: gl.getUniformLocation(prog, "uLightDir"),
      uCamPos: gl.getUniformLocation(prog, "uCamPos"),
      uShininess: gl.getUniformLocation(prog, "uShininess"),
      uRimColor: gl.getUniformLocation(prog, "uRimColor"),
      uTime: gl.getUniformLocation(prog, "uTime"),
      uMatType: gl.getUniformLocation(prog, "uMatType"),
      uRoar: gl.getUniformLocation(prog, "uRoar"),
    };

    this.sphereMesh = this.buildSphere(16, 12);
    this.coneMesh = this.buildCone(10);
    this.wingMesh = this.buildWingMembrane();
    gl.enable(gl.DEPTH_TEST);
    this.available = true;
  }

  get isAvailable(): boolean {
    return this.available;
  }

  private compileShader(type: number, src: string): WebGLShader | null {
    const gl = this.gl!;
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    return s;
  }

  private uploadMesh(positions: number[], normals: number[], indices: number[]): MeshBuffer {
    const gl = this.gl!;
    const pos = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    const norm = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, norm);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);
    const idx = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    return { pos, norm, idx, count: indices.length };
  }

  private buildSphere(segs: number, rings: number): MeshBuffer {
    const p: number[] = [], n: number[] = [], i: number[] = [];
    for (let r = 0; r <= rings; r++) {
      const th = (r / rings) * Math.PI;
      const sinT = Math.sin(th), cosT = Math.cos(th);
      for (let s = 0; s <= segs; s++) {
        const ph = (s / segs) * Math.PI * 2;
        const x = Math.cos(ph) * sinT;
        const y = cosT;
        const z = Math.sin(ph) * sinT;
        p.push(x, y, z);
        n.push(x, y, z);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * (segs + 1) + s;
        const b = a + segs + 1;
        i.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return this.uploadMesh(p, n, i);
  }

  private buildCone(segs: number): MeshBuffer {
    const p: number[] = [0, 1, 0], n: number[] = [0, 1, 0], i: number[] = [];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const x = Math.cos(a), z = Math.sin(a);
      p.push(x, 0, z);
      n.push(x * 0.85, 0.5, z * 0.85);
    }
    for (let s = 1; s <= segs; s++) {
      i.push(0, s, s + 1);
    }
    return this.uploadMesh(p, n, i);
  }

  private buildWingMembrane(): MeshBuffer {
    const p = [
      0, 0, 0,
      1.6, 0.55, -0.1,
      2.7, 0.1, -0.35,
      1.9, -0.35, -1.05,
      0.85, -0.2, -0.95,
    ];
    const n = [0, 0.25, 0.97, 0, 0.25, 0.97, 0, 0.25, 0.97, 0, 0.25, 0.97, 0, 0.25, 0.97];
    const i = [0, 1, 4, 1, 2, 3, 1, 3, 4];
    return this.uploadMesh(p, n, i);
  }

  renderFrame(opts: RathalosRenderParams): HTMLCanvasElement | null {
    if (!this.available || !this.gl || !this.prog || !this.sphereMesh || !this.coneMesh || !this.wingMesh) {
      return null;
    }
    const gl = this.gl;
    const w = opts.width ?? this.canvas.width;
    const h = opts.height ?? this.canvas.height;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);

    const t = opts.time;
    const roar = opts.roar ?? (opts.enraged ? 0.65 : 0.0);
    const flap = Math.sin(t * (opts.enraged ? 6.2 : 4.2)) * (0.48 + roar * 0.22);
    const breathe = Math.sin(t * 2.4) * 0.04;
    const tailSway = Math.sin(t * 2.1) * 0.22;

    const camPos: [number, number, number] = [0, 1.5, 6.2];
    const proj = mat4Perspective(Math.PI / 4, w / h, 0.1, 40);
    const view = mat4LookAt(camPos, [0, 0.15, 0], [0, 1, 0]);
    const vp = mat4Mul(proj, view);
    const root = mat4Mul(mat4RotY(opts.yaw ?? 0.35), mat4RotX(opts.pitch ?? 0.15));

    const armor: [number, number, number] = opts.enraged ? [0.76, 0.16, 0.08] : [0.58, 0.14, 0.09];
    const belly: [number, number, number] = [0.78, 0.62, 0.42];
    const wingCol: [number, number, number] = opts.enraged ? [0.95, 0.38, 0.08] : [0.85, 0.32, 0.10];
    const hornCol: [number, number, number] = [0.22, 0.17, 0.14];
    const eyeCol: [number, number, number] = [1.0, 0.85, 0.2];
    const rimCol: [number, number, number] = opts.enraged ? [1.0, 0.35, 0.05] : [0.98, 0.55, 0.22];

    const parts: PartDraw[] = [
      // Torso & ribbed underbelly
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0, 0.1 + breathe, 0), mat4Scale(0.75, 0.62, 1.05))), color: armor, matType: 0 },
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0, -0.25 + breathe, 0.15), mat4Scale(0.56, 0.38, 0.85))), color: belly, matType: 1 },
      // Neck & head
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0, 0.55 + breathe * 1.4, 0.85), mat4Scale(0.32, 0.36, 0.58))), color: armor, matType: 0 },
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0, 0.72 + breathe * 1.4 + roar * 0.12, 1.38), mat4Scale(0.30, 0.26, 0.46))), color: armor, matType: 0 },
      // Eyes
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(-0.18, 0.78 + breathe * 1.4, 1.56), mat4Scale(0.06, 0.06, 0.06))), color: eyeCol, emissive: [1.0, 0.65, 0.1], matType: 4 },
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0.18, 0.78 + breathe * 1.4, 1.56), mat4Scale(0.06, 0.06, 0.06))), color: eyeCol, emissive: [1.0, 0.65, 0.1], matType: 4 },
      // Horns
      { mesh: this.coneMesh, model: mat4Mul(root, mat4Mul(mat4Translate(-0.16, 0.92 + breathe * 1.4, 1.25), mat4Mul(mat4RotX(-0.55), mat4Scale(0.07, 0.52, 0.07)))), color: hornCol, matType: 3 },
      { mesh: this.coneMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0.16, 0.92 + breathe * 1.4, 1.25), mat4Mul(mat4RotX(-0.55), mat4Scale(0.07, 0.52, 0.07)))), color: hornCol, matType: 3 },
      // Wings (left & right flapping)
      { mesh: this.wingMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0.45, 0.35 + breathe, 0.15), mat4Mul(mat4RotZ(flap), mat4Scale(1.0, 1.0, 1.0)))), color: wingCol, matType: 2 },
      { mesh: this.wingMesh, model: mat4Mul(root, mat4Mul(mat4Translate(-0.45, 0.35 + breathe, 0.15), mat4Mul(mat4RotZ(-flap), mat4Scale(-1.0, 1.0, 1.0)))), color: wingCol, matType: 2 },
      // Tail + spiked club
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(tailSway * 0.4, -0.05, -1.25), mat4Mul(mat4RotY(tailSway), mat4Scale(0.26, 0.24, 0.72)))), color: armor, matType: 0 },
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(tailSway * 0.9, -0.08, -1.95), mat4Scale(0.22, 0.20, 0.26))), color: hornCol, matType: 3 },
      // Legs
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(-0.48, -0.58, 0.05), mat4Scale(0.22, 0.46, 0.26))), color: armor, matType: 0 },
      { mesh: this.sphereMesh, model: mat4Mul(root, mat4Mul(mat4Translate(0.48, -0.58, 0.05), mat4Scale(0.22, 0.46, 0.26))), color: armor, matType: 0 },
    ];

    gl.uniform3f(this.loc.uLightDir as WebGLUniformLocation, 0.6, 0.8, 0.5);
    gl.uniform3f(this.loc.uCamPos as WebGLUniformLocation, camPos[0], camPos[1], camPos[2]);
    gl.uniform1f(this.loc.uTime as WebGLUniformLocation, t);
    gl.uniform1f(this.loc.uRoar as WebGLUniformLocation, roar);

    for (const part of parts) {
      const mvp = mat4Mul(vp, part.model);
      gl.uniformMatrix4fv(this.loc.uMVP as WebGLUniformLocation, false, mvp);
      gl.uniformMatrix4fv(this.loc.uModel as WebGLUniformLocation, false, part.model);
      gl.uniform3f(this.loc.uColor as WebGLUniformLocation, part.color[0], part.color[1], part.color[2]);
      const em = part.emissive ?? [0, 0, 0];
      gl.uniform3f(this.loc.uEmissive as WebGLUniformLocation, em[0], em[1], em[2]);
      gl.uniform1f(this.loc.uShininess as WebGLUniformLocation, part.shininess ?? 32.0);
      const rm = part.rim ?? rimCol;
      gl.uniform3f(this.loc.uRimColor as WebGLUniformLocation, rm[0], rm[1], rm[2]);
      gl.uniform1f(this.loc.uMatType as WebGLUniformLocation, part.matType);

      gl.bindBuffer(gl.ARRAY_BUFFER, part.mesh.pos);
      gl.enableVertexAttribArray(this.loc.aPos as number);
      gl.vertexAttribPointer(this.loc.aPos as number, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, part.mesh.norm);
      gl.enableVertexAttribArray(this.loc.aNorm as number);
      gl.vertexAttribPointer(this.loc.aNorm as number, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.mesh.idx);
      gl.drawElements(gl.TRIANGLES, part.mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    return this.canvas;
  }
}
