import assert from 'node:assert/strict';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { ExhibitStore } from '../service/store.js';
import { jointSpecimen, operator, seed } from '../service/demo.js';
import { routes } from '../service/routes.js';
import { build } from './build.js';
import { browser, handset, profile } from './handset.js';

async function click(page, name) {
  await page.getByRole('button', { name, exact: typeof name === 'string' }).click();
}

function paths(report) {
  return report.resources.filter(item => item.path.startsWith('/api/')).map(item => item.path);
}

function setupJoint(store) {
  const bench = operator(store, 'JOINT');
  const roster = [
    { id: 'GA', name: '甲学院小组' },
    { id: 'GB', name: '乙学院小组' }
  ];
  const id = 'JOINT-A';
  bench.send(id, 'submit', jointSpecimen(id, roster));
  for (const material of ['STORY', 'RESULT', 'EXTRA']) {
    bench.send(id, 'permission', { id: material, status: 'allow', note: '允许公开' });
  }
  // 导师通过时同时勾选主结果与补充记录，策展核对项目说明。
  bench.send(id, 'review', { role: 'coach', decision: 'pass', note: '结果已核', materials: ['RESULT', 'EXTRA'] });
  bench.send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
  // 乙学院小组对补充实验记录提出署名异议，争议材料暂缓、其余材料照常发版。
  bench.send(id, 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '补充记录署名待核' });
  bench.send(id, 'reserve', { slot: 'WEST-4' });
}

async function run(chrome, mode) {
  const store = new ExhibitStore(':memory:', () => new Date('2026-12-11T03:00:00Z'));
  seed(store, 30, 8);
  setupJoint(store);
  const change = operator(store, 'BENCH');
  change.approve('TEAM-09');
  const server = routes(store, resolve('dist'));
  let context;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const result = await handset(chrome, origin);
    const { page } = result;
    context = result.context;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/' + mode + '/');
    await page.getByRole('button', { name: /^校园气象记录 TEAM-01/ }).waitFor();
    const initial = await profile(page, 'visitor-selectable');
    assert.equal(initial.scripts.count, 1);
    assert.deepEqual(paths(initial), ['/api/program']);
    if (mode === 'split') assert.ok(initial.scripts.transfer <= 10200);
    const firstList = initial.resources.find(item => item.path === '/api/program');
    assert.ok(firstList.transfer <= 2700);

    await click(page, /^校园气象记录 TEAM-01/);
    await page.getByRole('heading', { name: '校园气象记录 TEAM-01' }).waitFor();
    const opened = await profile(page, 'card-open');
    assert.deepEqual(paths(opened), ['/api/program', '/api/program/TEAM-01']);
    if (mode === 'split') {
      assert.ok(opened.scripts.transfer <= 14200);
      assert.ok(opened.resources.some(item => /\/card-.*\.js$/.test(item.path)));
      assert.ok(!opened.resources.some(item => /\/(staff|editor|approval|attest|schedule)-.*\.js$/.test(item.path)));
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click(page, /^测点对照/);
    await page.getByText('使用合成序列比较上午与傍晚的差异，结果可在展台回放。').waitFor();
    assert.ok(await page.getByText(/^署名小组：/).first().isVisible());
    assert.equal(await page.getByText('仅供导师阅读的合成材料，不进展册。').count(), 0);
    const material = await profile(page, 'material-open');
    assert.ok(paths(material).includes('/api/program/TEAM-01/materials/RESULT'));
    assert.ok(material.cls <= 0.02);

    await click(page, '策展台');
    await page.getByRole('heading', { name: '策展台' }).waitFor();
    await click(page, '更多候选');
    await click(page, 'JOINT-A');
    await page.getByRole('heading', { name: '展项 JOINT-A' }).waitFor();
    await page.getByText('出展小组：甲学院小组、乙学院小组').waitFor();
    await click(page, '署名确认');
    await page.getByRole('heading', { name: '按件署名确认' }).waitFor();
    await page.getByText('异议冻结中').first().waitFor();
    await click(page, '授权与审阅');
    await page.getByRole('heading', { name: '授权与审阅' }).waitFor();
    await page.getByText('署名异议暂缓公开').waitFor();
    await click(page, '更多候选');
    await click(page, 'TEAM-09');
    await page.getByRole('heading', { name: '展项 TEAM-09' }).waitFor();
    await click(page, '授权与审阅');
    await page.getByRole('heading', { name: '授权与审阅' }).waitFor();
    await click(page, '内部备注');
    await page.getByText('仅供导师阅读的合成材料，不进展册。').waitFor();
    await click(page, '场次预留');
    await page.getByRole('heading', { name: '场次预留' }).waitFor();
    await page.getByLabel('目标场次').selectOption('WEST-3');
    await click(page, '保存场次');
    await page.getByText('已预留 WEST-3', { exact: true }).waitFor({ timeout: 10000 });
    await click(page, '管理展册');
    await page.getByRole('heading', { name: '管理展册' }).waitFor();
    await page.getByText('异议暂缓 EXTRA').waitFor();
    await page.getByLabel('发布说明').fill('新增 09 号项目与合创展项');
    await click(page, '发布新展册');
    await page.getByText('已发布第 2 版展册').waitFor();

    await click(page, '节目单');
    await page.getByText('第 2 版', { exact: true }).waitFor();
    await page.getByLabel('展区').selectOption('WEST');
    await page.getByRole('button', { name: /^合创环境记录 JOINT-A/ }).waitFor();
    await click(page, /^合创环境记录 JOINT-A/);
    await page.getByRole('heading', { name: '合创环境记录 JOINT-A' }).waitFor();
    assert.equal(await page.getByRole('button', { name: /补充实验记录/ }).count(), 0);
    await click(page, /^联合演示说明/);
    await page.getByText('合作小组共同整理跨学院测点的演示流程与分工。').waitFor();
    await page.getByText('署名小组：甲学院小组、乙学院小组').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const joint = await profile(page, 'joint-card-open');
    assert.ok(joint.cls <= 0.02);
    assert.ok(paths(joint).includes('/api/program/JOINT-A'));
    await click(page, /^校园气象记录 TEAM-09/);
    await page.getByRole('heading', { name: '校园气象记录 TEAM-09' }).waitFor();
    const updated = await profile(page, 'new-publication');
    await click(page, '历史展册');
    await page.getByRole('heading', { name: '历次节目单' }).waitFor();
    await click(page, '对照两版');
    await page.getByRole('heading', { name: '第 1 版 → 第 2 版' }).waitFor();
    await page.getByText(/校园气象记录 TEAM-09 · 西厅工坊/).waitFor();
    await page.getByText(/合创环境记录 JOINT-A · 西厅工坊/).waitFor();
    const final = await profile(page, 'version-comparison');
    assert.ok(!paths(updated).includes('/api/program/archive'));
    assert.ok(paths(final).includes('/api/program/archive'));
    assert.ok(paths(final).includes('/api/program/compare'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(final.cls <= 0.02);
    assert.deepEqual(errors, []);
    return {
      timings: [initial, opened, material, joint, updated, final],
      previous: store.snapshot(1), current: store.snapshot(2)
    };
  } finally {
    if (context) await context.close();
    if (server.listening) {
      const end = once(server, 'close');
      server.close();
      await end;
    }
    store.close();
  }
}

await build();
const chrome = await browser();
try {
  const split = await run(chrome, 'split');
  const single = await run(chrome, 'single');
  assert.ok(split.timings[0].scripts.transfer <= 10200);
  assert.ok(split.timings[0].scripts.transfer * 1.45 < single.timings[0].scripts.transfer);
  assert.equal(split.previous.cards.length, 8);
  assert.equal(split.current.cards.length, 10);
  const joint = split.current.cards.find(card => card.id === 'JOINT-A');
  assert.deepEqual(joint.materials.map(item => item.id), ['STORY', 'RESULT']);
  assert.ok(joint.materials.every(item => item.groups.length >= 1));
  assert.deepEqual(split.previous, single.previous);
  assert.deepEqual(split.current, single.current);
  assert.ok(split.current.cards.every(card => !card.materials.some(item => item.id === 'NOTE')));
  assert.ok(split.current.cards.every(card => !card.materials.some(item => item.id === 'EXTRA')));
  console.log(JSON.stringify({ chromium: chrome.version(), matchingProgram: true,
    first: split.previous.cards.length, second: split.current.cards.length,
    split: split.timings, single: single.timings }, null, 2));
} finally {
  await chrome.close();
}
