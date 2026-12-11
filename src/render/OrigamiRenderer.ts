import * as THREE from 'three';
import type { DragTask, EngineView } from '../interaction/engine';
import type { Layout } from '../interaction/layout';
import { sheetHalfExtents } from '../interaction/layout';
import { COLORS, COLOR_IDS, SIZES } from '../origami/catalog';
import { isFlatHinge, lineOverPolygons } from '../origami/fold';
import { dist, norm, sub, type Vec2 } from '../origami/geometry';
import { hingeAngle, hingeAxis, smoothstep } from '../origami/pose';
import type { Facet, OrigamiModel, Piece, PreparedStep } from '../origami/types';
import type { Phase } from '../state/appState';

export class WebGLUnavailableError extends Error {
  constructor(message = 'WebGL недоступен') {
    super(message);
    this.name = 'WebGLUnavailableError';
  }
}

export interface SceneSpec {
  phase: Phase;
  model: OrigamiModel;
  colorHex: string;
  layout: Layout;
  stepIndex: number;
  /** Changes when the step is restarted, forcing a rebuild. */
  attempt: number;
  task: DragTask | null;
}

const PAPER_WHITE = '#f7f4ec';
const LAYER_GAP = 0.004; // sheet units between layers
const PAPER_Y = 0.01;
const OVERLAY_COLOR = '#14213d';
const TARGET_OK = '#1a9b4b';
const FADE_MS = 420;
const TABLE_BG = '#e9e2d6';
const DEG = Math.PI / 180;

/** Space covered by UI on top of the view (px); the scene is centred in the rest. */
export interface ViewInsets {
  right: number;
  bottom: number;
}

/**
 * `table`: looking down at a table with a mat (no camera).
 * `camera`: transparent scene over the mirrored camera video; the sheet faces the user,
 * as if held up in front of them.
 */
export type Presentation = 'table' | 'camera';

/** World (table plane) → three.js coordinates. */
const w3 = (p: Vec2, y = 0) => new THREE.Vector3(p.x, y, -p.y);

interface PaperBuild {
  root: THREE.Group;
  materials: THREE.Material[];
  hinges: { pivot: THREE.Group; children: { obj: THREE.Object3D; z0: number; zEnd: number }[]; step: PreparedStep; index: number }[];
  step: PreparedStep | null;
  opacity: number;
}

function makeMaterials(colorHex: string) {
  const common = { roughness: 0.82, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
  const colorFront = new THREE.MeshStandardMaterial({ ...common, color: colorHex, side: THREE.FrontSide });
  const colorBack = new THREE.MeshStandardMaterial({ ...common, color: colorHex, side: THREE.BackSide });
  const whiteFront = new THREE.MeshStandardMaterial({ ...common, color: PAPER_WHITE, side: THREE.FrontSide });
  const whiteBack = new THREE.MeshStandardMaterial({ ...common, color: PAPER_WHITE, side: THREE.BackSide });
  const edge = new THREE.LineBasicMaterial({ color: '#2b2b2b', transparent: true, opacity: 0.35 });
  return { colorFront, colorBack, whiteFront, whiteBack, edge, all: [colorFront, colorBack, whiteFront, whiteBack, edge] };
}

type Mats = ReturnType<typeof makeMaterials>;

function facetObject(f: Facet, mats: Mats): THREE.Group {
  const shape = new THREE.Shape(f.pts.map((p) => new THREE.Vector2(p.x, p.y)));
  const geom = new THREE.ShapeGeometry(shape);
  const g = new THREE.Group();
  const frontColored = f.up || f.both;
  const backColored = !f.up || f.both;
  g.add(new THREE.Mesh(geom, frontColored ? mats.colorFront : mats.whiteFront));
  g.add(new THREE.Mesh(geom, backColored ? mats.colorBack : mats.whiteBack));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom), mats.edge);
  edges.position.z = 0.0005;
  g.add(edges);
  return g;
}

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
  });
}

function setOpacity(build: PaperBuild, opacity: number) {
  build.opacity = opacity;
  for (const m of build.materials) {
    const base = m instanceof THREE.LineBasicMaterial ? 0.35 : 1;
    m.transparent = opacity < 1 || m instanceof THREE.LineBasicMaterial;
    m.opacity = base * opacity;
    m.depthWrite = opacity >= 1;
  }
}

/** Dashed strip (thick line) lying on the table plane, as one mesh. */
function dashedStrip(a: Vec2, b: Vec2, width: number, dash: number, gap: number, color: string, y: number) {
  const d = norm(sub(b, a));
  const n = { x: -d.y, y: d.x };
  const total = dist(a, b);
  const positions: number[] = [];
  for (let t = 0; t < total; t += dash + gap) {
    const t2 = Math.min(total, t + dash);
    const p1 = { x: a.x + d.x * t, y: a.y + d.y * t };
    const p2 = { x: a.x + d.x * t2, y: a.y + d.y * t2 };
    const hw = width / 2;
    const q = [
      { x: p1.x + n.x * hw, y: p1.y + n.y * hw },
      { x: p1.x - n.x * hw, y: p1.y - n.y * hw },
      { x: p2.x - n.x * hw, y: p2.y - n.y * hw },
      { x: p2.x + n.x * hw, y: p2.y + n.y * hw },
    ];
    for (const i of [0, 1, 2, 0, 2, 3]) positions.push(q[i].x, y, -q[i].y);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Mesh(geom, overlayMaterial(color));
}

function overlayMaterial(color: string, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity,
  });
}

function flatRing(inner: number, outer: number, color: string, opacity = 1, thetaLength = Math.PI * 2, thetaStart = 0) {
  const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 48, 1, thetaStart, thetaLength), overlayMaterial(color, opacity));
  m.rotation.x = -Math.PI / 2;
  return m;
}

export class OrigamiRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 200);
  private camTarget = new THREE.Vector3();
  private camDist = 12;
  private wantTarget = new THREE.Vector3();
  private wantDist = 12;
  private tilt = 28 * DEG;
  private aspect = 1.5;
  private width = 0;
  private height = 0;
  private presentation: Presentation = 'table';
  private insets: ViewInsets = { right: 0, bottom: 0 };
  private raycaster = new THREE.Raycaster();
  private table: THREE.Mesh;
  private mat: THREE.Group = new THREE.Group();
  private stack = new THREE.Group();
  private carried = new THREE.Group();
  private overlays = new THREE.Group();
  private grabMarker = new THREE.Group();
  private targetMarker = new THREE.Group();
  private targetFill: THREE.Mesh;
  private arrow = new THREE.Group();
  private foldLine = new THREE.Group();
  private display = new THREE.Group();
  private build: PaperBuild | null = null;
  private fading: PaperBuild | null = null;
  private spec: SceneSpec | null = null;
  private time = 0;

  constructor(canvas: HTMLCanvasElement) {
    if (typeof WebGLRenderingContext === 'undefined') throw new WebGLUnavailableError();
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (e) {
      throw new WebGLUnavailableError(e instanceof Error ? e.message : String(e));
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene.background = new THREE.Color(TABLE_BG);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#b8ab98', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(3, 9, 5);
    this.scene.add(sun);

    this.table = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({ color: '#d9cfbf', roughness: 1, depthWrite: false }),
    );
    this.table.rotation.x = -Math.PI / 2;
    this.table.renderOrder = -2;
    this.scene.add(this.table);
    this.scene.add(this.mat, this.stack, this.carried, this.display, this.overlays);

    this.targetFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), overlayMaterial(TARGET_OK, 0.18));
    this.targetFill.rotation.x = -Math.PI / 2;
    this.overlays.add(this.foldLine, this.arrow, this.targetMarker, this.grabMarker);
    this.overlays.renderOrder = 10;
  }

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.width = width;
    this.height = height;
    this.aspect = width / height;
    this.camera.aspect = this.aspect;
    this.updateViewOffset();
    if (this.spec) this.frameCamera(this.spec, true);
  }

  /** Switch between the table view and the camera view; `insets` is UI drawn over the view. */
  setPresentation(presentation: Presentation, insets: ViewInsets = { right: 0, bottom: 0 }) {
    const changed = presentation !== this.presentation;
    this.presentation = presentation;
    this.insets = presentation === 'camera' ? insets : { right: 0, bottom: 0 };
    const cam = presentation === 'camera';
    this.scene.background = cam ? null : new THREE.Color(TABLE_BG);
    this.renderer.setClearColor(0x000000, cam ? 0 : 1);
    this.table.visible = !cam;
    this.mat.visible = !cam;
    if (this.spec) this.stack.visible = this.spec.phase !== 'done' && !(cam && this.spec.phase === 'folding');
    this.updateViewOffset();
    if (this.spec) this.frameCamera(this.spec, changed);
  }

  getPresentation() {
    return this.presentation;
  }

  /** Shift the projection so the scene is centred in the part of the view not covered by UI. */
  private updateViewOffset() {
    const { right, bottom } = this.insets;
    if (this.width > 0 && this.height > 0 && (right > 0 || bottom > 0)) {
      this.camera.setViewOffset(this.width, this.height, right / 2, bottom / 2, this.width, this.height);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }

  /** Normalized canvas coordinates (0..1, y down) → point on the table plane. */
  screenToWorld(nx: number, ny: number): Vec2 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(ny * 2 - 1)), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PAPER_Y);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x, y: -hit.z };
  }

  /** World point → canvas pixel coordinates (used by the dev-only debug hook). */
  worldToCanvas(p: Vec2): { x: number; y: number } {
    const v3 = w3(p, PAPER_Y).project(this.camera);
    const el = this.renderer.domElement;
    return { x: ((v3.x + 1) / 2) * el.clientWidth, y: ((1 - v3.y) / 2) * el.clientHeight };
  }

  /** Snap the camera to its target (debug / tests). */
  settleCamera() {
    this.camTarget.copy(this.wantTarget);
    this.camDist = this.wantDist;
    this.applyCamera();
  }

  setSpec(spec: SceneSpec) {
    const prev = this.spec;
    this.spec = spec;
    const layoutChanged =
      !prev || prev.layout !== spec.layout || prev.colorHex !== spec.colorHex || prev.model !== spec.model;
    if (layoutChanged) {
      this.buildMat(spec);
      this.buildStack(spec);
    }

    // Paper on the mat.
    const step = spec.model.steps[spec.stepIndex];
    const wasMorph =
      prev?.phase === 'folding' &&
      prev.model === spec.model &&
      prev.model.steps[prev.stepIndex]?.morph &&
      ((spec.phase === 'folding' && spec.stepIndex === prev.stepIndex + 1) || spec.phase === 'done');
    if (this.fading) this.dropBuild(this.fading);
    this.fading = null;
    if (wasMorph && this.build) {
      this.fading = this.build;
    } else if (this.build) {
      this.dropBuild(this.build);
    }
    this.build = null;
    this.display.rotation.set(0, 0, 0);

    if (spec.phase === 'folding') {
      this.build = this.buildStep(spec, step);
      if (this.fading) setOpacity(this.build, 0);
      this.scene.add(this.build.root);
    } else if (spec.phase === 'done') {
      const last = spec.model.steps[spec.model.steps.length - 1];
      this.build = this.buildStep(spec, last);
      this.poseBuild(this.build, 1);
      this.mountDisplay(spec, this.build);
    }

    this.carried.visible = spec.phase === 'select' || spec.phase === 'placing';
    this.stack.visible = spec.phase !== 'done' && !(this.presentation === 'camera' && spec.phase === 'folding');
    this.rebuildOverlays(spec);
    this.frameCamera(spec, false);
  }

  frame(view: EngineView | null, dtMs: number) {
    this.time += dtMs;
    const spec = this.spec;
    if (spec) {
      if (spec.phase === 'folding' && this.build) this.poseBuild(this.build, view?.progress ?? 0);
      if (spec.phase === 'placing' || spec.phase === 'select') this.poseCarried(spec, view);
      if (spec.phase === 'done') this.display.rotation.y += dtMs * 0.0005;
      this.updateOverlays(spec, view);
    }
    if (this.fading) {
      const o = Math.max(0, this.fading.opacity - dtMs / FADE_MS);
      setOpacity(this.fading, o);
      if (this.build) setOpacity(this.build, 1 - o);
      if (o <= 0) {
        this.dropBuild(this.fading);
        this.fading = null;
        if (this.build) setOpacity(this.build, 1);
      }
    }
    // Smooth camera.
    const k = 1 - Math.exp(-dtMs / 160);
    this.camTarget.lerp(this.wantTarget, k);
    this.camDist += (this.wantDist - this.camDist) * k;
    this.applyCamera();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.build) this.dropBuild(this.build);
    if (this.fading) this.dropBuild(this.fading);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.renderer.dispose();
  }

  // ---------------------------------------------------------------- camera

  private frameCamera(spec: SceneSpec, immediate: boolean) {
    let region = spec.phase === 'folding' ? spec.layout.foldRegion : spec.layout.placeRegion;
    if (spec.phase === 'done' && this.build) {
      const box = new THREE.Box3().setFromObject(this.display);
      const size = box.getSize(new THREE.Vector3());
      const r = Math.max(size.x, size.y, size.z) * 0.62 + 0.15;
      region = { minX: -r, maxX: r, minY: -r, maxY: r };
    }
    const cx = (region.minX + region.maxX) / 2;
    const cy = (region.minY + region.maxY) / 2;
    const halfW = (region.maxX - region.minX) / 2;
    const halfH = (region.maxY - region.minY) / 2;
    const cam = this.presentation === 'camera';
    // Free area (not covered by UI); the projection is shifted to its centre.
    const availW = Math.max(this.width - this.insets.right, 1);
    const availH = Math.max(this.height - this.insets.bottom, 1);
    const hasSize = this.width > 0 && this.height > 0;
    const availAspect = hasSize ? availW / availH : this.aspect;
    const t = Math.tan((this.camera.fov * Math.PI) / 360) * (hasSize ? availH / this.height : 1);
    const need = Math.max(halfH * Math.cos(this.currentTilt()) * 1.05, halfW / availAspect);
    // In the camera view leave room around the sheet so the video (and the hands) stay visible.
    this.wantDist = (need / t) * (cam && spec.phase !== 'done' ? 1.3 : 1.08) + 0.5;
    this.wantTarget.set(cx, spec.phase === 'done' ? this.displayCenterY : 0, -cy);
    if (immediate || this.camDist === 12) {
      this.camTarget.copy(this.wantTarget);
      this.camDist = this.wantDist;
      this.applyCamera();
    }
  }

  private displayCenterY = 0;

  /** Angle between the view direction and the vertical (0 = straight down at the table). */
  private currentTilt() {
    const done = this.spec?.phase === 'done';
    if (this.presentation === 'camera') return done ? 76 * DEG : 10 * DEG;
    return done ? 62 * DEG : this.tilt;
  }

  private applyCamera() {
    const tilt = this.currentTilt();
    this.camera.position.set(
      this.camTarget.x,
      this.camTarget.y + this.camDist * Math.cos(tilt),
      this.camTarget.z + this.camDist * Math.sin(tilt),
    );
    this.camera.lookAt(this.camTarget);
  }

  // ---------------------------------------------------------------- table

  private buildMat(spec: SceneSpec) {
    this.mat.clear();
    const { matHalf, workCenter } = spec.layout;
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(matHalf.x * 2, matHalf.y * 2),
      new THREE.MeshStandardMaterial({ color: '#9aaabb', roughness: 1, depthWrite: false }),
    );
    mat.rotation.x = -Math.PI / 2;
    mat.position.copy(w3(workCenter, 0.001));
    mat.renderOrder = -1;
    this.mat.add(mat);
    const grid: number[] = [];
    const step = 0.5;
    for (let x = -matHalf.x + step; x < matHalf.x; x += step) grid.push(x, 0.002, -matHalf.y, x, 0.002, matHalf.y);
    for (let y = -matHalf.y + step; y < matHalf.y; y += step) grid.push(-matHalf.x, 0.002, y, matHalf.x, 0.002, y);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3));
    const lines = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: '#b9c5d1', transparent: true, opacity: 0.6, depthWrite: false }));
    lines.position.copy(w3(workCenter));
    lines.renderOrder = -1;
    this.mat.add(lines);
  }

  private buildStack(spec: SceneSpec) {
    this.stack.clear();
    this.carried.clear();
    const unit = sheetHalfExtents(spec.model);
    const sizes = [SIZES.large.scale, SIZES.medium.scale, SIZES.small.scale];
    let i = 0;
    for (const s of sizes) {
      for (const c of COLOR_IDS) {
        const g = new THREE.Mesh(
          new THREE.PlaneGeometry(unit.x * 2 * s, unit.y * 2 * s),
          new THREE.MeshStandardMaterial({ color: COLORS[c].hex, roughness: 0.85, side: THREE.DoubleSide }),
        );
        g.rotation.x = -Math.PI / 2;
        g.rotation.z = ((i * 37) % 13) / 100 - 0.06;
        g.position.copy(w3(spec.layout.stackPos, 0.005 + i * 0.012));
        this.stack.add(g);
        i++;
      }
    }
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.layout.sheetHalf.x * 2, spec.layout.sheetHalf.y * 2),
      new THREE.MeshStandardMaterial({ color: spec.colorHex, roughness: 0.85, side: THREE.DoubleSide }),
    );
    top.rotation.x = -Math.PI / 2;
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(top.geometry),
      new THREE.LineBasicMaterial({ color: '#2b2b2b', transparent: true, opacity: 0.45 }),
    );
    edge.rotation.x = -Math.PI / 2;
    this.carried.add(top, edge);
    this.carried.userData.baseY = 0.01 + i * 0.012;
  }

  private poseCarried(spec: SceneSpec, view: EngineView | null) {
    const baseY = this.carried.userData.baseY as number;
    const moving = spec.phase === 'placing' && view && view.mode !== 'idle';
    const p = moving ? view.dragPoint : spec.layout.stackPos;
    const lift = moving && (view.mode === 'dragging' || view.mode === 'revert') ? 0.35 : 0;
    this.carried.position.copy(w3(p, baseY + lift));
  }

  // ---------------------------------------------------------------- paper

  private buildStep(spec: SceneSpec, step: PreparedStep): PaperBuild {
    const mats = makeMaterials(spec.colorHex);
    const root = new THREE.Group();
    root.rotation.x = -Math.PI / 2;
    root.scale.setScalar(spec.layout.scale);
    root.position.copy(w3(spec.layout.workCenter, PAPER_Y));

    const hinges: PaperBuild['hinges'] = step.def.hinges.map((h, index) => {
      const pivot = new THREE.Group();
      pivot.position.set(h.line[0].x, h.line[0].y, 0);
      root.add(pivot);
      return { pivot, children: [], step, index };
    });

    const addPiece = (p: Piece) => {
      const obj = facetObject(p, mats);
      const z0 = p.layer * LAYER_GAP;
      if (p.hinge < 0) {
        obj.position.z = z0;
        root.add(obj);
      } else {
        const h = step.def.hinges[p.hinge];
        obj.position.set(-h.line[0].x, -h.line[0].y, z0);
        hinges[p.hinge].pivot.add(obj);
        hinges[p.hinge].children.push({ obj, z0, zEnd: p.endLayer * LAYER_GAP });
      }
    };
    step.pieces.forEach(addPiece);

    // Creases already made.
    const creaseZ = (Math.max(0, ...step.before.facets.map((f) => f.layer)) + 1) * LAYER_GAP;
    for (const c of step.before.creases) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(c[0].x, c[0].y, creaseZ),
        new THREE.Vector3(c[1].x, c[1].y, creaseZ),
      ]);
      root.add(new THREE.Line(g, mats.edge));
    }

    const build: PaperBuild = { root, materials: mats.all, hinges, step, opacity: 1 };
    this.poseBuild(build, 0);
    return build;
  }

  private poseBuild(build: PaperBuild, progress: number) {
    for (const hb of build.hinges) {
      const h = hb.step.def.hinges[hb.index];
      const side = h.side === 'all' ? hb.step.grab : h.side;
      const axis = hingeAxis(h, side);
      const angle = hingeAngle(h, progress);
      hb.pivot.quaternion.setFromAxisAngle(new THREE.Vector3(axis.x, axis.y, 0), angle);
      const flat = isFlatHinge(h) && !hb.step.def.crease;
      const t = flat ? smoothstep((angle / Math.PI - 0.15) / 0.7) : 0;
      for (const c of hb.children) {
        // For crease steps the flap returns, keep its own layer but lift it over the rest.
        const zEnd = hb.step.def.crease ? -(c.z0 + LAYER_GAP * 2) : -c.zEnd;
        const tt = hb.step.def.crease ? smoothstep((angle / Math.PI - 0.15) / 0.7) : t;
        c.obj.position.z = c.z0 + (zEnd - c.z0) * tt;
      }
    }
  }

  private mountDisplay(spec: SceneSpec, build: PaperBuild) {
    // Stand the finished model up, centred above the mat.
    const holder = new THREE.Group();
    build.root.rotation.set(0, 0, spec.model.displayRotZ);
    build.root.position.set(0, 0, 0);
    holder.add(build.root);
    const box = new THREE.Box3().setFromObject(holder);
    const c = box.getCenter(new THREE.Vector3());
    build.root.position.sub(c);
    this.display.clear();
    this.display.add(holder);
    const size = box.getSize(new THREE.Vector3());
    this.displayCenterY = size.y / 2 + 0.3;
    this.display.position.set(spec.layout.workCenter.x, this.displayCenterY, -spec.layout.workCenter.y);
  }

  private dropBuild(build: PaperBuild) {
    build.root.parent?.remove(build.root);
    disposeObject(build.root);
    build.materials.forEach((m) => m.dispose());
  }

  // ---------------------------------------------------------------- overlays

  private clearGroup(g: THREE.Group) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
    g.clear();
  }

  private rebuildOverlays(spec: SceneSpec) {
    [this.grabMarker, this.targetMarker, this.arrow, this.foldLine].forEach((g) => this.clearGroup(g));
    this.targetFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), overlayMaterial(TARGET_OK, 0.18));
    this.targetFill.rotation.x = -Math.PI / 2;
    const task = spec.task;
    this.overlays.visible = Boolean(task) && (spec.phase === 'folding' || spec.phase === 'placing');
    if (!task) return;
    const y = 0.4;

    // Grab marker: white halo + dark ring + dot.
    this.grabMarker.add(flatRing(0.15, 0.24, '#ffffff', 0.95));
    this.grabMarker.add(flatRing(0.17, 0.215, OVERLAY_COLOR));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), overlayMaterial(OVERLAY_COLOR));
    dot.rotation.x = -Math.PI / 2;
    this.grabMarker.add(dot);
    this.grabMarker.position.copy(w3(task.grab, y));

    // Target: dashed ring + fill.
    // Visual size only; the hit tolerance (task.targetRadius) stays generous.
    const r = Math.min(task.targetRadius, 0.42);
    this.targetFill.scale.setScalar(r);
    this.targetMarker.add(this.targetFill);
    for (let i = 0; i < 12; i++) {
      this.targetMarker.add(flatRing(r - 0.06, r, '#ffffff', 0.95, Math.PI / 9, (i * Math.PI) / 6));
      this.targetMarker.add(flatRing(r - 0.045, r - 0.015, OVERLAY_COLOR, 1, Math.PI / 9, (i * Math.PI) / 6));
    }
    const cross = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), overlayMaterial(OVERLAY_COLOR));
    cross.rotation.x = -Math.PI / 2;
    this.targetMarker.add(cross);
    this.targetMarker.position.copy(w3(task.target, y));

    // Arrow: arc from grab to target.
    const from = w3(task.grab, y);
    const to = w3(task.target, y);
    const lift = Math.min(0.35 * dist(task.grab, task.target) + 0.2, 1.4);
    const ctrl = from.clone().add(to).multiplyScalar(0.5).add(new THREE.Vector3(0, lift, 0));
    const curve = new THREE.QuadraticBezierCurve3(from, ctrl, to);
    const pts = curve.getPoints(40).slice(3, 36);
    const path = new THREE.CatmullRomCurve3(pts);
    const halo = new THREE.Mesh(new THREE.TubeGeometry(path, 40, 0.05, 8), overlayMaterial('#ffffff', 0.95));
    const body = new THREE.Mesh(new THREE.TubeGeometry(path, 40, 0.028, 8), overlayMaterial('#ff6b1a'));
    halo.renderOrder = 11;
    body.renderOrder = 12;
    const end = pts[pts.length - 1];
    const tangent = end.clone().sub(pts[pts.length - 3]).normalize();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 16), overlayMaterial('#ff6b1a'));
    cone.position.copy(end).add(tangent.clone().multiplyScalar(0.08));
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    cone.renderOrder = 12;
    this.arrow.add(halo, body, cone);

    // Fold line (only when folding).
    if (spec.phase === 'folding') {
      const step = spec.model.steps[spec.stepIndex];
      const h = step.def.hinges[0];
      if (h.side !== 'all' || step.def.kind === 'turn') {
        const seg = lineOverPolygons(h.line, step.pieces.map((p) => p.pts));
        if (seg) {
          const s = spec.layout.scale;
          const c = spec.layout.workCenter;
          const a = { x: c.x + seg[0].x * s, y: c.y + seg[0].y * s };
          const b = { x: c.x + seg[1].x * s, y: c.y + seg[1].y * s };
          const d = norm(sub(b, a));
          const a2 = { x: a.x - d.x * 0.25, y: a.y - d.y * 0.25 };
          const b2 = { x: b.x + d.x * 0.25, y: b.y + d.y * 0.25 };
          const under = dashedStrip(a2, b2, 0.09, 0.22, 0.1, '#ffffff', 0.3);
          const over = dashedStrip(a2, b2, 0.045, 0.22, 0.1, step.def.hinges[0].dir === 'mountain' ? '#7a1fa2' : OVERLAY_COLOR, 0.31);
          under.renderOrder = 9;
          over.renderOrder = 10;
          this.foldLine.add(under, over);
        }
      }
    }
  }

  private updateOverlays(spec: SceneSpec, view: EngineView | null) {
    if (!spec.task || !view) return;
    const idle = view.mode === 'idle';
    this.arrow.visible = idle || view.mode === 'dragging';
    this.foldLine.visible = view.mode !== 'done';
    const pulse = 1 + Math.sin(this.time / 260) * 0.12;
    this.grabMarker.visible = view.mode !== 'done';
    if (idle) {
      this.grabMarker.position.copy(w3(spec.task.grab, 0.4));
      this.grabMarker.scale.setScalar((view.hoverGrab ? 1.35 : 1) * pulse);
    } else {
      this.grabMarker.position.copy(w3(view.dragPoint, 0.45));
      this.grabMarker.scale.setScalar(0.85);
    }
    this.targetMarker.visible = view.mode !== 'done';
    const fill = this.targetFill.material as THREE.MeshBasicMaterial;
    fill.opacity = view.inTarget ? 0.55 : 0.18;
    this.targetMarker.scale.setScalar(view.inTarget ? 1.08 : 1);
  }
}
