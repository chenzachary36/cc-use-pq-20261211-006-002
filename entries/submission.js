import { choice, code, fields, integer, requireRule, text } from './terms.js';

export const mediaKinds = { story: '项目说明', results: '实验结果', mentor: '导师意见' };
export const profiles = ['table', 'screen', 'workbench'];
const mediaFields = ['id', 'kind', 'title', 'body', 'scope', 'groups'];
const entryFields = ['title', 'team', 'summary', 'profile', 'minutes', 'groups', 'media'];
const legacySolo = { id: 'SOLO', name: undefined };

export function entryGroups(entry) {
  if (Array.isArray(entry.groups) && entry.groups.length) return entry.groups;
  return [{ id: legacySolo.id, name: entry.team ?? '' }];
}

export function groupIds(entry) {
  return new Set(entryGroups(entry).map(group => group.id));
}

export function groupName(entry, id) {
  return entryGroups(entry).find(group => group.id === id)?.name ?? id;
}

export function materialGroups(entry, material) {
  if (Array.isArray(material.groups) && material.groups.length) return material.groups;
  return entryGroups(entry).map(group => group.id);
}

function group(row) {
  fields(row, ['id', 'name'], '合作小组');
  return { id: code(row.id, '小组编号'), name: text(row.name, '小组名称', 48) };
}

function material(knownGroups) {
  return row => {
    fields(row, mediaFields, '材料');
    const id = code(row.id, '材料编号');
    const kind = choice(row.kind, Object.keys(mediaKinds), '材料分类');
    const groups = row.groups;
    requireRule(Array.isArray(groups) && groups.length >= 1 && groups.length <= 8,
      'GROUP_COUNT', '每份材料须登记署名贡献小组');
    const contributors = groups.map(item => code(item, '材料 ' + id + ' 的署名小组'));
    requireRule(new Set(contributors).size === contributors.length,
      'GROUP_DUPLICATE', '同一材料的署名小组重复');
    requireRule(contributors.every(item => knownGroups.has(item)),
      'GROUP_UNKNOWN', '材料署名小组须来自展项合作小组名单');
    return {
      id, kind,
      title: text(row.title, '材料标题', 48),
      body: text(row.body, '材料正文', 1800),
      scope: choice(row.scope, ['candidate', 'private'], '披露范围'),
      groups: contributors
    };
  };
}

export function submission(id, version, data) {
  fields(data, entryFields, '展项');
  requireRule(Array.isArray(data.groups) && data.groups.length >= 1 && data.groups.length <= 6,
    'GROUP_COUNT', '每个展项登记 1 至 6 个实际出展合作小组');
  const groups = data.groups.map(group);
  requireRule(new Set(groups.map(item => item.id)).size === groups.length,
    'GROUP_DUPLICATE', '合作小组编号须唯一');
  const known = new Set(groups.map(item => item.id));
  requireRule(Array.isArray(data.media) && data.media.length >= 2 && data.media.length <= 8,
    'MATERIAL_COUNT', '每个展项登记 2 至 8 份材料');
  const media = data.media.map(material(known));
  requireRule(new Set(media.map(item => item.id)).size === media.length,
    'MATERIAL_DUPLICATE', '同一展项材料编号须唯一');
  requireRule(media.some(item => item.kind === 'story') && media.some(item => item.kind === 'results'),
    'MATERIAL_COVERAGE', '须提交项目说明和实验结果');
  return {
    id, version,
    title: text(data.title, '项目名称', 64),
    team: text(data.team, '团队名称', 48),
    summary: text(data.summary, '公开摘要', 160),
    profile: choice(data.profile, profiles, '设备条件'),
    minutes: integer(data.minutes, 5, 30, '演示分钟'),
    groups,
    media
  };
}

export function editData(entry) {
  const { title, team, summary, profile, minutes, groups, media } = entry;
  return { title, team, summary, profile, minutes, groups, media };
}

export function materialById(entry, id) {
  return entry.media.find(item => item.id === id);
}
