import { useState, useEffect, useMemo } from 'react';
import reactSelectStyles from '../../utils/reactSelectStyles';
import Select from 'react-select';
import api, { getApiErrorMessage } from '../../api';
import { compareQuestions } from '../../utils/questionOrder';

// copia solo gli esempi su un'altra question

const modalOverlayStyle = {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000,
};


export default function CopyExamplesModal({ sourceQuestionId, onClose, onCopied }) {
    const [parameters, setParameters] = useState([]);
    const [allQuestions, setAllQuestions] = useState([]);
    const [dest, setDest] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [result, setResult] = useState(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const [p, q] = await Promise.all([
                    api.get('/api/admin/parameters'),
                    api.get('/api/admin/questions'),
                ]);
                if (cancelled) return;
                setParameters(p.data || []);
                setAllQuestions(q.data || []);
            } catch { /* ignore: il select di destinazione resta vuoto */ }
        })();
        return () => { cancelled = true; };
    }, []);

    const destOptions = useMemo(() => parameters
        .map(parameter => ({
            label: `${parameter.id} - ${parameter.name}`,
            options: allQuestions
                .filter(question => question.parameter_id === parameter.id && question.id !== sourceQuestionId)
                .sort(compareQuestions)
                .map(question => {
                    const text = (question.text || '').trim();
                    return { value: question.id, label: `${question.id} — ${text.length > 70 ? text.slice(0, 70) + '…' : text}` };
                }),
        }))
        .filter(group => group.options.length > 0), [parameters, allQuestions, sourceQuestionId]);

    const handleDestChange = async (option) => {
        setDest(option);
        setPreview(null);
        if (!option) return;
        setLoading(true);
        try {
            const res = await api.get(`/api/admin/questions/${sourceQuestionId}/copy-examples-preview`, {
                params: { dest_id: option.value },
            });
            setPreview(res.data);
        } catch (err) {
            setPreview({ error: getApiErrorMessage(err, 'Could not load the copy preview.') });
        } finally {
            setLoading(false);
        }
    };

    const handleConfirm = async () => {
        if (!dest || !preview || preview.error) return;
        setSubmitting(true);
        try {
            const res = await api.post(`/api/admin/questions/${sourceQuestionId}/copy-examples`, {
                dest_id: dest.value,
                change_note: note,
            });
            setResult(res.data);
        } catch (err) {
            alert(getApiErrorMessage(err, 'Copy failed.'));
        } finally {
            setSubmitting(false);
        }
    };

    if (result) {
        return (
            <div style={modalOverlayStyle}>
                <div className="card" style={{ width: '560px', maxWidth: '94vw', maxHeight: '88vh', overflowY: 'auto' }}>
                    <h3 style={{ marginTop: 0 }}>Examples copied</h3>
                    <div style={{
                        background: 'var(--surface-2)', border: '1px solid var(--border)',
                        borderRadius: '6px', padding: '0.7rem 0.9rem', marginBottom: '1rem', fontSize: 'var(--fs-1)', lineHeight: 1.5,
                    }}>
                        <div>
                            <strong>{result.examples_copied}</strong> example{result.examples_copied === 1 ? '' : 's'} copied
                            {' '}from <strong>{sourceQuestionId}</strong> to <strong>{dest?.value}</strong>
                            {' '}across <strong>{result.languages_processed}</strong> language{result.languages_processed === 1 ? '' : 's'}.
                        </div>
                        {result.duplicates_skipped > 0 && (
                            <div className="muted">{result.duplicates_skipped} identical example(s) were already present and were skipped.</div>
                        )}
                        {(result.languages_skipped || []).length > 0 && (
                            <div style={{ marginTop: '0.4rem' }}>
                                ⚠ Skipped (no answer in destination): <strong>{result.languages_skipped.join(', ')}</strong>
                            </div>
                        )}
                    </div>
                    <p className="muted" style={{ marginTop: 0 }}>
                        The source question was not modified: answers, motivations and its own examples are untouched.
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                            type="button"
                            className="btn btn--primary"
                            onClick={() => (onCopied ? onCopied(result) : onClose())}
                        >
                            Close
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div style={modalOverlayStyle}>
            <div className="card" style={{ width: '640px', maxWidth: '94vw', maxHeight: '88vh', overflowY: 'auto' }}>
                <h3 style={{ marginTop: 0 }}>Copy examples to another question</h3>
                <p style={{ fontSize: 'var(--fs-1)', lineHeight: 1.45 }}>
                    Copies the examples of <strong>{sourceQuestionId}</strong> into the destination question,
                    language by language. </p>
                <p>Languages where the destination has no answer are
                    skipped (an example must be attached to an answer).
                </p>

                <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                    <label style={{ fontWeight: 'var(--fw-bold)', display: 'block', marginBottom: '0.3rem' }}>
                        Destination question
                    </label>
                    <Select
                        isClearable
                        options={destOptions}
                        value={dest}
                        onChange={handleDestChange}
                        placeholder="Pick the destination question…"
                        noOptionsMessage={() => "No other question available"}
                        styles={reactSelectStyles}
                    />
                </div>

                {loading && <p className="muted">Loading preview…</p>}

                {!loading && preview && preview.error && (
                    <div className="alert alert-error" style={{ fontSize: 'var(--fs-md)' }}>{preview.error}</div>
                )}

                {!loading && preview && !preview.error && (
                    <>
                        {(preview.copyable || []).length === 0 && (preview.skipped || []).length === 0 ? (
                            <div className="alert alert-warning" style={{ fontSize: 'var(--fs-md)' }}>
                                This question has no examples to copy.
                            </div>
                        ) : (
                            <div style={{
                                background: 'var(--surface-2)', border: '1px solid var(--border)',
                                borderRadius: '6px', padding: '0.6rem 0.85rem', marginBottom: 'var(--form-field-mb, 1rem)', fontSize: 'var(--fs-md)',
                            }}>
                                <strong>{preview.copyable_examples_total}</strong> example{preview.copyable_examples_total === 1 ? '' : 's'} will be copied
                                {preview.duplicates_total > 0 && (
                                    <> · {preview.duplicates_total} already present (skipped)</>
                                )}.
                            </div>
                        )}

                        {(preview.copyable || []).length > 0 && (
                            <div style={{ border: '1px solid var(--border)', borderRadius: '6px', maxHeight: '200px', overflowY: 'auto', marginBottom: 'var(--form-field-mb, 1rem)' }}>
                                {preview.copyable.map((entry, index) => (
                                    <div key={entry.language_id} style={{
                                        padding: '0.45rem 0.7rem', fontSize: 'var(--fs-md)',
                                        borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                                        display: 'flex', justifyContent: 'space-between', gap: '0.5rem',
                                    }}>
                                        <span>{entry.language_name || entry.language_id} <span className="muted">({entry.language_id})</span></span>
                                        <span className="muted">
                                            {entry.examples_count - entry.duplicates_count} to copy
                                            {entry.duplicates_count > 0 && <> · {entry.duplicates_count} duplicate(s) skipped</>}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}

                        {(preview.skipped || []).length > 0 && (
                            <div className="alert alert-warning" style={{ fontSize: 'var(--fs-md)', marginBottom: 'var(--form-field-mb, 1rem)' }}>
                                <strong>Skipped languages</strong> (the destination has no answer to attach the examples to):{' '}
                                {preview.skipped.map(entry => `${entry.language_name || entry.language_id} (${entry.examples_count} ex)`).join(', ')}.
                            </div>
                        )}
                    </>
                )}

                <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                    <label style={{ fontWeight: 'var(--fw-bold)', display: 'block', marginBottom: '0.3rem' }}>
                        Change note (optional)
                    </label>
                    <textarea
                        rows="2"
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        placeholder="Optional note for the change history…"
                        style={{ width: '100%', padding: '0.4rem', borderColor: 'var(--border)', borderRadius: '4px' }}
                    />
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn" onClick={onClose} disabled={submitting}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="btn btn--primary"
                        onClick={handleConfirm}
                        disabled={
                            submitting || loading || !dest
                            || !preview || !!preview.error
                            || (preview.copyable_examples_total || 0) === 0
                        }
                    >
                        {submitting ? 'Copying…' : 'Copy examples'}
                    </button>
                </div>
            </div>
        </div>
    );
}
