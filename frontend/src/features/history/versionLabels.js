import { parseBackendDate } from '../../utils/dateFormat';

export const ENTITY_LABELS = {
    parameter: { name: 'Parameter', color: '#3b82f6' },
    question: { name: 'Question', color: '#8b5cf6' },
    motivation: { name: 'Motivation', color: '#ec4899' },
    language: { name: 'Language', color: '#16a34a' },
    answer: { name: 'Answer', color: '#0ea5e9' },
};

export const OPERATION_LABELS = {
    create: { label: 'Created', color: 'var(--ok-solid)' },
    update: { label: 'Updated', color: '#3b82f6' },
    delete: { label: 'Deleted', color: 'var(--brand)' },
    invert: { label: 'Inverted', color: '#3b82f6' },
};

export const SOURCE_LABELS = {
    manual: { label: 'Manual' },
    excel_import: { label: 'Excel import' },
    system: { label: 'System' },
};

export const VERBS = { create: 'created', update: 'changed', delete: 'deleted', invert: 'inverted YES/NO in' };
const MAX_FIELDS_SHOWN = 4;

export const authorOf = (v) => {
    const source = SOURCE_LABELS[v.source]?.label || v.source;
    if (!v.user) return source;
    return v.source === 'manual' ? v.user.name : `${v.user.name} (${source})`;
};

export const targetOf = (v) => {
    if (v.entity_type === 'answer') {
        const [langId, questionId] = v.entity_id.split(':');
        const response = v.summary_label.match(/\(([^)]*)\)$/)?.[1];
        return { id: `${langId} / ${questionId}`, label: response && response !== '—' ? response : '' };
    }
    return { id: v.entity_id, label: v.summary_label.split(' — ').slice(1).join(' — ') };
};

export const changedFieldsText = (fields = []) => {
    const names = fields.map(f => f.replace(/_/g, ' '));
    if (names.length <= MAX_FIELDS_SHOWN) return names.join(', ');
    return `${names.slice(0, MAX_FIELDS_SHOWN).join(', ')} and ${names.length - MAX_FIELDS_SHOWN} more`;
};

const dayKey = (iso) => {
    const d = parseBackendDate(iso);
    return d ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` : '';
};

const dayTitle = (iso) => {
    const d = parseBackendDate(iso);
    if (!d) return '—';
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (dayKey(iso) === dayKey(today.toISOString())) return 'Today';
    if (dayKey(iso) === dayKey(yesterday.toISOString())) return 'Yesterday';
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

export function groupByDay(items) {
    const groups = [];
    for (const item of items) {
        const key = dayKey(item.created_at);
        const last = groups[groups.length - 1];
        if (last && last.key === key) last.items.push(item);
        else groups.push({ key, title: dayTitle(item.created_at), items: [item] });
    }
    return groups;
}
