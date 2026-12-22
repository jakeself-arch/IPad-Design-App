// Tests the wall logic inside index.html. Run: node --test pencil-test/test/logic.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = html.match(/<script id="wall-logic">([\s\S]*?)<\/script>/)[1];
const W = new Function(code + '\nreturn Walls;')();

const T = 7.53125; // full thickness of the 2x6 fiber cement wall
const tol = { node: 8, face: 5, align: 4 };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || ''} ${a} should be ${b}`);
const at = (p, x, y) => { near(p.x, x, 'x'); near(p.y, y, 'y'); };
const draw = (m, x1, y1, x2, y2, step = 6) =>
  W.addWall(m, W.stroke(m, W.startAt(m, { x: x1, y: y1 }, tol), { x: x2, y: y2 }, tol, step));
const last = m => m.walls[m.walls.length - 1];
const ends = (m, w) => [m.nodes[w.a], m.nodes[w.b]];
// 20' x 12' house drawn clockwise with a slightly shaky hand
const house = () => {
  let m = draw(W.empty(), 0, 0, 241, 5);
  m = draw(m, 238, 2, 243, 145);
  m = draw(m, 241, 143, 2, 147);
  return draw(m, 1, 143, 3, 4);
};

test('reads feet and inches in the ways people write them', () => {
  const cases = { "12'6": 150, "12'-6\"": 150, '12 6': 150, '12-6': 150, '12': 144, '12.5': 150, '12ft 6in': 150,
    '12’ 6 1/2”': 150.5, '6"': 6, '7 1/2"': 7.5, "0'-7 1/2\"": 7.5, "12' 1/2\"": 144.5, '12′6″': 150 };
  for (const [text, inches] of Object.entries(cases)) assert.equal(W.parseLength(text), inches, text);
});
test('refuses text that is not a usable length', () => {
  for (const t of ['', 'abc', '0', '-5', "12'6'7", '1/0"', '99999']) assert.equal(W.parseLength(t), null, t);
});
test('writes lengths in feet, inches and sixteenths', () => {
  assert.equal(W.formatLength(150), "12'-6\"");
  assert.equal(W.formatLength(150.5), "12'-6 1/2\"");
  assert.equal(W.formatLength(143.99), "12'-0\"");
  assert.equal(W.formatLength(7.52), "0'-7 1/2\"");
});
test('the sample wall is 7 17/32 inches thick', () => near(W.thickness(), T));

test('a nearly level stroke becomes a square wall with a clean length', () => {
  const m = draw(W.empty(), 0, 0, 121, 8);
  at(ends(m, last(m))[1], 120, 0);
});
test('a clearly angled stroke keeps its angle', () => {
  const [, b] = ends(...(m => [m, last(m)])(draw(W.empty(), 0, 0, 100, 100)));
  near(b.x, b.y); near(Math.hypot(b.x, b.y), 144);
});
test('a stroke squares up to an angled wall it starts from', () => {
  let m = draw(W.empty(), 0, 0, 100, 60);
  const p = ends(m, last(m))[1];
  m = draw(m, p.x, p.y, p.x - 62, p.y + 98);
  const [a, b] = ends(m, last(m));
  near((b.x - a.x) * p.x + (b.y - a.y) * p.y, 0, 'dot');
});
const angleOf = (m, w) => { const [a, b] = ends(m, w); return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; };
const aim = (deg, r = 200) => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];
test('strokes snap to the nearest 15 degrees all the way around', () => {
  for (let deg = -172; deg < 180; deg += 7) {
    const m = draw(W.empty(), 0, 0, ...aim(deg)), got = angleOf(m, last(m));
    near(Math.cos((got - Math.round(deg / 15) * 15) * Math.PI / 180), 1, `${deg} gave ${got}`);
  }
});
test('from a wall at an odd angle, square to it wins and 15 degree steps still work', () => {
  const m = W.empty();
  const [x, y] = aim(37);
  m.nodes = { n1: { x: 0, y: 0 }, n2: { x, y } };
  m.walls = [{ id: 'w1', a: 'n1', b: 'n2', side: 1 }];
  const from = deg => { const [dx, dy] = aim(deg); const n = draw(m, x, y, x + dx, y + dy); return angleOf(n, last(n)); };
  near(from(124), 127); near(from(77), 75); near(from(3), 0);
});
test('joining two existing ends keeps the true angle', () => {
  let m = draw(W.empty(), 0, 0, 240, 0);
  m = draw(m, 0, 0, 0, 180);
  m = draw(m, 0, 180, 240, 0);
  near(angleOf(m, last(m)), Math.atan2(-180, 240) * 180 / Math.PI);
});
test('an angled wall can stop level with an earlier corner', () => {
  let m = draw(W.empty(), 0, 0, 0, 100, 1);
  m = draw(m, 200, 0, 102, 97, 1); // 45 degrees, down to about the same height
  near(ends(m, last(m))[1].y, 100);
});
test('a tiny stroke draws nothing', () => {
  assert.equal(W.stroke(W.empty(), W.startAt(W.empty(), { x: 0, y: 0 }, tol), { x: 1, y: 1 }, tol, 6), null);
});
test('a stroke over an existing wall end to end draws nothing', () => {
  const m = draw(W.empty(), 0, 0, 120, 0);
  assert.equal(W.stroke(m, W.startAt(m, { x: 0, y: 0 }, tol), { x: 120, y: 0 }, tol, 6), null);
});

test('four shaky strokes close into one square loop', () => {
  const m = house();
  assert.equal(m.walls.length, 4);
  assert.equal(Object.keys(m.nodes).length, 4);
  const pts = Object.values(m.nodes).map(p => `${Math.round(p.x)},${Math.round(p.y)}`).sort();
  assert.deepEqual(pts, ['0,0', '0,144', '240,0', '240,144']);
});
test('drawing clockwise puts the outside on the outside of every wall', () => {
  const m = house();
  for (const w of m.walls) {
    const s = W.shape(m, w), mid = { x: (s.a(T).x + s.b(T).x) / 2, y: (s.a(T).y + s.b(T).y) / 2 };
    assert.ok(mid.x > 0 && mid.x < 240 && mid.y > 0 && mid.y < 144);
  }
});
test('every layer meets at the corners', () => {
  const m = house(), [w1, w2] = m.walls;
  for (const t of [0, 0.3125, 1.5, T]) {
    const p = W.shape(m, w1).b(t), q = W.shape(m, w2).a(t);
    at(p, 240 - t, t); at(q, p.x, p.y);
  }
});
test('a wall drawn toward an existing end keeps the same outside', () => {
  let m = draw(W.empty(), 0, 0, 120, 0);
  m = draw(m, 120, 96, 121, 2); // drawn up, into the end
  at(W.shape(m, last(m)).a(T), 120 - T, 96);
});
test('a free start slides so the wall stays square to the end it snaps to', () => {
  let m = draw(W.empty(), 0, 0, 120, 0);
  m = draw(m, 125, 96, 120, 2);
  near(ends(m, last(m))[0].x, 120);
});
test('ends line up with earlier corners and say which one', () => {
  let m = draw(W.empty(), 0, 0, 241, 0, 1);
  m = draw(m, 241, 0, 241, 120);
  const s = W.stroke(m, W.startAt(m, { x: 241, y: 120 }, tol), { x: 3, y: 121 }, tol, 6);
  near(s.b.x, 0); assert.equal(s.guides.length, 1); at(s.guides[0], 0, 0);
});
test('hovering near the inside of a wall end still finds that end', () => {
  const m = draw(W.empty(), 0, 0, 120, 0);
  const s = W.startAt(m, { x: 121, y: 7 }, { node: 2, face: 1, align: 1 });
  assert.equal(s.node, last(m).b);
});

test('a partition stops at the inside faces of both walls', () => {
  let m = house();
  m = draw(m, 238, 72, 4, 75);
  const w = last(m), [a, b] = ends(m, w);
  near(a.x, 240 - T); near(b.x, T); near(a.y, b.y);
  assert.equal(a.on.wall, m.walls[1].id); assert.equal(b.on.wall, m.walls[3].id);
  near(W.shape(m, w).a(T).x, 240 - T);
});
test('a wall drawn outward from a house starts on the outside face', () => {
  const m = draw(house(), 238, 72, 330, 74);
  near(ends(m, last(m))[0].x, 240);
});
test('an angled partition is trimmed flat against the wall it meets', () => {
  let m = draw(W.empty(), 0, 0, 240, 0);
  m = draw(m, 120, 5, 180, 80);
  const s = W.shape(m, last(m));
  near(s.a(0).y, T); near(s.a(T).y, T);
});

test('setting a length on a house stretches it and keeps it square and closed', () => {
  const m = W.setLength(house(), house().walls[0].id, 300);
  const pts = Object.values(m.nodes).map(p => `${Math.round(p.x)},${Math.round(p.y)}`).sort();
  assert.deepEqual(pts, ['0,0', '0,144', '300,0', '300,144']);
});
test('setting a length moves the free end', () => {
  let m = draw(W.empty(), 0, 0, 120, 0);
  m = draw(m, 120, 0, 120, 96);
  m = W.setLength(m, m.walls[0].id, 100);
  at(m.nodes[m.walls[0].b], 120, 0); at(m.nodes[m.walls[0].a], 20, 0);
});
test('partitions follow when the wall they touch moves', () => {
  let m = draw(house(), 238, 72, 4, 75);
  m = W.setLength(m, m.walls[0].id, 300);
  const [a, b] = ends(m, last(m));
  near(a.x, 300 - T); near(b.x, T);
});
test('setting a partition length moves the wall it touches', () => {
  let m = draw(house(), 238, 72, 4, 75);
  m = W.setLength(m, last(m).id, 200);
  near(W.lengthOf(m, last(m)), 200);
  assert.equal(new Set(m.walls.slice(0, 4).map(w => Math.round(W.lengthOf(m, w)))).size, 2);
});
test('a triangle still takes an exact length', () => {
  let m = draw(W.empty(), 0, 0, 240, 0);
  m = draw(m, 240, 0, 120, 208); m = draw(m, 120, 208, 0, 0);
  assert.equal(Object.keys(m.nodes).length, 3);
  m = W.setLength(m, m.walls[0].id, 260);
  near(W.lengthOf(m, m.walls[0]), 260);
});
test('edits never change the model they were given', () => {
  const m = house(), before = JSON.stringify(m);
  W.setLength(m, m.walls[0].id, 300); W.flip(m, m.walls[0].id); draw(m, 238, 72, 4, 75);
  assert.equal(JSON.stringify(m), before);
});

test('flip turns the whole loop and leaves corners and lengths alone', () => {
  const m = house(), f = W.flip(m, m.walls[2].id);
  assert.deepEqual(f.walls.map(w => w.side), m.walls.map(w => -w.side));
  assert.deepEqual(f.nodes, m.nodes);
});
test('flip keeps partitions on the same side of the wall', () => {
  let m = draw(house(), 238, 72, 4, 75);
  m = W.flip(m, m.walls[0].id);
  const [a, b] = ends(m, last(m));
  near(a.x, 240); near(b.x, 0);
});
test('joining two chains drawn in opposite directions gives one outside', () => {
  let m = draw(W.empty(), 0, 0, 240, 0);
  m = draw(m, 0, 144, 240, 144); // left to right, so its outside faces in
  m = draw(m, 240, 0, 240, 144);
  at(W.shape(m, m.walls[1]).b(T), 240 - T, 144 - T);
});
test('a third wall at a corner leaves the first two joined', () => {
  const m = draw(house(), 240, 0, 340, 0);
  at(W.shape(m, m.walls[0]).b(T), 240 - T, T);
});
test('saved drawings are checked before loading', () => {
  const m = house();
  assert.deepEqual(W.load(JSON.stringify(m)), m);
  for (const bad of ['', '{', 'null', '{"version":99}', '{"version":1,"nodes":{},"walls":[{"id":"w1","a":"n1","b":"n2","side":1}]}'])
    assert.equal(W.load(bad), null, bad);
});
