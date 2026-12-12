import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jointSpecimen } from '../service/demo.js';
import { publicMaterial } from '../exhibition/program.js';
import { declined, fixture } from './support.js';

const roster = [
  { id: 'GA', name: '甲学院小组' },
  { id: 'GB', name: '乙学院小组' }
];

function prepareJoint(store, send, id = 'JOINT-A') {
  send(id, 'submit', jointSpecimen(id, roster));
  for (const material of ['STORY', 'RESULT', 'EXTRA']) {
    send(id, 'permission', { id: material, status: 'allow', note: '允许公开' });
  }
  return id;
}

test('a disputed candidate is frozen even when publication was previously allowed', context => {
  const { send, store } = fixture(context);
  const id = prepareJoint(store, send);
  send(id, 'review', { role: 'coach', decision: 'pass', note: '结果已核', materials: ['RESULT', 'EXTRA'] });
  send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
  send(id, 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '补充记录归属存疑' });
  const clearance = store.workspace(id).clearance;
  assert.deepEqual(clearance.frozen, ['EXTRA']);
  assert.deepEqual(clearance.approved, ['STORY', 'RESULT']);
  assert.deepEqual(clearance.missing, []);
  assert.deepEqual(clearance.reviewed, ['coach', 'curator']);
  assert.equal(clearance.ready, true);
});

test('the program publishes with undisputed materials while withholding the disputed one', context => {
  const { send, store } = fixture(context);
  const id = prepareJoint(store, send);
  send(id, 'review', { role: 'coach', decision: 'pass', note: '结果已核', materials: ['RESULT', 'EXTRA'] });
  send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
  send(id, 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '补充记录归属存疑' });
  send(id, 'reserve', { slot: 'EAST-1' });
  const saved = send('EXPO', 'publish', { note: '争议材料暂缓版' });
  assert.equal(saved.count, 1);
  const card = store.snapshot().cards[0];
  assert.deepEqual(card.materials.map(item => item.id), ['STORY', 'RESULT']);
  assert.deepEqual(card.materials[0].groups, [
    { id: 'GA', name: '甲学院小组' }, { id: 'GB', name: '乙学院小组' }
  ]);
  assert.equal(card.team, '甲学院小组 · 乙学院小组');
  declined(() => publicMaterial(store.snapshot(), id, 'EXTRA'), 'NOT_FOUND');
});

test('publishing is blocked when the only story material is disputed', context => {
  const { send, store } = fixture(context);
  const id = prepareJoint(store, send);
  send(id, 'review', { role: 'coach', decision: 'pass', note: '结果已核', materials: ['RESULT'] });
  send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
  send(id, 'attest', { material: 'STORY', group: 'GB', status: 'dispute', note: '说明署名存疑' });
  send(id, 'reserve', { slot: 'EAST-1' });
  const epoch = store.sequence();
  declined(() => send('EXPO', 'publish', { note: '缺少说明' }), 'PROGRAM_CLEARANCE',
    { id, missing: ['story'], reviewed: ['coach'] });
  assert.equal(store.sequence(), epoch);
  assert.equal(store.latestVersion(), 0);
  send(id, 'attest', { material: 'STORY', group: 'GB', status: 'confirm', note: '撤回异议' });
  const saved = send('EXPO', 'publish', { note: '异议解除' });
  assert.equal(saved.version, 1);
});

test('a coach pass resting only on the disputed result no longer counts even if another result exists', context => {
  const { send, store } = fixture(context);
  const id = prepareJoint(store, send);
  // 导师通过时仅勾选 EXTRA；另一份无异议 RESULT 未经导师核验。
  send(id, 'review', { role: 'coach', decision: 'pass', note: '只核补充记录', materials: ['EXTRA'] });
  send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
  send(id, 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '补充记录归属存疑' });
  send(id, 'reserve', { slot: 'EAST-1' });
  declined(() => send('EXPO', 'publish', { note: '导师依据被冻结' }), 'PROGRAM_CLEARANCE',
    { id, missing: [], reviewed: ['curator'], frozen: ['EXTRA'] });
  assert.equal(store.latestVersion(), 0);
  // 导师补核未被冻结的 RESULT 后即满足发版条件，争议材料继续暂缓。
  send(id, 'review', { role: 'coach', decision: 'pass', note: '补核主结果', materials: ['RESULT'] });
  const saved = send('EXPO', 'publish', { note: '补审后发版' });
  assert.equal(saved.count, 1);
  assert.deepEqual(store.snapshot().cards[0].materials.map(item => item.id), ['STORY', 'RESULT']);
});

test('a curator pass resting only on a disputed story is likewise invalidated', context => {
  const { send, store } = fixture(context);
  const id = prepareJoint(store, send);
  send(id, 'review', { role: 'coach', decision: 'pass', note: '结果已核', materials: ['RESULT'] });
  send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
  send(id, 'attest', { material: 'STORY', group: 'GB', status: 'dispute', note: '说明署名存疑' });
  const clearance = store.workspace(id).clearance;
  assert.deepEqual(clearance.reviewed, ['coach']);
  assert.equal(clearance.ready, false);
});

test('later disputes never alter an already frozen program snapshot', context => {
  const { send, store } = fixture(context);
  const id = prepareJoint(store, send);
  send(id, 'review', { role: 'coach', decision: 'pass', note: '结果已核', materials: ['RESULT', 'EXTRA'] });
  send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
  send(id, 'reserve', { slot: 'EAST-1' });
  send('EXPO', 'publish', { note: '首版含补充记录' });
  const first = store.snapshot(1);
  assert.deepEqual(first.cards[0].materials.map(item => item.id), ['STORY', 'RESULT', 'EXTRA']);
  send(id, 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '展后出现分歧' });
  assert.deepEqual(store.snapshot(1), first);
  assert.equal(store.workspace(id).clearance.frozen.includes('EXTRA'), true);
});
