import { el, field, form, rowlist } from '../ui.js';

const stance = [['confirm', '确认署名'], ['dispute', '提出异议']];
const stateText = { confirm: '已确认', dispute: '有异议', pending: '待确认' };

export async function render(context) {
  const view = await context.get('attestations');
  const root = el('section');
  root.append(el('h3', '按件署名确认'));
  const groupOptions = view.groups.map(group => [group.id, group.name]);
  for (const material of view.attestations) {
    const section = el('details');
    const summary = material.title + (material.contested ? ' · 异议冻结中' : '');
    section.append(el('summary', summary),
      rowlist(material.records.map(record =>
        record.name + ' · ' + stateText[record.status])));
    if (material.outside.length) {
      section.append(rowlist(material.outside.map(record =>
        record.name + ' · ' + stateText[record.status] + '（非署名组）')));
    }
    if (material.contested) section.append(el('p', '存在未解除的小组署名异议，本材料暂缓公开。', 'hint'));
    root.append(section);
  }
  const materialOptions = view.attestations.map(item => [item.id, item.title]);
  root.append(form('保存小组署名立场', [
    field('material', '材料', materialOptions[0][0], materialOptions),
    field('group', '合作小组', groupOptions[0][0], groupOptions),
    field('status', '立场', 'confirm', stance),
    field('note', '署名说明')
  ], data => context.submit('attest', view.revision, data)));
  return root;
}
