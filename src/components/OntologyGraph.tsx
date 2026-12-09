import { useRef, useEffect, useState, useCallback } from 'react';
import { X, RotateCcw } from 'lucide-react';
import type { GraphResult, GraphNode, EdgeType } from '../types/simulation';

// ── Ontology Category System ──────────────────────────────────────────────────

type OntoCat = 'biological_entity' | 'process' | 'therapy' | 'outcome' | 'lifestyle';

/* `color` is the node/dot FILL drawn on the canvas; `textHex` is the text-safe
 * sibling for the filter-chip and badge labels. Emerald and Amber sit near
 * 2.5:1 as small text, so they can never be both.
 *
 * Lifestyle used to be `#0A7D5A` — literally Process's own text-safe sibling —
 * which made the two categories read as the same green dot on the canvas. It
 * now takes Violet, a brand identity hue, which is also the correct register:
 * an ontology category is wayfinding, not a clinical verdict. */
const ONTO_CATS: Record<OntoCat, { label: string; color: string; bgHex: string; textHex: string }> = {
  biological_entity: { label: 'Biological Entity', color: '#1153C0', bgHex: '#1153C01A', textHex: '#1153C0' },
  process:           { label: 'Process',            color: '#10B981', bgHex: '#10B9811A', textHex: '#0A7D5A' },
  therapy:           { label: 'Therapy',            color: '#C22C2C', bgHex: '#C22C2C1A', textHex: '#C22C2C' },
  outcome:           { label: 'Outcome',            color: '#F59E0B', bgHex: '#F59E0B33', textHex: '#8A5A0B' },
  lifestyle:         { label: 'Lifestyle',          color: '#7A2FC0', bgHex: '#7A2FC01A', textHex: '#7A2FC0' },
};

function mapToOntoCat(category: string): OntoCat {
  if (category === 'cell_types')          return 'biological_entity';
  if (category === 'molecular_actors')    return 'process';
  if (category === 'environmental_factors') return 'lifestyle';
  if (category === 'motives')             return 'outcome';
  if (category === 'factual_anchors')     return 'outcome';
  if (category === 'therapy')             return 'therapy';
  return 'biological_entity';
}

function getEvidenceLevel(role: string, importance: number): 'strong' | 'moderate' | 'emerging' {
  const r = role.toLowerCase();
  if (importance >= 8 || r.includes('established') || r.includes('proven') || r.includes('first-line')) return 'strong';
  if (importance >= 6 || r.includes('associated') || r.includes('correlat') || r.includes('evidence')) return 'moderate';
  return 'emerging';
}

function makeOwlAttrs(id: string, _category: string, subcategory: string | undefined, ontoCat: OntoCat): Record<string, string> {
  const base: Record<string, string> = { 'owl:Class': ONTO_CATS[ontoCat].label, 'subClassOf': 'owl:Thing' };
  switch (ontoCat) {
    case 'biological_entity':
      base['BFO:0000040'] = 'material entity';
      base['RO:0000087'] = subcategory ? `has role: ${subcategory}` : 'has role: entity';
      base['xref'] = `CL:${id.substring(0, 6).toLowerCase().replace(/\s/g, '_')}`;
      break;
    case 'process':
      base['subClassOf'] = 'BFO:0000015 (occurrent)';
      base['RO:0000057'] = `has participant: ${id}`;
      base['xref'] = 'GO:biological_process';
      break;
    case 'therapy':
      base['subClassOf'] = 'CHEBI:23367 (molecular entity)';
      base['RO:0000056'] = 'participates in: treatment';
      base['evidenceBase'] = 'clinical trial / guideline';
      break;
    case 'outcome':
      base['subClassOf'] = 'DOID:4 (disease)';
      base['RO:0000052'] = 'inheres in: patient phenotype';
      base['xref'] = 'HP:phenotypic_abnormality';
      break;
    case 'lifestyle':
      base['subClassOf'] = 'ENVO:01000254 (environmental feature)';
      base['RO:0002334'] = 'regulated by: patient behaviour';
      base['hasEvidenceNote'] = 'framed as supportive, not curative';
      break;
  }
  return base;
}

// ── Edge helpers ──────────────────────────────────────────────────────────────

function edgeColor(type: EdgeType): string {
  if (type === 'activates')    return '#1153C0';
  if (type === 'inhibits')     return '#C22C2C';
  if (type === 'proximity')    return '#5F6779';
  if (type === 'mutates_into') return '#F59E0B';
  if (type === 'signals')      return '#10B981';
  return '#5F6779';
}

function edgeDash(type: EdgeType): number[] | null {
  if (type === 'inhibits')  return [6, 3];
  if (type === 'proximity') return [2, 5];
  if (type === 'signals')   return [4, 2];
  return null;
}

function edgeSemanticLabel(type: EdgeType): string {
  if (type === 'activates')    return 'activates';
  if (type === 'inhibits')     return 'suppresses';
  if (type === 'proximity')    return 'co-localises';
  if (type === 'mutates_into') return 'mutates into';
  if (type === 'signals')      return 'signals to';
  return type;
}

// ── Canvas helpers (module-level) ─────────────────────────────────────────────

function ha(alpha: number): string {
  return Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0');
}

// ── Physics types ─────────────────────────────────────────────────────────────

interface PhysNode {
  id: string;
  label: string;
  role: string;
  importance: number;
  category: string;
  subcategory?: string;
  ontoCat: OntoCat;
  color: string;
  radius: number;
  owlAttrs: Record<string, string>;
  motives: string;
  evidenceLevel?: 'strong' | 'moderate' | 'emerging';
  x: number; y: number;
  vx: number; vy: number;
  visible: boolean;
  pinned: boolean;
}

interface PhysEdge {
  source: string;
  target: string;
  type: EdgeType;
  semanticLabel: string;
  description: string;
  color: string;
  dashPattern: number[] | null;
}

// ── Component ─────────────────────────────────────────────────────────────────

interface OntologyGraphProps {
  graphResult: GraphResult;
  diseaseFocus?: string;
}

export function OntologyGraph({ graphResult, diseaseFocus = '' }: OntologyGraphProps) {
  const wrapRef   = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const physRef = useRef<{ nodes: PhysNode[]; edges: PhysEdge[] }>({ nodes: [], edges: [] });
  const dragRef = useRef({ active: false, nodeId: null as string | null, sx: 0, sy: 0, moved: false });
  const selectedIdRef = useRef<string | null>(null);
  const tickRef = useRef(0);

  const [selectedNodeId, _setSelectedNodeId] = useState<string | null>(null);
  const [activeFilters, setActiveFilters] = useState<Set<OntoCat>>(
    new Set(Object.keys(ONTO_CATS) as OntoCat[])
  );
  const [, bump] = useState(0);

  const setSelectedNodeId = useCallback((id: string | null) => {
    selectedIdRef.current = id;
    _setSelectedNodeId(id);
    bump(n => n + 1);
  }, []);

  // ── Build physics data ───────────────────────────────────────────────────

  const initNodes = useCallback((activeSet?: Set<OntoCat>) => {
    const wrapper = wrapRef.current;
    const W = wrapper ? wrapper.clientWidth  : 800;
    const H = wrapper ? wrapper.clientHeight : 480;
    const cx = W / 2;
    const cy = H / 2;

    const filters = activeSet ?? (new Set(Object.keys(ONTO_CATS) as OntoCat[]));

    const groups: Record<OntoCat, string[]> = {
      biological_entity: [], process: [], therapy: [], outcome: [], lifestyle: [],
    };

    const physNodes: PhysNode[] = graphResult.nodes.map((n: GraphNode) => {
      const ontoCat = mapToOntoCat(n.category);
      groups[ontoCat].push(n.id);
      return {
        id: n.id, label: n.id, role: n.role, importance: n.importance ?? 5,
        category: n.category, subcategory: n.subcategory,
        ontoCat, color: ONTO_CATS[ontoCat].color,
        radius: Math.max(14, Math.sqrt(n.importance ?? 5) * 5.5),
        owlAttrs: makeOwlAttrs(n.id, n.category, n.subcategory, ontoCat),
        motives: `Biological role: ${n.role}`,
        evidenceLevel: ontoCat === 'lifestyle' ? getEvidenceLevel(n.role, n.importance ?? 5) : undefined,
        x: cx, y: cy, vx: 0, vy: 0,
        visible: filters.has(ontoCat),
        pinned: false,
      };
    });

    // Radial initial layout — category sectors
    const catKeys = Object.keys(ONTO_CATS) as OntoCat[];
    const angleStep = (2 * Math.PI) / catKeys.length;
    const baseR = Math.min(W, H) * 0.30;

    catKeys.forEach((cat, ci) => {
      const baseAngle = ci * angleStep - Math.PI / 2;
      const ids = groups[cat];
      ids.forEach((id, ni) => {
        const offset = ids.length > 1 ? (ni - (ids.length - 1) / 2) * 0.38 : 0;
        const angle = baseAngle + offset;
        const r = baseR + (ni % 2) * 40;
        const node = physNodes.find(p => p.id === id)!;
        node.x = cx + Math.cos(angle) * r + (Math.random() - 0.5) * 18;
        node.y = cy + Math.sin(angle) * r + (Math.random() - 0.5) * 18;
        node.vx = (Math.random() - 0.5) * 0.4;
        node.vy = (Math.random() - 0.5) * 0.4;
      });
    });

    const physEdges: PhysEdge[] = graphResult.edges.map(e => ({
      source: typeof e.source === 'object' ? (e.source as GraphNode).id : e.source as string,
      target: typeof e.target === 'object' ? (e.target as GraphNode).id : e.target as string,
      type: e.type,
      semanticLabel: edgeSemanticLabel(e.type),
      description: e.description,
      color: edgeColor(e.type),
      dashPattern: edgeDash(e.type),
    }));

    physRef.current = { nodes: physNodes, edges: physEdges };
    tickRef.current = 0;
  }, [graphResult]);

  // ── Physics step ─────────────────────────────────────────────────────────

  const stepPhysics = useCallback((W: number, H: number) => {
    const { nodes, edges } = physRef.current;
    const vis = nodes.filter(n => n.visible);

    const COULOMB    = 11000;
    const SPRING_K   = 0.03;
    const SPRING_R   = 135;
    const CENTER_K   = 0.003;
    const DAMPING    = 0.86;

    for (let i = 0; i < vis.length; i++) {
      for (let j = i + 1; j < vis.length; j++) {
        const dx = vis[j].x - vis[i].x;
        const dy = vis[j].y - vis[i].y;
        const d2 = Math.max(dx * dx + dy * dy, 1);
        const d  = Math.sqrt(d2);
        const f  = COULOMB / d2;
        const fx = (dx / d) * f; const fy = (dy / d) * f;
        if (!vis[i].pinned) { vis[i].vx -= fx; vis[i].vy -= fy; }
        if (!vis[j].pinned) { vis[j].vx += fx; vis[j].vy += fy; }
      }
    }

    for (const edge of edges) {
      const src = vis.find(n => n.id === edge.source);
      const tgt = vis.find(n => n.id === edge.target);
      if (!src || !tgt) continue;
      const dx = tgt.x - src.x; const dy = tgt.y - src.y;
      const d  = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const f  = SPRING_K * (d - SPRING_R);
      const fx = (dx / d) * f; const fy = (dy / d) * f;
      if (!src.pinned) { src.vx += fx; src.vy += fy; }
      if (!tgt.pinned) { tgt.vx -= fx; tgt.vy -= fy; }
    }

    for (const n of vis) {
      if (n.pinned) continue;
      n.vx += (W / 2 - n.x) * CENTER_K;
      n.vy += (H / 2 - n.y) * CENTER_K;
      n.vx *= DAMPING; n.vy *= DAMPING;
      n.x = Math.max(n.radius, Math.min(W - n.radius, n.x + n.vx));
      n.y = Math.max(n.radius, Math.min(H - n.radius, n.y + n.vy));
    }
  }, []);

  // ── Draw frame ───────────────────────────────────────────────────────────

  const drawFrame = useCallback((canvas: HTMLCanvasElement, W: number, H: number) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = '#F5F7FB';
    ctx.fillRect(0, 0, W, H);

    // Grid dots
    ctx.fillStyle = 'rgba(17,83,192,0.11)';
    for (let gx = 40; gx < W; gx += 40) {
      for (let gy = 40; gy < H; gy += 40) {
        ctx.beginPath(); ctx.arc(gx, gy, 1, 0, 2 * Math.PI); ctx.fill();
      }
    }

    const { nodes, edges } = physRef.current;
    const selId = selectedIdRef.current;

    // ── Edges ──
    for (const edge of edges) {
      const src = nodes.find(n => n.id === edge.source);
      const tgt = nodes.find(n => n.id === edge.target);
      if (!src || !tgt || !src.visible || !tgt.visible) continue;

      const lit = selId === edge.source || selId === edge.target;
      const alpha = selId && !lit ? 0.22 : 0.8;
      const lw = lit ? 2.2 : 1.1;

      // Quadratic bezier — perpendicular curve
      const dx = tgt.x - src.x; const dy = tgt.y - src.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const perp = 22;
      const cpx = (src.x + tgt.x) / 2 + (-dy / len) * perp;
      const cpy = (src.y + tgt.y) / 2 + ( dx / len) * perp;

      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.quadraticCurveTo(cpx, cpy, tgt.x, tgt.y);
      ctx.strokeStyle = edge.color + ha(alpha);
      ctx.lineWidth = lw;
      if (edge.dashPattern) ctx.setLineDash(edge.dashPattern); else ctx.setLineDash([]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Arrowhead — tangent at t=1 on the bezier: direction = tgt - cp
      const arrowSz = lit ? 8 : 5.5;
      const tanX = tgt.x - cpx; const tanY = tgt.y - cpy;
      const tanLen = Math.sqrt(tanX * tanX + tanY * tanY) || 0.1;
      const ux = tanX / tanLen; const uy = tanY / tanLen;
      const ax = tgt.x - ux * (tgt.radius + 2);
      const ay = tgt.y - uy * (tgt.radius + 2);

      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - ux * arrowSz + uy * arrowSz * 0.5, ay - uy * arrowSz - ux * arrowSz * 0.5);
      ctx.lineTo(ax - ux * arrowSz - uy * arrowSz * 0.5, ay - uy * arrowSz + ux * arrowSz * 0.5);
      ctx.closePath();
      ctx.fillStyle = edge.color + ha(alpha);
      ctx.fill();

      // Edge label (only on highlighted)
      if (lit) {
        const lx = 0.25 * src.x + 0.5 * cpx + 0.25 * tgt.x;
        const ly = 0.25 * src.y + 0.5 * cpy + 0.25 * tgt.y;
        ctx.font = '600 9px Calibri, Carlito, "Segoe UI", system-ui, sans-serif';
        const tw = ctx.measureText(edge.semanticLabel).width;
        const pd = 4;
        ctx.fillStyle = 'rgba(11,20,55,0.85)';
        ctx.beginPath();
        (ctx as any).roundRect(lx - tw / 2 - pd, ly - 7, tw + pd * 2, 13, 3);
        ctx.fill();
        ctx.fillStyle = edge.color;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(edge.semanticLabel, lx, ly - 1);
      }
    }

    // ── Nodes ──
    for (const node of nodes) {
      if (!node.visible) continue;
      const isSel = node.id === selId;
      const dimmed = selId && !isSel;
      const alpha = dimmed ? 0.35 : 1;

      // Glow / selection ring
      if (isSel) {
        const grd = ctx.createRadialGradient(node.x, node.y, node.radius, node.x, node.y, node.radius + 9);
        grd.addColorStop(0, node.color + '55');
        grd.addColorStop(1, node.color + '00');
        ctx.beginPath(); ctx.arc(node.x, node.y, node.radius + 9, 0, 2 * Math.PI);
        ctx.fillStyle = grd; ctx.fill();
        ctx.beginPath(); ctx.arc(node.x, node.y, node.radius + 3, 0, 2 * Math.PI);
        ctx.strokeStyle = node.color + 'cc'; ctx.lineWidth = 2; ctx.stroke();
      } else if (node.importance >= 8 && !dimmed) {
        ctx.beginPath(); ctx.arc(node.x, node.y, node.radius + 5, 0, 2 * Math.PI);
        ctx.fillStyle = node.color + '1a'; ctx.fill();
      }

      // Main circle radial gradient
      const grd = ctx.createRadialGradient(
        node.x - node.radius * 0.28, node.y - node.radius * 0.28, node.radius * 0.08,
        node.x, node.y, node.radius
      );
      grd.addColorStop(0, node.color + ha(alpha));
      grd.addColorStop(1, node.color + ha(alpha * 0.72));
      ctx.beginPath(); ctx.arc(node.x, node.y, node.radius, 0, 2 * Math.PI);
      ctx.fillStyle = grd; ctx.fill();
       ctx.strokeStyle = isSel ? '#FFFFFF' : '#C2C9D8';
      ctx.lineWidth = isSel ? 2 : 1; ctx.stroke();

      // Multi-line label
      const words = node.label.split(/[\s\-_+/]+/);
      const lines: string[] = [];
      let cur = '';
      const maxLabelW = node.radius * 1.7;
      ctx.font = '600 10px Calibri, Carlito, "Segoe UI", system-ui, sans-serif';
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(test).width > maxLabelW && cur) { lines.push(cur); cur = w; }
        else cur = test;
      }
      if (cur) lines.push(cur);
      const displayLines = lines.slice(0, 2);
      if (lines.length > 2) displayLines[1] = displayLines[1].slice(0, -1) + '…';
      const lineH = 12;
      const startY = node.y - ((displayLines.length - 1) * lineH) / 2;
       ctx.fillStyle = isSel ? '#FFFFFF' : `rgba(11,20,55,${alpha})`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      displayLines.forEach((ln, li) => ctx.fillText(ln, node.x, startY + li * lineH));
    }

    ctx.restore();
  }, []);

  // ── Animation loop ────────────────────────────────────────────────────────

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    const loop = () => {
      const dpr = window.devicePixelRatio || 1;
      const W = canvas.width / dpr;
      const H = canvas.height / dpr;
      if (tickRef.current < 320) { stepPhysics(W, H); tickRef.current++; }
      drawFrame(canvas, W, H);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [stepPhysics, drawFrame]);

  // ── Resize observer + init ────────────────────────────────────────────────

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapRef.current;
    if (!canvas || !wrapper) return;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const { width, height } = wrapper.getBoundingClientRect();
      if (width < 10 || height < 10) return;
      canvas.width  = width  * dpr;
      canvas.height = height * dpr;
      canvas.style.width  = width  + 'px';
      canvas.style.height = height + 'px';
    };

    resize();
    initNodes();

    const ro = new ResizeObserver(() => { resize(); });
    ro.observe(wrapper);
    return () => ro.disconnect();
  }, [graphResult, initNodes]);

  // ── Touch events (passive:false) ──────────────────────────────────────────

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const hitNode = (cx: number, cy: number): PhysNode | null => {
      const rect = canvas.getBoundingClientRect();
      const x = cx - rect.left; const y = cy - rect.top;
      let best: PhysNode | null = null; let bestD = Infinity;
      for (const n of physRef.current.nodes) {
        if (!n.visible) continue;
        const d = Math.sqrt((x - n.x) ** 2 + (y - n.y) ** 2);
        if (d < n.radius + 3 && d < bestD) { best = n; bestD = d; }
      }
      return best;
    };

    const touchStart = (e: TouchEvent) => {
      e.preventDefault();
      const t = e.touches[0];
      const node = hitNode(t.clientX, t.clientY);
      dragRef.current = { active: true, nodeId: node?.id ?? null, sx: t.clientX, sy: t.clientY, moved: false };
      if (node) node.pinned = true;
    };
    const touchMove = (e: TouchEvent) => {
      e.preventDefault();
      const t = e.touches[0];
      const drag = dragRef.current;
      if (!drag.active) return;
      if (Math.sqrt((t.clientX - drag.sx) ** 2 + (t.clientY - drag.sy) ** 2) > 6) drag.moved = true;
      if (drag.nodeId) {
        const rect = canvas.getBoundingClientRect();
        const node = physRef.current.nodes.find(n => n.id === drag.nodeId);
        if (node) { node.x = t.clientX - rect.left; node.y = t.clientY - rect.top; node.vx = 0; node.vy = 0; }
      }
    };
    const touchEnd = (e: TouchEvent) => {
      e.preventDefault();
      const drag = dragRef.current;
      if (drag.nodeId) {
        const node = physRef.current.nodes.find(n => n.id === drag.nodeId);
        if (node) node.pinned = false;
        if (!drag.moved) setSelectedNodeId(selectedIdRef.current === drag.nodeId ? null : drag.nodeId);
      }
      dragRef.current = { active: false, nodeId: null, sx: 0, sy: 0, moved: false };
    };

    canvas.addEventListener('touchstart', touchStart, { passive: false });
    canvas.addEventListener('touchmove',  touchMove,  { passive: false });
    canvas.addEventListener('touchend',   touchEnd,   { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', touchStart);
      canvas.removeEventListener('touchmove',  touchMove);
      canvas.removeEventListener('touchend',   touchEnd);
    };
  }, [setSelectedNodeId]);

  // ── Mouse events ──────────────────────────────────────────────────────────

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    const canvas = canvasRef.current; if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left; const y = e.clientY - rect.top;
    let best: PhysNode | null = null; let bestD = Infinity;
    for (const n of physRef.current.nodes) {
      if (!n.visible) continue;
      const d = Math.sqrt((x - n.x) ** 2 + (y - n.y) ** 2);
      if (d < n.radius + 3 && d < bestD) { best = n; bestD = d; }
    }
    dragRef.current = { active: true, nodeId: best?.id ?? null, sx: e.clientX, sy: e.clientY, moved: false };
    if (best) best.pinned = true;
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    const drag = dragRef.current; if (!drag.active) return;
    if (Math.sqrt((e.clientX - drag.sx) ** 2 + (e.clientY - drag.sy) ** 2) > 4) drag.moved = true;
    if (drag.nodeId) {
      const canvas = canvasRef.current; if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const node = physRef.current.nodes.find(n => n.id === drag.nodeId);
      if (node) { node.x = e.clientX - rect.left; node.y = e.clientY - rect.top; node.vx = 0; node.vy = 0; }
    }
  }, []);

  useEffect(() => {
    const onUp = () => {
      const drag = dragRef.current; if (!drag.active) return;
      if (drag.nodeId) {
        const node = physRef.current.nodes.find(n => n.id === drag.nodeId);
        if (node) node.pinned = false;
        if (!drag.moved) setSelectedNodeId(selectedIdRef.current === drag.nodeId ? null : drag.nodeId);
      } else if (!drag.moved) {
        setSelectedNodeId(null);
      }
      dragRef.current = { active: false, nodeId: null, sx: 0, sy: 0, moved: false };
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [setSelectedNodeId]);

  // ── Filter toggle ─────────────────────────────────────────────────────────

  const toggleFilter = useCallback((cat: OntoCat) => {
    setActiveFilters(prev => {
      const next = new Set(prev);
      if (next.has(cat) && next.size === 1) return prev;
      if (next.has(cat)) next.delete(cat); else next.add(cat);
      for (const n of physRef.current.nodes) n.visible = next.has(n.ontoCat);
      return next;
    });
  }, []);

  const relayout = useCallback(() => {
    initNodes(activeFilters);
  }, [initNodes, activeFilters]);

  // ── Derived state ─────────────────────────────────────────────────────────

  const selectedNode = physRef.current.nodes.find(n => n.id === selectedNodeId) ?? null;
  const connEdges = selectedNodeId
    ? physRef.current.edges.filter(e => e.source === selectedNodeId || e.target === selectedNodeId)
    : [];

  // Evidence badge style (uses clinical severity scale)
  function evidBadgeStyle(level: 'strong' | 'moderate' | 'emerging') {
    if (level === 'strong')   return { bg: '#E7F7F0', border: '#0A7D5A', color: '#0A7D5A' };
    if (level === 'moderate') return { bg: '#F5F7FB', border: '#8A5A0B', color: '#8A5A0B' };
    return { bg: '#F5F7FB', border: '#C22C2C', color: '#C22C2C' };
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* ── Filter bar ── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px',
        borderBottom: '1px solid #E2E6EE', flexWrap: 'wrap', flexShrink: 0, background: '#F5F7FB',
      }}>
        <span style={{ fontSize: 9, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          Filter
        </span>
        {(Object.entries(ONTO_CATS) as [OntoCat, typeof ONTO_CATS[OntoCat]][]).map(([cat, info]) => (
          <button
            key={cat}
            data-testid={`filter-${cat}`}
            onClick={() => toggleFilter(cat)}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              /* White, not the category tint: a tint of the hue under its own
                 text-safe sibling drops Process to ~4.4:1. The dot and border
                 already carry the colour. */
              background: activeFilters.has(cat) ? '#FFFFFF' : 'transparent',
              border: `1px solid ${activeFilters.has(cat) ? info.color : '#C2C9D8'}`,
              borderRadius: 20, padding: '3px 9px', cursor: 'pointer',
              opacity: activeFilters.has(cat) ? 1 : 0.4, transition: 'all 0.15s',
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: info.color, display: 'inline-block' }} />
            <span style={{ fontSize: 9.5, fontWeight: 600, color: info.textHex }}>{info.label}</span>
          </button>
        ))}
        <button
          data-testid="btn-relayout"
          onClick={relayout}
          style={{
            marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5,
            background: 'transparent', border: '1px solid #C2C9D8',
            borderRadius: 20, padding: '3px 11px', cursor: 'pointer',
            color: '#5F6779', fontSize: 9.5, fontWeight: 600,
          }}
        >
          <RotateCcw size={10} />
          Re-layout
        </button>
      </div>

      {/* ── Main area: canvas + detail panel ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>

        {/* Canvas */}
        <div
          ref={wrapRef}
          style={{ flex: 1, overflow: 'hidden', position: 'relative', cursor: 'crosshair' }}
        >
          <canvas
            ref={canvasRef}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            style={{ display: 'block', touchAction: 'none' }}
          />
        </div>

        {/* Detail panel */}
        {selectedNode && (
          <div className="onto-detail-panel" style={{
            width: 260, flexShrink: 0, background: '#FFFFFF',
            borderLeft: '1px solid #E2E6EE', display: 'flex', flexDirection: 'column', overflow: 'hidden',
          }}>
            {/* Header */}
            <div style={{ padding: '11px 13px', borderBottom: '1px solid #E2E6EE', display: 'flex', alignItems: 'flex-start', gap: 8, background: '#F5F7FB' }}>
              <div style={{
                width: 11, height: 11, borderRadius: '50%', flexShrink: 0, marginTop: 2,
                background: selectedNode.color, boxShadow: `0 0 7px ${selectedNode.color}88`,
              }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: '#0B1437', flex: 1, lineHeight: 1.3 }}>{selectedNode.label}</span>
              <button
                data-testid="btn-close-detail"
                onClick={() => setSelectedNodeId(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#5F6779', padding: 2, flexShrink: 0 }}
              >
                <X size={13} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 11 }}>

              {/* Badges */}
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <span style={{
                  fontSize: 8.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
                  background: ONTO_CATS[selectedNode.ontoCat].bgHex,
                  border: `1px solid ${selectedNode.color}`, color: ONTO_CATS[selectedNode.ontoCat].textHex,
                  borderRadius: 10, padding: '2px 7px',
                }}>{ONTO_CATS[selectedNode.ontoCat].label}</span>
                {selectedNode.subcategory && (
                  <span style={{
                    fontSize: 8.5, fontWeight: 600, background: '#F5F7FB',
                    border: '1px solid #E2E6EE', color: '#5F6779', borderRadius: 10, padding: '2px 6px',
                  }}>{selectedNode.subcategory}</span>
                )}
                <span style={{
                  fontSize: 8.5, fontWeight: 600, background: '#E7F7F0',
                  border: '1px solid #0A7D5A', color: '#0A7D5A', borderRadius: 10, padding: '2px 6px',
                }}>Importance {selectedNode.importance}/10</span>
                {selectedNode.evidenceLevel && (() => {
                  const s = evidBadgeStyle(selectedNode.evidenceLevel);
                  return (
                    <span style={{
                      fontSize: 8.5, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase',
                      background: s.bg, border: `1px solid ${s.border}`, color: s.color,
                      borderRadius: 10, padding: '2px 7px',
                    }}>Evidence: {selectedNode.evidenceLevel}</span>
                  );
                })()}
              </div>

              {/* OWL attributes */}
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: '#0E45A0', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5 }}>
                  OWL Attributes
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {Object.entries(selectedNode.owlAttrs).map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                      <span className="font-mono" style={{
                        fontSize: 8.5, fontWeight: 700, color: '#0E45A0', flexShrink: 0,
                        background: 'rgba(14,69,160,0.08)',
                        borderRadius: 3, padding: '1px 4px', marginTop: 1,
                      }}>{k}</span>
                      <span style={{ fontSize: 9, color: '#5F6779', lineHeight: 1.5, wordBreak: 'break-word' }}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
                  Description
                </div>
                <p style={{ fontSize: 10.5, color: '#5F6779', lineHeight: 1.6, margin: 0 }}>{selectedNode.role}</p>
              </div>

              {/* Biological role */}
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
                  Biological Role / Motive
                </div>
                <p style={{ fontSize: 10.5, color: '#5F6779', lineHeight: 1.6, margin: 0 }}>{selectedNode.motives}</p>
              </div>

              {/* Relationships (clickable chips) */}
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5 }}>
                  Relationships ({connEdges.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {connEdges.map((edge, i) => {
                    const isSrc = edge.source === selectedNodeId;
                    const otherId = isSrc ? edge.target : edge.source;
                    return (
                      <button
                        key={i}
                        data-testid={`rel-chip-${i}`}
                        onClick={() => setSelectedNodeId(otherId)}
                        style={{
                          background: '#FFFFFF',
                          border: `1px solid ${edge.color}33`,
                          borderLeft: `3px solid ${edge.color}`,
                          borderRadius: 6, padding: '6px 8px',
                          cursor: 'pointer', textAlign: 'left',
                          transition: 'background 0.12s',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = edge.color + '10')}
                        onMouseLeave={e => (e.currentTarget.style.background = '#FFFFFF')}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                          <span style={{ fontSize: 8.5, fontWeight: 700, color: edge.color, textTransform: 'uppercase' }}>
                            {isSrc ? '→' : '←'} {edge.semanticLabel}
                          </span>
                          <span style={{ fontSize: 10, color: '#0B1437', fontWeight: 600 }}>{otherId}</span>
                        </div>
                        <p style={{ fontSize: 9, color: '#5F6779', margin: 0, lineHeight: 1.45 }}>{edge.description}</p>
                      </button>
                    );
                  })}
                  {connEdges.length === 0 && (
                    <p style={{ fontSize: 10, color: '#5F6779', margin: 0 }}>No visible connections.</p>
                  )}
                </div>
              </div>

            </div>
          </div>
        )}
      </div>

      {/* Bottom hint */}
      <div style={{
        padding: '6px 14px', borderTop: '1px solid #E2E6EE',
        background: '#F5F7FB', flexShrink: 0,
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
      }}>
        <span className="onto-hint-text" style={{ fontSize: 9.5, color: '#5F6779', fontStyle: 'italic', flex: 1, minWidth: 160 }}>
          Click any node to see OWL attributes, evidence level, and relationships. Drag nodes to reposition.
          {diseaseFocus ? ` · ${diseaseFocus}` : ''}
        </span>
        {graphResult.communities && graphResult.communities.length > 0 && (
          <span style={{ fontSize: 9.5, color: '#0E45A0', flexShrink: 0 }}>
            {graphResult.communities.length} communities
          </span>
        )}
        <span style={{ fontSize: 9.5, color: '#5F6779', flexShrink: 0 }}>
          {graphResult.nodes.length} nodes · {graphResult.edges.length} edges
        </span>
      </div>

      <style>{`
        /* OntologyGraph responsive overrides */
        @media (max-width: 768px) {
          .onto-detail-panel { width: 220px !important; }
          .onto-hint-text { display: none; }
        }
        @media (max-width: 480px) {
          .onto-detail-panel { width: 180px !important; }
        }
      `}</style>
    </div>
  );
}
