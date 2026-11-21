import { useState } from 'react';
import api from '../../api';
import CopyExamplesModal from './CopyExamplesModal';
import QuestionDataDialog from './QuestionDataDialog';

/** Usato da QuestionList e ParameterForm: modificare solo qui. */
export default function DeactivateQuestionDialog({ questionId, onClose, onDeactivated }) {
    const [copyOpen, setCopyOpen] = useState(false);
    const [busy, setBusy] = useState(false);

    const doDeactivate = async () => {
        setBusy(true);
        try {
            await api.patch(`/api/admin/questions/${questionId}/toggle-active`);
            onDeactivated();
        } catch (err) {
            alert(err.response?.data?.detail || 'Error while changing the question status.');
            setBusy(false);
        }
    };

    if (copyOpen) {
        return (
            <CopyExamplesModal
                sourceQuestionId={questionId}
                onClose={onClose}
                onCopied={doDeactivate}
            />
        );
    }

    return (
        <QuestionDataDialog
            questionId={questionId}
            title={`Deactivate question ${questionId}?`}
            describeData="are linked to this question."
            noDataText="No linked data on this question."
            actions={({ stats, statsLoading }) => (
                <>
                    <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
                    {!statsLoading && stats && stats.examples > 0 && (
                        <button
                            type="button"
                            className="btn"
                            title="Copy only the examples to another question (answers and motivations stay here), then deactivate"
                            onClick={() => setCopyOpen(true)}
                            disabled={busy}
                        >
                            Copy examples, then deactivate…
                        </button>
                    )}
                    <button
                        type="button"
                        className="btn"
                        style={{ background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' }}
                        onClick={doDeactivate}
                        disabled={busy || statsLoading}
                    >
                        {busy ? 'Deactivating…' : 'Deactivate'}
                    </button>
                </>
            )}
        />
    );
}
