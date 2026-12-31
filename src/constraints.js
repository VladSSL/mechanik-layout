// Plan coordinates in mm. The origin is the front-left corner of the slab.
// stepX,stepY mark the re-entrant corner. Each gate's x is its centre.
export const shell = {
  width: 51000, depth: 13000, stepX: 2984, stepY: 8806,
  gates: [
    {x: 1790,  w: 1628, label: 'Вход'},
    {x: 17335, w: 4503, label: 'Ворота 1'},
    {x: 41315, w: 4503, label: 'Ворота 2'}
  ],
  column: {x: 27019, y: 6815, w: 530, d: 650}
};

// Only a positive area of overlap is a conflict. This tolerance handles
// trigonometric round-off at a shared edge, not a safety clearance.
const EPS = 1e-7;
function rect({x,y,w,d,a=0}) {
  const r = (a % 360) * Math.PI / 180;
  const c = Math.abs(Math.cos(r)) < 1e-14 ? 0 : Math.cos(r);
  const s = Math.abs(Math.sin(r)) < 1e-14 ? 0 : Math.sin(r);
  const u = w / 2, v = d / 2;
  const ex = Math.abs(c)*u + Math.abs(s)*v;
  const ey = Math.abs(s)*u + Math.abs(c)*v;
  return {x,y,c,s,u,v,ex,ey};
}

function vertices({x,y,c,s,u,v}) {
  const ax = c*u, ay = s*u, bx = -s*v, by = c*v;
  return [[x-ax-bx,y-ay-by], [x+ax-bx,y+ay-by],
          [x+ax+bx,y+ay+by], [x-ax+bx,y-ay+by]];
}

// Local front-left, front-right, rear-right, rear-left, CCW in world XY.
export function corners(item) {
  return vertices(rect(item));
}

function overlaps(p,q) {
  const dx = q.x - p.x, dy = q.y - p.y;
  if (Math.abs(dx) >= p.ex + q.ex - EPS || Math.abs(dy) >= p.ey + q.ey - EPS)
    return false;
  // Separating-axis test on the two pairs of local axes.
  const c = Math.abs(p.c*q.c + p.s*q.s);
  const s = Math.abs(p.c*q.s - p.s*q.c);
  return Math.abs(p.c*dx + p.s*dy) < p.u + c*q.u + s*q.v - EPS &&
         Math.abs(p.c*dy - p.s*dx) < p.v + s*q.u + c*q.v - EPS &&
         Math.abs(q.c*dx + q.s*dy) < q.u + c*p.u + s*p.v - EPS &&
         Math.abs(q.c*dy - q.s*dx) < q.v + s*p.u + c*p.v - EPS;
}

function vertexDistance(p,q) {
  let best = Infinity;
  for (const [x,y] of vertices(p)) {
    const dx = x-q.x, dy = y-q.y;
    const u = Math.max(0, Math.abs(q.c*dx + q.s*dy) - q.u);
    const v = Math.max(0, Math.abs(q.c*dy - q.s*dx) - q.v);
    best = Math.min(best, u*u+v*v);
  }
  return best;
}

// A closest pair of points on disjoint rectangles includes a vertex.
// Check both directions, since the other point may lie inside a long edge.
export function distance(a,b) {
  const p = rect(a), q = rect(b);
  if (overlaps(p,q)) return 0;
  const d = Math.sqrt(Math.min(vertexDistance(p,q), vertexDistance(q,p)));
  return d < EPS ? 0 : d;
}

function bounds(left,bottom,right,top) {
  return rect({x:(left+right)/2, y:(bottom+top)/2, w:right-left, d:top-bottom});
}

const {width,depth,stepX,stepY} = shell;
const notch = bounds(0,stepY,stepX,depth);
const column = rect(shell.column);

// Inner faces of the model's walls, skirtings, wall returns and column feet.
// The thin wall below the notch is distinct from the cut-out in the slab.
const walls = [
  bounds(0,0,144,stepY),
  bounds(0,stepY-105,stepX,stepY),
  bounds(stepX,stepY,stepX+144,depth),
  bounds(width-124,0,width,depth),
  bounds(stepX,depth-149,width,depth),
  bounds(0,4019,378,4569)
];
for (const x of [3114,9468,15310,21151,26992,32834,38675,44516,50840])
  walls.push(bounds(x-172.5,12680,x+172.5,depth));

const entries = [];
let start = 0;
for (const {x,w,label} of shell.gates) {
  const left = x - w/2, right = x + w/2;
  walls.push(bounds(start,0,left,125));
  for (const edge of [left,right]) walls.push(bounds(edge-75,0,edge+75,140));
  // The marked apron extends 0.95 m into the hall. Use the same depth
  // at the pedestrian entrance. This is only a layout aid.
  entries.push({area:bounds(left,0,right,950),label});
  start = right;
}
walls.push(bounds(start,0,width,125));

function objectRef(item) {
  const code = /^E?(\d+(?:\.\d+)?)$/i.exec(item.id);
  return code ? '№ ' + code[1].padStart(2,'0') : item.label || item.name || item.id;
}

// Check the full local bounding rectangles, not the detailed 3D meshes.
// Every movable item is on the same floor, so h does not affect the test.
export function check(items) {
  const warnings = new Map();
  const placed = [];
  function warn(id,message) {
    if (!warnings.has(id)) warnings.set(id,[]);
    warnings.get(id).push(message);
  }
  for (const item of items) {
    const {id} = item;
    const p = rect(item);
    if (p.x-p.ex < -EPS || p.x+p.ex > width+EPS ||
        p.y-p.ey < -EPS || p.y+p.ey > depth+EPS || overlaps(p,notch)) {
      warn(id,'За контуром цеха');
    } else if (walls.some(wall => overlaps(p,wall))) {
      warn(id,'Стена цеха');
    }
    if (overlaps(p,column)) warn(id,'Колонна');
    for (const {area,label} of entries) if (overlaps(p,area)) warn(id,label);
    for (const other of placed) {
      if (!overlaps(p,other.rect)) continue;
      warn(id,'Пересечение с ' + objectRef(other.item));
      warn(other.item.id,'Пересечение с ' + objectRef(item));
    }
    placed.push({item,rect:p});
  }
  return warnings;
}
