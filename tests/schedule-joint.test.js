import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jointSpecimen, specimen } from '../service/demo.js';
import { declined, fixture } from './support.js';

const roster = [
  { id: 'GA', name: '甲学院小组' },
  { id: 'GB', name: '乙学院小组' }
];

function joint(id, groups = roster) {
  return jointSpecimen(id, groups);
}

test('equal display team strings without shared exhibiting groups do not clash', context => {
  const { send, store } = fixture(context);
  const first = joint('JOINT-A', [{ id: 'GA', name: '联合署名队' }, { id: 'GB', name: '联合署名队' }]);
  first.team = '联合署名队';
  const second = joint('JOINT-B', [{ id: 'GC', name: '联合署名队' }, { id: 'GD', name: '联合署名队' }]);
  second.team = '联合署名队';
  send('JOINT-A', 'submit', first);
  send('JOINT-B', 'submit', second);
  send('JOINT-A', 'reserve', { slot: 'EAST-1' });
  // 同一时段不同展位、展示队名相同但出展小组无交集，允许同时预留。
  send('JOINT-B', 'reserve', { slot: 'WEST-1' });
  assert.deepEqual(store.plan().entries.map(item => item.slot).sort(), ['EAST-1', 'WEST-1']);
});

test('shared exhibiting groups cannot occupy overlapping sessions even across entries', context => {
  const { send, store } = fixture(context);
  send('JOINT-A', 'submit', joint('JOINT-A'));
  const solo = specimen('SOLO-GA');
  solo.groups = [{ id: 'GA', name: '甲学院小组' }];
  for (const item of solo.media) item.groups = ['GA'];
  send('SOLO-GA', 'submit', solo);
  send('JOINT-A', 'reserve', { slot: 'EAST-1' });
  declined(() => send('SOLO-GA', 'reserve', { slot: 'WEST-1' }), 'SLOT_CONFLICT',
    { takenBy: null, teamClash: 'JOINT-A' });
  // 错开时段即可排独立展项。
  send('SOLO-GA', 'reserve', { slot: 'WEST-2' });
  const clash = store.schedule('SOLO-GA').slots.find(row => row.id === 'WEST-1');
  assert.equal(clash.teamClash, 'JOINT-A');
  assert.equal(clash.takenBy, null);
});

test('a group stays blocked while its material is merely withheld by a dispute', context => {
  const { send, store } = fixture(context);
  send('JOINT-A', 'submit', joint('JOINT-A'));
  send('JOINT-A', 'permission', { id: 'STORY', status: 'allow', note: '公开' });
  send('JOINT-A', 'permission', { id: 'RESULT', status: 'allow', note: '公开' });
  send('JOINT-A', 'permission', { id: 'EXTRA', status: 'allow', note: '公开' });
  send('JOINT-A', 'review', { role: 'coach', decision: 'pass', note: '已核', materials: ['RESULT'] });
  send('JOINT-A', 'review', { role: 'curator', decision: 'pass', note: '已核', materials: ['STORY'] });
  send('JOINT-A', 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '暂缓补充记录' });
  send('JOINT-A', 'reserve', { slot: 'EAST-1' });
  const solo = specimen('SOLO-GB');
  solo.groups = [{ id: 'GB', name: '乙学院小组' }];
  for (const item of solo.media) item.groups = ['GB'];
  send('SOLO-GB', 'submit', solo);
  declined(() => send('SOLO-GB', 'reserve', { slot: 'WEST-1' }), 'SLOT_CONFLICT',
    { teamClash: 'JOINT-A' });
});

test('a formal roster revision followed by renewed verification frees the removed group', context => {
  const { send, store } = fixture(context);
  send('JOINT-A', 'submit', joint('JOINT-A'));
  send('JOINT-A', 'reserve', { slot: 'EAST-1' });
  const solo = specimen('SOLO-GB');
  solo.groups = [{ id: 'GB', name: '乙学院小组' }];
  for (const item of solo.media) item.groups = ['GB'];
  send('SOLO-GB', 'submit', solo);
  declined(() => send('SOLO-GB', 'reserve', { slot: 'WEST-1' }), 'SLOT_CONFLICT');
  // 正式修订：取消预留，调整出展小组构成，重新核验后再预留。
  send('JOINT-A', 'release', { note: '调整出展小组构成' });
  const revised = joint('JOINT-A', [{ id: 'GA', name: '甲学院小组' }]);
  for (const item of revised.media) item.groups = ['GA'];
  send('JOINT-A', 'revise', revised);
  send('JOINT-A', 'permission', { id: 'STORY', status: 'allow', note: '重新授权' });
  send('JOINT-A', 'permission', { id: 'RESULT', status: 'allow', note: '重新授权' });
  send('JOINT-A', 'review', { role: 'coach', decision: 'pass', note: '重新核验', materials: ['RESULT'] });
  send('JOINT-A', 'review', { role: 'curator', decision: 'pass', note: '重新核验', materials: ['STORY'] });
  send('JOINT-A', 'reserve', { slot: 'EAST-1' });
  send('SOLO-GB', 'reserve', { slot: 'WEST-1' });
  assert.deepEqual(store.plan().entries.map(item => item.id).sort(), ['JOINT-A', 'SOLO-GB']);
});
