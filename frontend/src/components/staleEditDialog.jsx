import { mergeFields, sameValue } from '../utils/changedFields';

const STALE_ERRORS = ['stale_block', 'stale_entity'];

export const isStaleEditError = (err) =>
    err?.response?.status === 409 && STALE_ERRORS.includes(err.response?.data?.detail?.error);

export const saveWithMerge = async ({ values, base, fields, save, loadCurrent, applyMerge }) => {
    let mine = values;
    let start = base;
    for (let attempt = 0; ; attempt += 1) {
        try {
            await save(mine, start);
            return { saved: true };
        } catch (err) {
            if (!isStaleEditError(err) || err.response.data.detail.current_id) throw err;
            const current = await loadCurrent();
            const { merged, conflicts } = mergeFields(start, mine, current, fields);
            applyMerge(merged, current);
            if (conflicts.length > 0) {
                return { saved: false, bothChanged: true, fields: conflicts };
            }
            if (attempt >= 1) {
                return { saved: false, bothChanged: false, fields: fields.filter(field => !sameValue(merged[field], current[field])) };
            }
            mine = merged;
            start = current;
        }
    }
};

export const mergeDialogHeading = (result) =>
    result.bothChanged ? 'Changed by you and by the other user:' : 'Your unsaved changes:';

export const staleEditDialog = ({
    subject,
    changes,
    onDiscard,
    onKeep,
    heading = 'Your unsaved changes:',
    keepLabel = 'Keep my changes',
}) => ({
    title: `This ${subject} was changed by another user`,
    message: changes.length > 0 ? (
        <>
            <p style={{ marginTop: 0, marginBottom: '0.4rem' }}>{heading}</p>
            <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {changes.map(change => <li key={change}>{change}</li>)}
            </ul>
        </>
    ) : null,
    confirmLabel: 'Discard changes',
    cancelLabel: keepLabel,
    danger: true,
    onConfirm: () => { onDiscard(); },
    onCancel: onKeep,
});
