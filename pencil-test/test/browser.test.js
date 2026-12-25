// Drives the real page with simulated Pencil and finger input in Chromium.
// Run: node --test pencil-test/test/browser.test.js   (needs Playwright)
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

let browser, page, cdp, errors;
before(async () => { browser = await chromium.launch(); });
after(() => browser.close());
beforeEach(async () => {
  const context = await browser.newContext({ viewport: { width: 1376, height: 1032 }, hasTouch: true });
  page = await context.newPage();
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  cdp = await context.newCDPSession(page);
});
afterEach(async () => { await page.context().close(); assert.deepEqual(errors, []); });

const mouse = (type, x, y, down, pointerType = 'pen') => cdp.send('Input.dispatchMouseEvent',
  { type, x, y, pointerType, button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: 1 });
const down = (x, y) => mouse('mousePressed', x, y, true);
const move = (x, y) => mouse('mouseMoved', x, y, true);
const up = (x, y) => mouse('mouseReleased', x, y, false);
const hover = (x, y) => mouse('mouseMoved', x, y, false);
async function pen(x1, y1, x2, y2) {
  await down(x1, y1);
  for (let i = 1; i <= 8; i++) await move(x1 + (x2 - x1) * i / 8, y1 + (y2 - y1) * i / 8);
  await up(x2, y2);
}
const penTap = async (x, y) => { await down(x, y); await up(x, y); };
const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent',
  { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
const twoFingerTap = async () => { await page.waitForTimeout(300); await touch('touchStart', [500, 800], [600, 800]); await touch('touchEnd'); };
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('pencil-wall-test')));
const walls = async () => (await saved())?.drawing.walls.length ?? 0;
const width = async i => page.evaluate(i => {
  const { drawing } = JSON.parse(localStorage.getItem('pencil-wall-test'));
  return Walls.lengthOf(drawing, drawing.walls[i]);
}, i);
const picture = () => page.evaluate(() => document.querySelector('canvas').toDataURL());
const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

test('a Pencil stroke draws a wall', async () => {
  await pen(300, 300, 900, 306);
  assert.equal(await walls(), 1); assert.equal(await width(0), 240);
});
test('nothing is added until the Pencil lifts', async () => {
  await pen(300, 300, 900, 300);
  await down(900, 300); await move(900, 600);
  assert.equal(await walls(), 1);
  await up(900, 600);
  assert.equal(await walls(), 2);
});
test('a Pencil drag that starts on a wall draws a new wall', async () => {
  await pen(300, 300, 900, 300);
  await pen(600, 310, 602, 600);
  assert.equal(await walls(), 2);
});
test('one finger pans and never draws', async () => {
  await pen(300, 300, 900, 300);
  const v = (await saved()).view;
  await page.waitForTimeout(200); // touches right after a stroke count as a palm
  await touch('touchStart', [500, 500]); await touch('touchMove', [560, 540]); await touch('touchEnd');
  const s = await saved();
  assert.equal(s.drawing.walls.length, 1);
  assert.deepEqual([s.view.x - v.x, s.view.y - v.y, s.view.k], [60, 40, v.k]);
});
test('two fingers zoom around the point between them', async () => {
  await pen(300, 300, 900, 300);
  const v = (await saved()).view;
  await page.waitForTimeout(200); // touches right after a stroke count as a palm
  await touch('touchStart', [400, 500], [600, 500]); await touch('touchMove', [300, 500], [700, 500]); await touch('touchEnd');
  const z = (await saved()).view;
  assert.ok(Math.abs(z.k / v.k - 2) < 1e-6);
  assert.ok(Math.abs((500 - v.x) / v.k - (500 - z.x) / z.k) < 1e-6);
});
test('a two-finger tap undoes one step and leaves the view alone', async () => {
  await pen(300, 300, 900, 300); await pen(900, 300, 900, 600);
  const v = (await saved()).view;
  await twoFingerTap();
  assert.equal(await walls(), 1); assert.deepEqual((await saved()).view, v);
});
test('a palm that lands before or during a stroke changes nothing', async () => {
  await pen(300, 300, 900, 300);
  const v = (await saved()).view;
  await page.waitForTimeout(200); // touches right after a stroke count as a palm
  await touch('touchStart', [700, 800]); await touch('touchMove', [720, 815]);
  await down(900, 300); await move(900, 450);
  await touch('touchMove', [740, 840]);
  await move(900, 600); await up(900, 600);
  await touch('touchEnd');
  assert.equal(await walls(), 2); assert.deepEqual((await saved()).view, v);
});
test('hover shows a preview, adds nothing, and clears when the Pencil leaves', async () => {
  await pen(300, 300, 900, 300);
  await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'pen' })));
  await frame(); const blank = await picture();
  await hover(890, 305); await frame();
  assert.notEqual(await picture(), blank); assert.equal(await walls(), 1);
  await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'pen' })));
  await frame(); assert.equal(await picture(), blank);
});
test('a stroke the iPad interrupts is dropped', async () => {
  await down(300, 300); await move(700, 300);
  await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointercancel', { pointerType: 'pen' })));
  await up(700, 300);
  assert.equal(await walls(), 0);
});
test('tapping a length opens it, and a typed length is exact', async () => {
  await pen(300, 300, 900, 300);
  await penTap(600, 282);
  await page.fill('#length', "18' 4 1/2"); await page.keyboard.press('Enter');
  assert.equal(await width(0), 220.5);
  assert.equal(await page.isVisible('#editor'), false);
  await twoFingerTap(); assert.equal(await width(0), 240);
});
test('a finger can tap a length too', async () => {
  await pen(300, 300, 900, 300); await page.waitForTimeout(300);
  await touch('touchStart', [600, 282]); await touch('touchEnd');
  assert.equal(await page.isVisible('#editor'), true);
});
test('a length it cannot read stays open with a hint', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 305);
  await page.fill('#length', 'long'); await page.keyboard.press('Enter');
  assert.equal(await page.isVisible('#editor'), true); assert.equal(await width(0), 240);
  assert.match(await page.textContent('#reading'), /12' 6/);
});
test('flip turns the wall over as one undo step', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 305);
  await page.click('#flip'); assert.equal((await saved()).drawing.walls[0].side, -1);
  await twoFingerTap(); assert.equal((await saved()).drawing.walls[0].side, 1);
});
test('clear empties the page and can be undone', async () => {
  await pen(300, 300, 900, 300);
  await page.click('#clear'); assert.equal(await walls(), 0);
  await twoFingerTap(); assert.equal(await walls(), 1);
});
test('the drawing survives a reload', async () => {
  await pen(300, 300, 900, 300); await page.reload();
  await pen(900, 300, 900, 600); assert.equal(await walls(), 2);
});
test('a mouse can stand in for the Pencil', async () => {
  await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(600, 300, { steps: 5 }); await page.mouse.up();
  assert.equal(await walls(), 1);
  await page.keyboard.press('Control+z'); assert.equal(await walls(), 0);
});
test('a length moves aside when another wall meets that spot', async () => {
  await pen(300, 300, 900, 300);
  await pen(600, 296, 600, 100);
  await penTap(450, 282);
  assert.equal(await page.isVisible('#editor'), true);
  assert.equal(await page.inputValue('#length'), "20'-0\"");
});
test('a stroke that stops a little short of a wall still reaches it', async () => {
  await pen(300, 300, 900, 300);
  await pen(600, 600, 602, 332); // inside face is at about 319
  const { drawing } = await saved();
  assert.equal(drawing.nodes[drawing.walls[1].b].on?.wall, 'w1');
});

// Apple's Human Interface Guidelines: 44 point targets, popovers that save, point and stay clear.
const box = id => page.evaluate(async id => { await Promise.all(document.getAnimations().map(a => a.finished)); const { left, top, right, bottom, width, height } = document.querySelector(id).getBoundingClientRect(); return { left, top, right, bottom, width, height }; }, id);
test('every control is at least 44 points each way', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 305);
  for (const id of ['#clear', '#length', '#erase', '#set', '#flip']) {
    const b = await box(id);
    assert.ok(b.width >= 44 && b.height >= 44, `${id} is ${b.width} x ${b.height}`);
  }
});
test('tapping away saves the length you typed, as one undo step', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 282);
  await page.fill('#length', '18'); await penTap(1200, 900);
  assert.equal(await page.isVisible('#editor'), false); assert.equal(await width(0), 216);
  await twoFingerTap(); assert.equal(await width(0), 240);
});
test('tapping away from a length it cannot read leaves the wall alone', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 282);
  await page.fill('#length', 'long'); await penTap(1200, 900);
  assert.equal(await page.isVisible('#editor'), false); assert.equal(await width(0), 240);
});
test('Escape closes without saving', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 282);
  await page.fill('#length', '18'); await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#editor'), false); assert.equal(await width(0), 240);
});
test('a two-finger tap while typing discards the text and undoes the last step', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 282);
  await page.fill('#length', '18'); await twoFingerTap();
  assert.equal(await walls(), 0);
});
test('the erase button empties the field and keeps it ready for typing', async () => {
  await pen(300, 300, 900, 300); await penTap(600, 305);
  await page.click('#erase');
  assert.equal(await page.inputValue('#length'), '');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'length');
  assert.equal(await page.isVisible('#erase'), false);
});
test('the length panel sits beside the wall and never on it', async () => {
  await pen(300, 100, 900, 100); await penTap(600, 105);
  const below = await box('#editor');
  assert.ok(below.top > 119, `top ${below.top}`);
  await page.keyboard.press('Escape');
  await pen(900, 100, 900, 500); await penTap(895, 300);
  const beside = await box('#editor');
  assert.ok(beside.right < 881 || beside.left > 900, `${beside.left} to ${beside.right}`);
});
test('the length panel stays on screen in a narrow window', async () => {
  await page.setViewportSize({ width: 375, height: 700 }); await frame();
  await pen(40, 300, 330, 300); await penTap(300, 305);
  const b = await box('#editor');
  assert.ok(b.left >= 0 && b.right <= 375 && b.top >= 0 && b.bottom <= 700);
});
test('Clear is off while the page is empty', async () => {
  assert.equal(await page.isDisabled('#clear'), true);
  await pen(300, 300, 900, 300); await frame();
  assert.equal(await page.isDisabled('#clear'), false);
});
test('the length panel stays off a slanted wall when space is tight', async () => {
  await page.setViewportSize({ width: 1000, height: 400 }); await frame();
  await pen(200, 380, 560, 172); await penTap(380, 283);
  const b = await box('#editor');
  const covered = await page.evaluate(b => {
    const { drawing, view } = JSON.parse(localStorage.getItem('pencil-wall-test')), w = drawing.walls[0];
    const s = Walls.shape(drawing, w), mid = Walls.thickness() / 2, p = s.a(mid), q = s.b(mid);
    return [...Array(101).keys()].some(i => {
      const x = (p.x + (q.x - p.x) * i / 100) * view.k + view.x, y = (p.y + (q.y - p.y) * i / 100) * view.k + view.y;
      return x > b.left && x < b.right && y > b.top && y < b.bottom;
    });
  }, b);
  assert.equal(covered, false, JSON.stringify(b));
});
