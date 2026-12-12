import { choice, code, fields, exists, requireRule, text } from './terms.js';
import { groupIds, groupName, materialById, materialGroups } from './submission.js';

export const groupStances = ['confirm', 'dispute'];

export function contestedMaterialIds(entry, attestations = {}) {
  const known = groupIds(entry);
  const ids = [];
  for (const material of entry.media) {
    const ledger = attestations[material.id];
    if (!ledger) continue;
    const raised = Object.entries(ledger).some(([group, record]) =>
      known.has(group) && record.status === 'dispute');
    if (raised) ids.push(material.id);
  }
  return ids;
}

export function isContested(entry, materialId, attestations = {}) {
  return contestedMaterialIds(entry, attestations).includes(materialId);
}

export function attestation(entry, value, previous, at) {
  fields(value, ['material', 'group', 'status', 'note'], '署名确认');
  const materialId = code(value.material, '材料编号');
  exists(materialById(entry, materialId), '材料');
  const group = code(value.group, '合作小组编号');
  requireRule(groupIds(entry).has(group), 'GROUP_UNKNOWN', '合作小组不在本展项出展名单中');
  const status = choice(value.status, groupStances, '署名立场');
  const note = text(value.note, '署名说明', 120);
  const ledger = { ...(previous[materialId] ?? {}) };
  // 同一小组后续的确认覆盖其早先异议，即视为撤回异议、解除冻结。
  ledger[group] = { status, note, version: entry.version, at };
  return { ...previous, [materialId]: ledger };
}

export function attestationView(entry, attestations) {
  return entry.media.map(material => {
    const ledger = attestations[material.id] ?? {};
    const contributors = materialGroups(entry, material);
    const records = contributors.map(group => ({
      group, name: groupName(entry, group),
      status: ledger[group]?.status ?? 'pending'
    }));
    const outside = Object.entries(ledger)
      .filter(([group, record]) => !contributors.includes(group))
      .map(([group, record]) => ({ group, name: groupName(entry, group), status: record.status }));
    return {
      id: material.id,
      contributors,
      contested: isContested(entry, material.id, attestations),
      records,
      outside
    };
  });
}
