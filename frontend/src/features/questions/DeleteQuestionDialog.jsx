import { useState } from 'react';
import api from '../../api';
import QuestionDataDialog from './QuestionDataDialog';

/** Usato da QuestionList e ParameterForm: modificare solo qui. */
export default function DeleteQuestionDialog({ questionId, onClose, onDeleted }) {
    const [busy, setBusy] = useState(false);

    const doDelete = async () => {
        setBusy(true);
        try {
            await api.delete(`/api/admin/questions/${questionId}`);
            onDeleted();
        } catch (err) {
            alert(err.response?.data?.detail || 'Error while deleting the question.');
            setBusy(false);
        }
    };

    return (
        <QuestionDataDialog
            questionId={questionId}
            title={`Permanently delete question ${questionId}?`}
            describeData={<>will be <strong>archived</strong> (kept in Archived Questions), then this question will be removed.</>}
            noDataText="No linked data on this question. It will be removed."
            note="This is permanent and cannot be undone. A snapshot is kept in History."
            actions={({ statsLoading }) => (
                <>
                    <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
                    <button
                        type="button"
                        className="btn"
                        style={{ background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' }}
                        onClick={doDelete}
                        disabled={busy || statsLoading}
                    >
                        {busy ? 'Deleting…' : 'Delete permanently'}
                    </button>
                </>
            )}
        />
    );
}
