import { el, field, form } from '../ui.js';

const profiles = [['table', '桌面'], ['screen', '投屏'], ['workbench', '工坊']];

function editor(data, submit, create) {
  const inputs = create ? [field('id', '展项编号')] : [];
  inputs.push(field('title', '项目名称', data.title),
    field('team', '展示队名（公开署名）', data.team),
    field('summary', '公开摘要', data.summary),
    field('profile', '设备条件', data.profile, profiles),
    field('minutes', '演示分钟', data.minutes, undefined, 'number'),
    field('groups', '实际出展合作小组 JSON', JSON.stringify(data.groups, null, 2), undefined, 'textarea'),
    field('media', '材料 JSON（每份含 groups 署名贡献小组）', JSON.stringify(data.media, null, 2), undefined, 'textarea'));
  return form(create ? '提交展项' : '保存材料修订', inputs, values => {
    const { id, minutes, media, groups, ...text } = values;
    return submit(id, { ...text, minutes: Number(minutes),
      groups: JSON.parse(groups), media: JSON.parse(media) });
  });
}

export function registration(submit) {
  const data = {
    title: '', team: '', summary: '', profile: 'table', minutes: 12,
    groups: [
      { id: 'G1', name: '出展小组一' },
      { id: 'G2', name: '出展小组二' }
    ],
    media: [
      { id: 'STORY', kind: 'story', title: '演示说明', body: '填写面向访客的说明', scope: 'candidate', groups: ['G1', 'G2'] },
      { id: 'RESULT', kind: 'results', title: '实验结果', body: '填写合成演示结果', scope: 'candidate', groups: ['G1', 'G2'] }
    ]
  };
  const root = el('div');
  root.append(el('h3', '登记展项'), editor(data, submit, true));
  return root;
}

export async function render(context) {
  const data = await context.get('editor');
  const root = el('div');
  root.append(el('h3', '提交材料'),
    el('p', '已预留展位时须先取消预留；修订会重置授权、审阅与署名确认。', 'hint'),
    editor(data.data, (_, draft) => context.submit('revise', data.revision, draft), false));
  return root;
}
