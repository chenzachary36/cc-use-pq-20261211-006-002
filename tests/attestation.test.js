import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jointSpecimen, specimen } from '../service/demo.js';
import { entryGroups, groupIds, materialGroups, submission } from '../entries/submission.js';
import { declined, entry, fixture } from './support.js';

const roster = [
  { id: 'GA', name: '甲学院小组' },
  { id: 'GB', name: '乙学院小组' }
];

function joint(id, extra = {}) {
  return { ...jointSpecimen(id, roster), ...extra };
}

test('joint submissions record the exhibiting roster and per-material contributor groups', context => {
  const saved = submission('JOINT-A', 1, joint('JOINT-A'));
  assert.deepEqual(groupIds(saved), new Set(['GA', 'GB']));
  assert.deepEqual(materialGroups(saved, saved.media[0]), ['GA', 'GB']);
  assert.deepEqual(materialGroups(saved, saved.media.find(item => item.id === 'EXTRA')), ['GA']);
  assert.equal(saved.team, '甲学院小组 · 乙学院小组');
  const single = submission('SOLO-A', 1, specimen('SOLO-A'));
  assert.deepEqual(entryGroups(single).map(group => group.id), ['G-SOLO-A']);
});

test('roster and material contributor lists are validated without writing state', context => {
  const { send, store } = fixture(context);
  const base = joint('TRY-J');
  for (const [change, error] of [
    [{ groups: [] }, 'GROUP_COUNT'],
    [{ groups: [{ id: 'GA', name: '甲学院小组' }, { id: 'GA', name: '重复' }] }, 'GROUP_DUPLICATE'],
    [{ media: base.media.map(item => ({ ...item, groups: ['GA', 'GX'] })) }, 'GROUP_UNKNOWN'],
    [{ media: base.media.map(item => ({ ...item, groups: ['GA', 'GA'] })) }, 'GROUP_DUPLICATE'],
    [{ media: base.media.map(item => ({ ...item, groups: [] })) }, 'GROUP_COUNT'],
    [{ media: base.media.filter(item => item.id !== 'STORY') }, 'MATERIAL_COVERAGE']
  ]) declined(() => send('TRY-J', 'submit', { ...base, ...change }), error);
  assert.deepEqual(store.page().entries, []);
  assert.equal(store.sequence(), 0);
});

test('any exhibiting group may dispute a material and lift it by confirming later', context => {
  const { send, store } = fixture(context);
  send('JOINT-A', 'submit', joint('JOINT-A'));
  send('JOINT-A', 'attest', { material: 'EXTRA', group: 'GA', status: 'confirm', note: '归属无误' });
  send('JOINT-A', 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '补充记录归属待核' });
  const view = store.attestations('JOINT-A').attestations;
  const extra = view.find(item => item.id === 'EXTRA');
  assert.equal(extra.contested, true);
  assert.deepEqual(extra.records, [{ group: 'GA', name: '甲学院小组', status: 'confirm' }]);
  assert.deepEqual(extra.outside, [{ group: 'GB', name: '乙学院小组', status: 'dispute' }]);
  assert.deepEqual(store.state('JOINT-A').attestations.EXTRA.GB,
    { status: 'dispute', note: '补充记录归属待核', version: 1, at: '2026-12-11T00:15:00.000Z' });
  send('JOINT-A', 'attest', { material: 'EXTRA', group: 'GB', status: 'confirm', note: '核对后撤回异议' });
  assert.equal(store.attestations('JOINT-A').attestations.find(item => item.id === 'EXTRA').contested, false);
});

test('revision resets the roster ledger and requires renewed attestations', context => {
  const { send, store } = fixture(context);
  send('JOINT-A', 'submit', joint('JOINT-A'));
  send('JOINT-A', 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '暂缓' });
  send('JOINT-A', 'revise', joint('JOINT-A'));
  const state = store.state('JOINT-A');
  assert.deepEqual(state.attestations, {});
  assert.ok(store.attestations('JOINT-A').attestations.every(item =>
    item.contested === false && item.records.every(row => row.status === 'pending')));
});
