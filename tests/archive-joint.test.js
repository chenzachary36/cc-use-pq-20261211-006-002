import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jointSpecimen } from '../service/demo.js';
import { comparePrograms } from '../exhibition/compare.js';
import { publicCard, publicMaterial } from '../exhibition/program.js';
import { declined, fixture } from './support.js';

const roster = [
  { id: 'GA', name: '甲学院小组' },
  { id: 'GB', name: '乙学院小组' }
];

function approveJoint(send, id) {
  for (const material of ['STORY', 'RESULT', 'EXTRA']) {
    send(id, 'permission', { id: material, status: 'allow', note: '允许公开' });
  }
  send(id, 'review', { role: 'coach', decision: 'pass', note: '结果已核', materials: ['RESULT', 'EXTRA'] });
  send(id, 'review', { role: 'curator', decision: 'pass', note: '说明已核', materials: ['STORY'] });
}

test('cross-version comparison lists attribution changes without exposing material text', context => {
  const { send, store } = fixture(context);
  const id = 'JOINT-C';
  send(id, 'submit', jointSpecimen(id, roster));
  approveJoint(send, id);
  send(id, 'reserve', { slot: 'EAST-1' });
  send('EXPO', 'publish', { note: '联合首版' });
  send(id, 'release', { note: '调整补充记录署名' });
  const revised = jointSpecimen(id, roster);
  // EXTRA 改为两个小组共同署名，正文不变；RESULT 正文更新。
  revised.media.find(item => item.id === 'EXTRA').groups = ['GA', 'GB'];
  revised.media.find(item => item.id === 'RESULT').body = '第二轮采样的汇总差异，覆盖全部合作测点。';
  send(id, 'revise', revised);
  approveJoint(send, id);
  send(id, 'reserve', { slot: 'EAST-1' });
  send('EXPO', 'publish', { note: '署名修订版' });
  const report = comparePrograms(store.snapshot(1), store.snapshot(2));
  const changed = report.updated[0];
  assert.deepEqual(changed.materials.find(item => item.id === 'EXTRA'), {
    id: 'EXTRA', title: '补充实验记录', change: 'attribution',
    groups: { previous: ['甲学院小组'], current: ['甲学院小组', '乙学院小组'] }
  });
  assert.deepEqual(changed.materials.find(item => item.id === 'RESULT'), {
    id: 'RESULT', title: '联合测点对照', change: 'updated'
  });
  const serialized = JSON.stringify(report);
  assert.ok(!serialized.includes('第二轮采样'));
  assert.ok(!serialized.includes('联合测点对照的正文'));
});

test('snapshots freeze display names, materials and per-material attribution through later disputes', context => {
  const { send, store } = fixture(context);
  const id = 'JOINT-D';
  send(id, 'submit', jointSpecimen(id, roster));
  approveJoint(send, id);
  send(id, 'reserve', { slot: 'WEST-2' });
  send('EXPO', 'publish', { note: '冻结首版' });
  const first = store.snapshot(1);
  const card = publicCard(first, id);
  assert.deepEqual(card.materials.map(item => [item.id, item.groups.map(group => group.id)]), [
    ['STORY', ['GA', 'GB']],
    ['RESULT', ['GA', 'GB']],
    ['EXTRA', ['GA']]
  ]);
  assert.equal(publicMaterial(first, id, 'EXTRA').groups[0].name, '甲学院小组');
  // 后续异议暂缓争议材料，旧版节目单原样冻结，新版不再编入该材料。
  send(id, 'attest', { material: 'EXTRA', group: 'GB', status: 'dispute', note: '展后分歧' });
  send('EXPO', 'publish', { note: '争议后的新版' });
  assert.deepEqual(store.snapshot(1), first);
  const current = store.snapshot();
  declined(() => publicMaterial(current, id, 'EXTRA'), 'NOT_FOUND');
  assert.deepEqual(publicCard(current, id).materials.map(item => item.id), ['STORY', 'RESULT']);
  assert.deepEqual(publicCard(store.snapshot(1), id), card);
});
