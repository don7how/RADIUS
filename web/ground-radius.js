// Coordinates in the image are normalized to the original media, excluding letterboxing.
const GroundRadius = (() => {
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

  function project(matrix, x, y) {
    const [a,b,c,d,e,f,g,h,i] = matrix;
    const z = g * x + h * y + i;
    if (Math.abs(z) < 1e-10) return null;
    return [(a*x + b*y + c) / z, (d*x + e*y + f) / z];
  }

  function calibrate(points, width, depth) {
    if (![width, depth].every(v => Number.isFinite(v) && v > 0)) throw Error('请输入两条边的实测长度（米）。');
    if (points.length !== 4 || !points.flat().every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw Error('请选择画面内的四个地面角点。');
    const turns = points.map((p, i) => cross(sub(points[(i+1)%4], p), sub(points[(i+2)%4], points[(i+1)%4])));
    if (!turns.every(v => v > 0.0001) && !turns.every(v => v < -0.0001)) {
      throw Error('角点交叉或过于接近，请沿矩形边缘依次取点。');
    }
    // Project a unit square to the selected quadrilateral, then invert for measurement.
    const [p,q,r,s] = points;
    const u = sub(q,r), v = sub(s,r), k = sub(sub(p,q), sub(s,r));
    const g = cross(k,v) / cross(u,v), h = cross(u,k) / cross(u,v);
    const a = q[0]*(1+g)-p[0], b = s[0]*(1+h)-p[0], c = p[0];
    const d = q[1]*(1+g)-p[1], e = s[1]*(1+h)-p[1], f = p[1];
    const forward = [a,b,c,d,e,f,g,h,1];
    const inverse = [e-f*h,c*h-b,b*f-c*e, f*g-d,a-c*g,c*d-a*f, d*h-e*g,b*g-a*h,a*e-b*d];
    return {
      method: 'manual', points, width, depth, boundary: [[0,0], [width,0], [width,depth], [0,depth]],
      toImage(x,y) { return project(forward, x/width, y/depth); },
      toGround(x,y) {
        const uv = project(inverse,x,y);
        if (!uv || uv.some(n => n < -1e-8 || n > 1+1e-8)) return null;
        return [uv[0]*width, uv[1]*depth];
      }
    };
  }

  // Clip a convex polygon against one signed half-plane.
  function clip(vertices, signedDistance) {
    const clipped = [];
    vertices.forEach((p,i) => {
      const q = vertices[(i+1)%vertices.length];
      const a = signedDistance(p), b = signedDistance(q);
      if (a >= 0) clipped.push(p);
      if ((a >= 0) !== (b >= 0)) {
        const t = a/(a-b);
        clipped.push([p[0]+t*(q[0]-p[0]), p[1]+t*(q[1]-p[1])]);
      }
    });
    return clipped;
  }

  function perspective(camera, height) {
    if (!Number.isFinite(height) || height <= 0) throw Error('请填写镜头离地实测高度。');
    const {fx, fy, cx, cy, up, gravity_error_deg} = camera;
    if (!Array.isArray(up) || up.length!==3 || ![...up,fx,fy,cx,cy,gravity_error_deg].every(Number.isFinite) ||
        fx<=0 || fy<=0 || Math.abs(Math.hypot(...up)-1)>.01) throw Error('无效的相机透视参数。');
    const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const cross3 = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const unit = a => a.map(v=>v/Math.hypot(...a));
    const n = unit(up);
    const rightHint = Math.abs(n[0])<.95 ? [1,0,0] : [0,0,1];
    const right = unit(rightHint.map((v,i)=>v-dot(rightHint,n)*n[i]));
    const forward = cross3(n,right);
    const ray = (u,v) => [(u-cx)/fx, (v-cy)/fy, 1];
    const frame = [[0,0],[1,0],[1,1],[0,1]];
    // Exclude grazing rays near the horizon; the angular margin grows with uncertainty.
    const margin = Math.sin(Math.max(6,3*gravity_error_deg)*Math.PI/180) *
                   Math.max(...frame.map(p=>Math.hypot(...ray(...p))));
    const depth = p => -dot(n,ray(...p));
    function pointOnGround(u,v) {
      const r = ray(u,v), t = height / -dot(n,r);
      return [t*dot(right,r), t*dot(forward,r)];
    }
    const visible = clip(frame, p=>depth(p)-margin);
    if (visible.length<3 || Math.abs(visible.reduce((sum,p,i)=>sum+cross(p,visible[(i+1)%visible.length]),0))<.02) {
      throw Error('画面内可测地面太少，请调整取景或使用四点标定。');
    }
    return {
      method:'auto', camera, height, boundary:visible.map(p=>pointOnGround(...p)),
      toGround(u,v) {
        if (![u,v].every(k=>Number.isFinite(k) && k>=-1e-8 && k<=1+1e-8) || depth([u,v])<margin-1e-8) return null;
        return pointOnGround(u,v);
      },
      toImage(x,y) {
        const p = right.map((v,i)=>v*x+forward[i]*y-height*n[i]);
        return p[2]>1e-8 ? [cx+fx*p[0]/p[2],cy+fy*p[1]/p[2]] : null;
      }
    };
  }

  function zone(plane, center, radius) {
    let vertices = Array.from({length:128}, (_,i)=>{
      const angle=i*Math.PI/64;
      return [center[0]+radius*Math.cos(angle), center[1]+radius*Math.sin(angle)];
    });
    const bounds=plane.boundary;
    const orientation=Math.sign(bounds.reduce((a,p,i)=>a+cross(p,bounds[(i+1)%bounds.length]),0));
    for (const [i,p] of bounds.entries()) {
      const edge=sub(bounds[(i+1)%bounds.length],p);
      vertices=clip(vertices, v=>orientation*cross(edge,sub(v,p)));
    }
    return vertices.map(p=>plane.toImage(...p)).filter(Boolean);
  }

  function evaluate(detections, size, plane, radius) {
    const people = [], equipment = [];
    detections.forEach((d, index) => {
      const person = d.classId === 6 || d.classId === 7;
      if (!person && ![1,2,3,4,5,8,9].includes(d.classId)) return;
      const anchor = [(d.x1+d.x2)/(2*size.width), d.y2/size.height];
      // Cropping the bottom hides contact. Side cropping displaces the horizontal centre.
      const complete = d.y2 < size.height-1 && d.x1 > 1 && d.x2 < size.width-1;
      const ground = plane && complete ? plane.toGround(...anchor) : null;
      (person ? people : equipment).push({ index, anchor, ground, inside:false, nearest:null });
    });
    const pairs = [];
    for (const p of people) {
      for (const m of equipment) {
        if (!p.ground || !m.ground) continue;
        const distance = Math.hypot(p.ground[0]-m.ground[0], p.ground[1]-m.ground[1]);
        const inside = distance <= radius + 1e-8;
        pairs.push({ person:p.index, equipment:m.index, distance, inside });
        if (p.nearest === null || distance < p.nearest) p.nearest = distance;
        if (inside) p.inside = m.inside = true;
      }
    }
    return { people, equipment, pairs, incomplete: people.length*equipment.length > pairs.length };
  }
  return {calibrate, perspective, evaluate, zone};
})();
