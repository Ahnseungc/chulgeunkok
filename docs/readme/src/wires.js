// 노드 사이 선을 그린다. edges: [from, to, { kind, label, via }]
// both: true 면 양방향 화살표
// kind: 'many'(1:N, 까마귀발) | 'one'(1:1, 점선) | 'arrow'(흐름 화살표) | 'push'(빨간 점선 화살표)
// via: [[x, y], ...] 스테이지 기준 꺾는 점 · elbowX/elbowY: 그 x(y)에서 한 번 꺾는 직각 연결
export const drawWires = (stage, edges) => {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('wires');
  svg.innerHTML = `
    <defs>
      <marker id="crow" viewBox="0 0 14 14" refX="13" refY="7" markerWidth="14" markerHeight="14" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1 7 L13 1 M1 7 L13 7 M1 7 L13 13" stroke="#a69e95" stroke-width="1.6" fill="none"/>
      </marker>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M0 0 L10 5 L0 10 z" fill="#8f877e"/>
      </marker>
      <marker id="arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M10 0 L0 5 L10 10 z" fill="#8f877e"/>
      </marker>
      <marker id="arrow-kok" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M0 0 L10 5 L0 10 z" fill="#f04a33"/>
      </marker>
    </defs>`;
  stage.prepend(svg);
  const base = stage.getBoundingClientRect();

  const box = (id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
  };
  const center = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  // 중심에서 p 방향으로 나가는 선이 상자 테두리와 만나는 점
  const edgePoint = (b, toward) => {
    const [cx, cy] = center(b);
    const dx = toward[0] - cx;
    const dy = toward[1] - cy;
    const t = Math.min(Math.abs((b.w / 2) / (dx || 1e-9)), Math.abs((b.h / 2) / (dy || 1e-9)));
    return [cx + dx * t, cy + dy * t];
  };

  const STYLE = {
    many: { stroke: '#b8b0a6', dash: '', marker: 'crow', width: 1.6 },
    one: { stroke: '#b8b0a6', dash: '5 5', marker: '', width: 1.6 },
    arrow: { stroke: '#8f877e', dash: '', marker: 'arrow', width: 1.8 },
    push: { stroke: '#f04a33', dash: '6 5', marker: 'arrow-kok', width: 1.8 },
  };

  edges.forEach(([from, to, opt = {}]) => {
    const a = box(from);
    const b = box(to);
    // elbowX: 출발·도착 중심 높이에서 수평으로 나가 x 에서 꺾는다
    const via = opt.elbowX !== undefined
      ? [[opt.elbowX, center(a)[1]], [opt.elbowX, center(b)[1]]]
      : opt.elbowY !== undefined
        ? [[center(a)[0], opt.elbowY], [center(b)[0], opt.elbowY]]
        : (opt.via ?? []);
    const start = edgePoint(a, via[0] ?? center(b));
    const end = edgePoint(b, via.at(-1) ?? center(a));
    const pts = [start, ...via, end];
    const s = STYLE[opt.kind ?? 'many'];
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' '));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', s.stroke);
    path.setAttribute('stroke-width', s.width);
    if (s.dash) path.setAttribute('stroke-dasharray', s.dash);
    if (s.marker) path.setAttribute('marker-end', `url(#${s.marker})`);
    if (s.marker && opt.both) path.setAttribute('marker-start', `url(#${s.marker}-start)`);
    svg.append(path);

    if (opt.label) {
      const mid = opt.labelAt ?? (pts.length > 2 ? pts[1] : [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]);
      const el = document.createElement('div');
      el.className = 'wire-label';
      el.textContent = opt.label;
      el.style.left = `${mid[0]}px`;
      el.style.top = `${mid[1]}px`;
      stage.append(el);
    }
  });
};
