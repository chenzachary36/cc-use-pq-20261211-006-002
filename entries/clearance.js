import { code, fields, choice, exists, requireRule, text } from './terms.js';
import { materialById, materialGroups } from './submission.js';
import { isContested } from './attestation.js';

export const reviewerRoles = ['coach', 'curator'];
const requiredKinds = ['story', 'results'];
const roleKind = { coach: 'results', curator: 'story' };

export function permission(entry, value, previous, at) {
  fields(value, ['id', 'status', 'note'], '披露授权');
  const id = code(value.id, '材料编号');
  const item = exists(materialById(entry, id), '材料');
  const status = choice(value.status, ['allow', 'deny'], '披露决定');
  requireRule(item.scope === 'candidate' || status === 'deny', 'PRIVATE_MEDIA', '内部材料不可公开');
  return { ...previous, [id]: {
    status, note: text(value.note, '授权说明', 120), version: entry.version, at
  } };
}

export function review(entry, value, previous, at) {
  fields(value, ['role', 'decision', 'note', 'materials'], '审阅');
  const role = choice(value.role, reviewerRoles, '审阅岗位');
  const decision = choice(value.decision, ['pass', 'hold'], '审阅结论');
  requireRule(Array.isArray(value.materials) && value.materials.length >= 1 && value.materials.length <= 8,
    'REVIEW_MATERIALS', '审阅须指定所依据的材料');
  const materials = value.materials.map(id => code(id, '材料编号'));
  requireRule(new Set(materials).size === materials.length, 'REVIEW_MATERIALS', '审阅材料编号重复');
  const seen = materials.map(id => exists(materialById(entry, id), '材料 ' + id));
  if (decision === 'pass' && role === 'coach') {
    requireRule(seen.some(item => item.kind === 'results'), 'REVIEW_RESULTS', '导师须核对实验结果');
  }
  if (decision === 'pass' && role === 'curator') {
    requireRule(seen.some(item => item.kind === 'story'), 'REVIEW_STORY', '策展须核对项目说明');
  }
  return { ...previous, [role]: {
    decision, note: text(value.note, '审阅说明', 120), materials, version: entry.version, at
  } };
}

function allowed(entry, state) {
  return entry.media.filter(item => {
    const grant = state.permissions[item.id];
    return item.scope === 'candidate' && grant?.status === 'allow' && grant.version === entry.version;
  });
}

export function approvedMaterials(state) {
  return allowed(state.entry, state).filter(item =>
    !isContested(state.entry, item.id, state.attestations));
}

export function frozenMaterials(state) {
  return allowed(state.entry, state).filter(item =>
    isContested(state.entry, item.id, state.attestations)).map(item => item.id);
}

function reviewHolds(entry, attestations, record, kind) {
  if (record?.decision !== 'pass' || record.version !== entry.version) return false;
  return record.materials.some(id => {
    const item = materialById(entry, id);
    return item && item.kind === kind && !isContested(entry, id, attestations);
  });
}

export function clearanceState(state) {
  const current = state.entry.version;
  const publicMaterials = approvedMaterials(state);
  const kinds = new Set(publicMaterials.map(item => item.kind));
  const reviewed = reviewerRoles.filter(role =>
    reviewHolds(state.entry, state.attestations, state.reviews[role], roleKind[role]));
  const missing = requiredKinds.filter(kind => !kinds.has(kind));
  return {
    reviewed, missing,
    approved: publicMaterials.map(item => item.id),
    frozen: frozenMaterials(state),
    ready: reviewed.length === reviewerRoles.length && missing.length === 0
  };
}
