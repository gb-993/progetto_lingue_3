const STALE_ERRORS = ['stale_block', 'stale_entity'];

export const isStaleEditError = (err) =>
    err?.response?.status === 409 && STALE_ERRORS.includes(err.response?.data?.detail?.error);

export const staleEditDialog = (subject, onReload) => ({
    title: `This ${subject} was changed by another user`,
    message: (
        <>
            <p style={{ marginTop: 0 }}>Another user saved this {subject} while you were working. Your changes have not been saved.</p>
            <p style={{ marginBottom: 0 }}>Reload to see their version. If you want to keep something you wrote, copy it first.</p>
        </>
    ),
    confirmLabel: 'Reload',
    cancelLabel: 'Not now',
    onConfirm: () => { onReload(); },
});
