import { useState, useEffect, useMemo } from 'react';
import api from '../../api';
import QuestionRow from './QuestionRow';
import { questionNotices } from '../../components/notices';
import usePresence from '../../utils/usePresence';
import { PresenceDot, PresencePill } from '../../components/Presence';
import ConfirmDialog from '../../components/ConfirmDialog';
import { isStaleEditError, staleEditDialog } from '../../components/staleEditDialog';
import { mergeFields } from '../../utils/changedFields';

const buildInitialAnswers = (parameter) => {
    const initial = {};
    parameter.questions.forEach(question => {
        const answer = question.answer || {};
        initial[question.id] = {
            question_id: question.id,
            response_text: answer.response_text || '',
            comments: answer.comments || '',
            internal_variation: !!answer.internal_variation,
            motivation_ids: answer.motivation_ids || [],
            examples: answer.examples ? answer.examples.map(example => ({ ...example, tempId: example.id || Math.random() })) : []
        };
    });
    return initial;
};

const BLOCKING_ANSWER_ERRORS = ['missing_examples', 'internal_variation_not_allowed'];

const ANSWER_PART_LABELS = {
    response_text: 'answer',
    comments: 'comment',
    internal_variation: 'internal variation',
    motivation_ids: 'motivations',
    examples: 'examples',
};

// JSON stabile per capire se ci sono modifiche
const stableStringify = (value) => JSON.stringify(value, (key, val) => {
    if (key === 'tempId') return undefined;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
        const sorted = {};
        Object.keys(val).sort().forEach(nestedKey => { sorted[nestedKey] = val[nestedKey]; });
        return sorted;
    }
    return val;
});

const ANSWER_FIELDS = Object.keys(ANSWER_PART_LABELS);

const contentOnly = (value) => JSON.stringify(value, (key, val) => {
    if (key === 'tempId' || key === 'id') return undefined;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
        const sorted = {};
        Object.keys(val).sort().forEach(nestedKey => { sorted[nestedKey] = val[nestedKey]; });
        return sorted;
    }
    return val;
});
const sameContent = (a, b) => contentOnly(a) === contentOnly(b);

const hasText = (example) => (example.textarea || '').trim() !== '';
const breaksSaveRules = (answer) =>
    (['yes', 'unsure'].includes(answer.response_text) && answer.examples.filter(hasText).length < 2)
    || (answer.internal_variation && !['yes', 'no'].includes(answer.response_text));

const changedParts = (before, after) => ANSWER_FIELDS
    .filter(field => !sameContent(after[field], before[field]))
    .map(field => ANSWER_PART_LABELS[field]);

const describeChanges = (base, answers) => Object.keys(answers).flatMap(questionId => {
    const parts = changedParts(base[questionId], answers[questionId]);
    return parts.length > 0 ? [`${questionId}: ${parts.join(', ')}`] : [];
});

const mergeAnswers = (base, mine, current) => {
    const merged = {};
    const newBase = {};
    const conflicts = [];
    Object.keys(mine).forEach(questionId => {
        const baseAnswer = base[questionId];
        const theirs = current[questionId] || baseAnswer;
        const result = mergeFields(baseAnswer, mine[questionId], theirs, ANSWER_FIELDS, sameContent);
        merged[questionId] = result.merged;
        newBase[questionId] = theirs;
        const mineChanged = !sameContent(mine[questionId], baseAnswer);
        const theirsChanged = !sameContent(theirs, baseAnswer);
        if (result.conflicts.length > 0) {
            conflicts.push(`${questionId}: ${result.conflicts.map(field => ANSWER_PART_LABELS[field]).join(', ')}`);
        } else if (mineChanged && theirsChanged && breaksSaveRules(result.merged)) {
            conflicts.push(`${questionId}: ${changedParts(baseAnswer, mine[questionId]).join(', ')}`);
        }
    });
    return { merged, newBase, conflicts };
};

export default function ParameterBlock({
    parameter, langId, onSaved, onReload, focusRequest = null,
    isAdmin = false, onAdminNoteDirtyChange, onBlockDirtyChange, notices = [],
}) {
    const [isSaving, setIsSaving] = useState(false);
    const [saveCount, setSaveCount] = useState(0);
    const [staleDialog, setStaleDialog] = useState(null);

    const presence = usePresence('language_parameter', `${langId}:${parameter.id}`);

    // si salva insieme al blocco
    const initialAdminNote = parameter.admin_note || '';
    const [adminNote, setAdminNote] = useState(initialAdminNote);
    const [savedAdminNote, setSavedAdminNote] = useState(initialAdminNote);
    const [adminNoteOpen, setAdminNoteOpen] = useState(initialAdminNote.length > 0);
    const adminNoteDirty = isAdmin && adminNote !== savedAdminNote;

    useEffect(() => {
        onAdminNoteDirtyChange && onAdminNoteDirtyChange(adminNoteDirty);
    }, [adminNoteDirty, onAdminNoteDirtyChange]);

    const [localAnswers, setLocalAnswers] = useState(() => buildInitialAnswers(parameter));

    const [savedAnswers, setSavedAnswers] = useState(() => buildInitialAnswers(parameter));
    const blockDirty = useMemo(
        () => stableStringify(localAnswers) !== stableStringify(savedAnswers),
        [localAnswers, savedAnswers]
    );

    useEffect(() => {
        onBlockDirtyChange && onBlockDirtyChange(blockDirty);
    }, [blockDirty, onBlockDirtyChange]);

    // rileva salvataggi concorrenti
    const [blockLastModified, setBlockLastModified] = useState(parameter.last_modified || null);

    const [highlightedQuestionId, setHighlightedQuestionId] = useState(null);
    const [handledFocusRequest, setHandledFocusRequest] = useState(null);
    const [scrollQuestionId, setScrollQuestionId] = useState(null);
    if (focusRequest && focusRequest !== handledFocusRequest) {
        setHandledFocusRequest(focusRequest);
        if (parameter.questions.some((q) => q.id === focusRequest.questionId)) {
            setScrollQuestionId(focusRequest.questionId);
        }
    }
    useEffect(() => {
        if (!highlightedQuestionId) return;
        const timer = setTimeout(() => setHighlightedQuestionId(null), 3000);
        return () => clearTimeout(timer);
    }, [highlightedQuestionId]);

    const updateAnswer = (questionId, newData) => {
        setLocalAnswers(prev => ({ ...prev, [questionId]: { ...prev[questionId], ...newData } }));
    };

    const postBlock = (state) => {
        const payload = {
            answers: Object.values(state.answers),
            expected_last_modified: state.lastModified,
            opened_at: parameter.opened_at,
        };
        if (isAdmin) {
            payload.admin_note = state.note;
        }
        return api.post(`/api/languages/${langId}/parameters/${parameter.id}/save_block`, payload);
    };

    const mergeWithCurrent = async (state) => {
        const res = await api.get(`/api/languages/${langId}/parameters/${parameter.id}/block`);
        const fresh = res.data.parameter;
        const { merged, newBase, conflicts } = mergeAnswers(state.base, state.answers, buildInitialAnswers(fresh));
        const currentNote = fresh.admin_note || '';
        const note = mergeFields({ note: state.baseNote }, { note: state.note }, { note: currentNote }, ['note']);
        if (isAdmin && note.conflicts.length > 0) {
            conflicts.push('Admin notes');
        }
        setLocalAnswers(merged);
        setSavedAnswers(newBase);
        setBlockLastModified(fresh.last_modified || null);
        if (isAdmin) {
            setAdminNote(note.merged.note);
            setSavedAdminNote(currentNote);
        }
        return {
            state: { answers: merged, base: newBase, note: note.merged.note, baseNote: currentNote, lastModified: fresh.last_modified || null },
            conflicts,
        };
    };

    const handleFinalSave = async () => {
        setIsSaving(true);
        let state = { answers: localAnswers, base: savedAnswers, note: adminNote, baseNote: savedAdminNote, lastModified: blockLastModified };
        try {
            for (let attempt = 0; ; attempt += 1) {
                try {
                    const res = await postBlock(state);
                    setBlockLastModified(res.data?.last_modified || state.lastModified);
                    if (isAdmin) {
                        setSavedAdminNote(state.note);
                    }
                    setSavedAnswers(state.answers);
                    setSaveCount(count => count + 1);
                    onSaved();
                    return;
                } catch (err) {
                    if (!isStaleEditError(err)) throw err;
                    const result = await mergeWithCurrent(state);
                    state = result.state;
                    if (result.conflicts.length > 0 || attempt >= 1) {
                        const noteChanged = isAdmin && state.note !== state.baseNote;
                        const changes = result.conflicts.length > 0
                            ? result.conflicts
                            : [...describeChanges(state.base, state.answers), ...(noteChanged ? ['Admin notes'] : [])];
                        setStaleDialog(staleEditDialog({
                            subject: 'block',
                            changes,
                            heading: result.conflicts.length > 0 ? 'Changed by you and by the other user:' : 'Your unsaved changes:',
                            onDiscard: onReload,
                        }));
                        return;
                    }
                }
            }
        } catch (err) {
            if (err.response?.status === 409) {
                const detail = err.response?.data?.detail;
                alert(detail?.message || detail || "Conflict: reload the page.");
                return;
            }
            const detail = err.response?.data?.detail;
            if (err.response?.status === 400 && detail && typeof detail === 'object' && BLOCKING_ANSWER_ERRORS.includes(detail.code)) {
                alert(detail.message);
                setHighlightedQuestionId(detail.question_id);
                return;
            }
            alert(typeof detail === 'string' ? detail : "Error while saving the block.");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <section {...presence.rootProps} className="card parameter-block" style={{ padding: 0 }}>
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: '1rem', flexWrap: 'wrap',
                borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem',
                ...(presence.others > 0 ? {
                    position: 'sticky',
                    top: 'var(--topbar-height)',
                    zIndex: 5,
                    paddingTop: '0.5rem',
                    background: 'var(--bg)',
                } : {}),
            }}>
                <h3 style={{ margin: 0 }}>
                    {parameter.id} — {parameter.name}
                </h3>
                <PresencePill people={presence.people}
                    title="Also working on this parameter for this language right now. The yellow dot shows where. If you both change the same part, one of you will be asked which version to keep."
                />
            </div>
            <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{parameter.short_description}</p>

            {isAdmin && (
                <div data-presence-section="admin-note" style={{ marginTop: 'var(--form-field-mb, 1rem)' }}>
                    <button
                        type="button"
                        onClick={() => setAdminNoteOpen(open => !open)}
                        style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            padding: '0.55rem 0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            cursor: 'pointer',
                            color: 'var(--text)',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                        }}
                        aria-expanded={adminNoteOpen}
                    >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{
                                fontSize: '0.7rem',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px',
                                color: 'var(--text-muted)',
                            }}>
                                Admin notes
                            </span>
                            <PresenceDot presence={presence.at('admin-note')} />
                            {savedAdminNote && !adminNoteDirty && (
                                <span className="status ok" style={{ fontSize: '0.7rem', padding: '0.1rem 0.45rem' }}>
                                    saved
                                </span>
                            )}
                            {adminNoteDirty && (
                                <span className="status warn" style={{ fontSize: '0.7rem', padding: '0.1rem 0.45rem' }}>
                                    unsaved
                                </span>
                            )}
                        </span>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            {adminNoteOpen ? '▴' : '▾'}
                        </span>
                    </button>
                    {adminNoteOpen && (
                        <div style={{ padding: '0 0.85rem 0.85rem 0.85rem' }}>
                            <textarea
                                rows={3}
                                value={adminNote}
                                onChange={(e) => setAdminNote(e.target.value)}
                                disabled={isSaving}
                                placeholder="Free-text note visible only to admins. Not exported to users."
                                style={{
                                    width: '100%',
                                    padding: 'var(--form-input-pad, 0.5rem)',
                                    fontSize: '0.85rem',
                                    resize: 'vertical',
                                    fontFamily: 'inherit',
                                }}
                            />

                        </div>
                    )}
                </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--form-grid-gap, 1rem)', marginTop: 'var(--form-col-gap, 1.5rem)' }}>
                {parameter.questions.map(question => (
                    <QuestionRow
                        key={question.id}
                        question={question}
                        value={localAnswers[question.id]}
                        onChange={(newData) => updateAnswer(question.id, newData)}
                        currentLangId={langId}
                        isHighlighted={highlightedQuestionId === question.id}
                        scrollRequest={scrollQuestionId === question.id ? focusRequest : null}
                        isAdmin={isAdmin}
                        saveCount={saveCount}
                        notices={questionNotices(notices, question.id)}
                        presence={presence.at(question.id)}
                    />
                ))}
            </div>

            <div
                className="card parameter-finalize-sticky"
                style={{
                    marginTop: 'var(--form-col-gap, 2rem)',
                    marginLeft: 'auto',
                    marginRight: 'calc(3.5rem + var(--form-box-pad-lg, 1.5rem))',
                    width: 'fit-content',
                    maxWidth: 'calc(100% - 3.5rem - var(--form-box-pad-lg, 1.5rem))',
                    padding: '0.85rem 1rem',
                    border: '1px solid var(--border)',
                    position: 'sticky',
                    bottom: '0.75rem',
                    zIndex: 10,
                    background: 'color-mix(in oklab, var(--surface) 75%, transparent)',
                    backdropFilter: 'blur(10px)',
                    WebkitBackdropFilter: 'blur(10px)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem',
                }}
            >
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: '0.75rem',
                    flexWrap: 'wrap',
                }}>
                    <button
                        className="btn btn--ok"
                        onClick={handleFinalSave}
                        disabled={isSaving}
                        style={{ minWidth: '180px', background: 'var(--ok-solid)', borderColor: 'color-mix(in oklab, var(--ok-solid) 75%, black)', color: '#fff' }}
                    >
                        {isSaving ? 'Saving...' : 'Save → Next'}
                    </button>
                </div>
            </div>

            {staleDialog && <ConfirmDialog config={staleDialog} onClose={() => setStaleDialog(null)} />}
        </section>
    );
}