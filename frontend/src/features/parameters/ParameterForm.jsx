import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, Link, useOutlet, useSearchParams } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../api';
import useFormDraft from '../../utils/useFormDraft';
import useUnsavedChangesGuard from '../../utils/useUnsavedChangesGuard';
import Drawer from '../../components/Drawer';
import DeactivateQuestionDialog from '../questions/DeactivateQuestionDialog';
import DeleteQuestionDialog from '../questions/DeleteQuestionDialog';
import usePresence from '../../utils/usePresence';
import { PresenceDot, PresencePill } from '../../components/Presence';
import { NoticeToggle } from '../../components/Notice';
import ConfirmDialog from '../../components/ConfirmDialog';
import { isStaleEditError, mergeDialogHeading, saveWithMerge, staleEditDialog } from '../../components/staleEditDialog';
import { changedLabels } from '../../utils/changedFields';

async function downloadBlob(request, fallbackName) {
    const res = await request;
    const contentDisposition = res.headers['content-disposition'] || '';
    const filenameMatch = contentDisposition.match(/filename="?([^";]+)"?/);
    const filename = filenameMatch ? filenameMatch[1] : fallbackName;
    const blob = new Blob([res.data]);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
}

const PARAMETER_DRAFT_FIELDS = [
    'name', 'short_description', 'long_description', 'admin_remarks',
    'implicational_condition', 'description_of_the_implicational_condition',
    'schema', 'param_type', 'level_of_comparison', 'needs_work',
];

const PARAMETER_FIELD_LABELS = {
    id: 'Parameter ID',
    position: 'Position',
    name: 'Name',
    schema: 'Schema',
    param_type: 'Type',
    level_of_comparison: 'Level',
    short_description: 'Short Description',
    long_description: 'Long Description',
    admin_remarks: 'Admin remarks',
    implicational_condition: 'Implicational Condition(s)',
    description_of_the_implicational_condition: 'Explanation of the Implicational Condition(s)',
    needs_work: 'Needs work',
};

const PARAMETER_FIELDS = Object.keys(PARAMETER_FIELD_LABELS);

const toParameterFormValues = (data) => {
    const values = { ...data };
    delete values.questions;
    delete values.change_logs;
    return values;
};

// confronto delle sezioni "da completare" che non dipende dall'ordine
const sectionsKey = (sections) => [...(sections || [])].sort().join(',');

function NeedsWorkToggle({ checked, onChange, title = 'Mark this section as still to be completed: the parameter gets a yellow dot in the list' }) {
    return <NoticeToggle kind="needs-work" on={checked} onChange={onChange} title={title} />;
}

export default function ParameterForm() {
    const { id } = useParams();
    const navigate = useNavigate();
    const isEditMode = Boolean(id);
    const outlet = useOutlet();
    const isDrawerOpen = !!outlet;

    const [initialData, setInitialData] = useState(null);
    const [formData, setFormData] = useState({
        id: '', name: '', position: 0, short_description: '',
        long_description: '',
        admin_remarks: '',
        implicational_condition: '',
        description_of_the_implicational_condition: '',
        is_active: true,
        schema: '', param_type: '', level_of_comparison: '',
        needs_work: [],
    });

    const [questions, setQuestions] = useState([]);
    const [usage, setUsage] = useState([]);
    const [error, setError] = useState('');
    const [syntaxError, setSyntaxError] = useState('');
    const [idWarning, setIdWarning] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [staleDialog, setStaleDialog] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);

    const [lookups, setLookups] = useState({ schemas: [], types: [], levels: [] });
    const [newLookupInputs, setNewLookupInputs] = useState({ schema: '', type: '', level: '' });

    const [changeNote, setChangeNote] = useState('');
    const [changeLogs, setChangeLogs] = useState([]);
    const [draftReady, setDraftReady] = useState(false);
    const [isTestEdit, setIsTestEdit] = useState(false);

    const { clearDraft } = useFormDraft({
        storageKey: `draft_parameter_${id || 'new'}`,
        formData,
        setFormData,
        fields: PARAMETER_DRAFT_FIELDS,
        baseline: initialData,
        onStaleDraft: (draftFields) => setStaleDialog(staleEditDialog({
            subject: 'parameter',
            changes: changedLabels(initialData, { ...initialData, ...draftFields }, PARAMETER_FIELD_LABELS),
            onDiscard: () => reloadForm(),
        })),
        enabled: draftReady,
    });

    const [showDeactivateModal, setShowDeactivateModal] = useState(false);
    const [deactivateForm, setDeactivateForm] = useState({ password: '', reason: '' });

    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const [schemasRes, typesRes, levelsRes] = await Promise.all([
                    api.get('/api/admin/parameters/lookups/schemas'),
                    api.get('/api/admin/parameters/lookups/types'),
                    api.get('/api/admin/parameters/lookups/levels')
                ]);
                setLookups({ schemas: schemasRes.data, types: typesRes.data, levels: levelsRes.data });

                if (isEditMode) {
                    const [paramRes, usageRes] = await Promise.all([
                        api.get(`/api/admin/parameters/${id}`),
                        api.get(`/api/admin/parameters/${id}/usage`)
                    ]);
                    const paramData = toParameterFormValues(paramRes.data);
                    setFormData(paramData);
                    setInitialData(paramData);
                    setQuestions(paramRes.data.questions || []);
                    setChangeLogs(paramRes.data.change_logs || []);
                    setUsage(usageRes.data || []);
                }
            } catch {
                setError('Error loading the data.');
            } finally {
                setDraftReady(true);
            }
        };
        fetchInitialData();
    }, [id, isEditMode, reloadKey]);

    // ricarica solo question e log
    const wasDrawerOpenRef = useRef(false);
    useEffect(() => {
        const wasOpen = wasDrawerOpenRef.current;
        wasDrawerOpenRef.current = isDrawerOpen;
        if (!wasOpen || isDrawerOpen || !isEditMode || !id) return;
        let cancelled = false;
        (async () => {
            try {
                const paramRes = await api.get(`/api/admin/parameters/${id}`);
                if (cancelled) return;
                setQuestions(paramRes.data.questions || []);
                setChangeLogs(paramRes.data.change_logs || []);
            } catch { /* ignore: la prossima azione lo riproverà */ }
        })();
        return () => { cancelled = true; };
    }, [isDrawerOpen, isEditMode, id]);

    useEffect(() => {
        const timer = setTimeout(async () => {
            if (formData.implicational_condition !== undefined && formData.implicational_condition.trim() !== '') {
                try {
                    // stesso controllo del salvataggio: sintassi, parametri citati, giri chiusi
                    const res = await api.post('/api/admin/parameters/validate-condition', {
                        condition: formData.implicational_condition,
                        param_id: isEditMode ? id : formData.id,
                    });
                    if (res.data.valid) {
                        setSyntaxError('');
                    } else {
                        setSyntaxError(res.data.error);
                    }
                } catch (err) {
                    console.error("Errore di validazione server", err);
                }
            } else {
                setSyntaxError('');
            }
        }, 500);

        return () => clearTimeout(timer);
    }, [formData.implicational_condition, formData.id, isEditMode, id]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    // l'id finisce nelle formule: solo lettere, cifre e _
    const handleIdChange = (e) => {
        const raw = e.target.value;
        const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '');
        if (cleaned !== raw) {
            const rejected = [...new Set(
                raw.split('').filter(char => !/[A-Za-z0-9_]/.test(char))
            )].map(char => (char === ' ' ? 'space' : `« ${char} »`)).join(', ');
            setIdWarning(`Character not allowed: ${rejected}. Use only letters, digits and underscore ( _ ).`);
        } else {
            setIdWarning('');
        }
        setFormData(prev => ({ ...prev, id: cleaned }));
    };

    const handleAddLookup = async (typeCategory, endpoint, inputKey) => {
        const valueToAdd = newLookupInputs[inputKey].trim();
        if (!valueToAdd) return;
        try {
            const res = await api.post(`/api/admin/parameters/lookups/${endpoint}`, { label: valueToAdd });
            setLookups(prev => ({ ...prev, [typeCategory]: [...prev[typeCategory], res.data] }));
            const field = inputKey === 'type' ? 'param_type' : (inputKey === 'level' ? 'level_of_comparison' : 'schema');
            setFormData(prev => ({ ...prev, [field]: res.data.label }));
            setNewLookupInputs(prev => ({ ...prev, [inputKey]: '' }));
        } catch { alert("Error adding lookup"); }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (syntaxError) {
            alert("Fix the errors in the implicational condition before saving!");
            return;
        }
        setIsSaving(true);
        try {
            const finalNote = isTestEdit ? `Test edit. ${changeNote}` : changeNote;
            const toPayload = (values) => ({ ...values, position: parseInt(values.position, 10), change_note: finalNote });
            if (isEditMode) {
                const result = await saveWithMerge({
                    values: formData,
                    base: initialData,
                    fields: PARAMETER_FIELDS,
                    save: (values, start) => api.put(`/api/admin/parameters/${id}`, { ...toPayload(values), expected_fingerprint: start?.fingerprint }),
                    loadCurrent: async () => toParameterFormValues((await api.get(`/api/admin/parameters/${id}`)).data),
                    applyMerge: (merged, current) => { setFormData(merged); setInitialData(current); },
                });
                if (!result.saved) {
                    setIsSaving(false);
                    setStaleDialog(staleEditDialog({
                        subject: 'parameter',
                        heading: mergeDialogHeading(result),
                        changes: [...new Set(result.fields.map(field => PARAMETER_FIELD_LABELS[field]))],
                        onDiscard: () => reloadForm(),
                    }));
                    return;
                }
            } else {
                await api.post('/api/admin/parameters', toPayload(formData));
            }
            clearDraft();
            navigate('/admin/parameters');
        } catch (err) {
            setIsSaving(false);
            if (isStaleEditError(err)) {
                const currentId = err.response.data.detail.current_id;
                setStaleDialog(staleEditDialog({
                    subject: 'parameter',
                    changes: changedLabels(initialData, formData, PARAMETER_FIELD_LABELS),
                    onDiscard: () => reloadForm(currentId),
                    keepLabel: 'Stay on page',
                }));
                return;
            }
            setError(err.response?.data?.detail || 'Error while saving.');
        }
    };

    const reloadForm = (currentId) => {
        clearDraft();
        setError('');
        if (currentId && currentId !== id) {
            navigate(`/admin/parameters/${currentId}/edit`);
            return;
        }
        setReloadKey(key => key + 1);
    };

    const handleDeleteLookup = async (kind, lookupId, label) => {
        const labels = { schemas: 'schema', types: 'type', levels: 'level' };
        if (!window.confirm(`Delete ${labels[kind]} "${label}"? This cannot be undone.`)) return;
        try {
            await api.delete(`/api/admin/parameters/lookups/${kind}/${lookupId}`);
            setLookups(prev => ({ ...prev, [kind]: prev[kind].filter(lookup => lookup.id !== lookupId) }));
            const fieldByKind = { schemas: 'schema', types: 'param_type', levels: 'level_of_comparison' };
            const field = fieldByKind[kind];
            if (field && formData[field] === label) {
                setFormData(prev => ({ ...prev, [field]: '' }));
            }
        } catch (err) {
            alert(err.response?.data?.detail || `Could not delete ${labels[kind]}.`);
        }
    };

    const handleDownloadParameterPdf = async () => {
        try {
            await downloadBlob(
                api.get(`/api/admin/parameters/${id}/pdf`, { responseType: 'blob' }),
                `Parameter_${id}.pdf`
            );
        } catch {
            alert('Error while downloading the PDF.');
        }
    };

    const handleDownloadChangelogPdf = async () => {
        try {
            await downloadBlob(
                api.get(`/api/admin/parameters/${id}/changelog-pdf`, { responseType: 'blob' }),
                `Parameter_${id}_changelog.pdf`
            );
        } catch {
            alert('Error while downloading the change history PDF.');
        }
    };

    const usedByActiveParams = usage.some(parameter => parameter.is_active);

    const handleToggleActiveClick = async (e) => {
        e.preventDefault();
        if (!isEditMode) return;

        if (formData.is_active) {
            if (usedByActiveParams) {
                alert("You cannot deactivate this parameter because it is mentioned in the implicational conditions of other active parameters (see sidebar).");
                return;
            }
            setShowDeactivateModal(true);
        } else {
            if(window.confirm("Do you want to reactivate this parameter?")) {
                try {
                    await api.post(`/api/admin/parameters/${id}/reactivate`);
                    setFormData(prev => ({ ...prev, is_active: true }));
                } catch (err) {
                    alert(err.response?.data?.detail || 'Error during reactivation');
                }
            }
        }
    };

    const submitDeactivation = async (e) => {
        e.preventDefault();
        try {
            await api.post(`/api/admin/parameters/${id}/deactivate`, deactivateForm);
            setShowDeactivateModal(false);
            setDeactivateForm({ password: '', reason: '' });
            setFormData(prev => ({ ...prev, is_active: false }));
            alert("Parameter successfully deactivated.");
        } catch (err) {
            alert(err.response?.data?.detail || "Error during deactivation. Is the password correct?");
        }
    };

    const [quickFillDialog, setQuickFillDialog] = useState(null);
    const [quickFillResult, setQuickFillResult] = useState('');
    const runQuickFill = async (questionId = null) => {
        const res = await api.post(
            `/api/admin/parameters/${id}/quick-fill-answers`,
            questionId ? { question_ids: [questionId] } : undefined,
        );
        const result = res.data || {};
        setQuickFillResult(
            `Quick-fill complete: ${result.created} answer(s) created, ` +
            `${result.skipped_existing} already answered, ` +
            `${result.languages_touched} language(s) touched. Recompute started in background.`
        );
    };
    const handleQuickFillQuestion = async (questionId) => {
        setQuickFillResult('');
        try {
            await runQuickFill(questionId);
        } catch (err) {
            setQuickFillResult(getApiErrorMessage(err, 'Could not quick-fill answers.'));
        }
    };
    const handleQuickFillAll = () => {
        if (!isEditMode || !id) return;
        const activeQuestions = questions.filter(question => question.is_active);
        if (activeQuestions.length === 0) {
            setQuickFillResult('No active questions in this parameter. Nothing to fill.');
            return;
        }
        setQuickFillResult('');
        setQuickFillDialog({
            title: `Quick-fill all questions of ${id}?`,
            message: (
                <>
                    Fills the missing answers in every language:
                    <ul style={{ margin: '0.5rem 0' }}>
                        <li>YES on stop questions</li>
                        <li>NO on the others</li>
                        <li>Existing answers are never overwritten</li>
                    </ul>
                    To fill a single question instead, use the ⚡ button next to it.
                </>
            ),
            confirmLabel: 'Quick-fill all',
            onConfirm: () => runQuickFill(),
        });
    };

    const [deactivateCandidate, setDeactivateCandidate] = useState(null);
    const [deleteCandidate, setDeleteCandidate] = useState(null);

    const presence = usePresence('parameter', id, isEditMode && !!id);

    const doToggleQuestionActive = async (questionId) => {
        try {
            await api.patch(`/api/admin/questions/${questionId}/toggle-active`);
            const paramRes = await api.get(`/api/admin/parameters/${id}`);
            setQuestions(paramRes.data.questions || []);
        } catch (err) {
            alert(err.response?.data?.detail || `Error while changing the question status.`);
        }
    };

    const handleToggleQuestionActive = async (questionId, currentStatus) => {
        if (!currentStatus) {
            if (!window.confirm(`Reactivate question ${questionId}? It will reappear in the form.`)) return;
            await doToggleQuestionActive(questionId);
            return;
        }
        setDeactivateCandidate(questionId);
    };

    const safeString = (val) => val === null || val === undefined ? '' : String(val);

    const [searchParams] = useSearchParams();
    const focusSection = searchParams.get('focus');
    const focusedRef = useRef(false);
    useEffect(() => {
        if (!initialData || !focusSection || focusedRef.current) return;
        focusedRef.current = true;
        const section = document.querySelector(`[data-needs-work-section="${CSS.escape(focusSection)}"]`);
        if (!section) return;
        section.scrollIntoView({ behavior: 'smooth', block: 'center' });
        section.querySelector('textarea, input[type="text"]')?.focus({ preventScroll: true });
    }, [initialData, focusSection]);

    const isFlagged = (section) => (formData.needs_work || []).includes(section);
    const toggleNeedsWork = (section) => {
        setFormData(prev => {
            const current = prev.needs_work || [];
            const next = current.includes(section) ? current.filter(item => item !== section) : [...current, section];
            return { ...prev, needs_work: next };
        });
    };
    const sectionHeaderStyle = { display: 'flex', alignItems: 'center', gap: '0.75rem' };
    const isDirty = isEditMode && initialData && (
        safeString(formData.id) !== safeString(initialData.id) ||
        safeString(formData.name) !== safeString(initialData.name) ||
        safeString(formData.position) !== safeString(initialData.position) ||
        safeString(formData.short_description) !== safeString(initialData.short_description) ||
        safeString(formData.long_description) !== safeString(initialData.long_description) ||
        safeString(formData.admin_remarks) !== safeString(initialData.admin_remarks) ||
        safeString(formData.implicational_condition) !== safeString(initialData.implicational_condition) ||
        safeString(formData.description_of_the_implicational_condition) !== safeString(initialData.description_of_the_implicational_condition) ||
        safeString(formData.schema) !== safeString(initialData.schema) ||
        safeString(formData.param_type) !== safeString(initialData.param_type) ||
        safeString(formData.level_of_comparison) !== safeString(initialData.level_of_comparison) ||
        sectionsKey(formData.needs_work) !== sectionsKey(initialData.needs_work)
    );

    const isCreatingDirty = !isEditMode && PARAMETER_DRAFT_FIELDS.some(field => {
        const value = formData[field];
        if (value === null || value === undefined || value === '') return false;
        if (Array.isArray(value)) return value.length > 0;
        if (typeof value === 'string') return value.trim().length > 0;
        return true;
    });

    // spento durante il submit
    useUnsavedChangesGuard((isDirty || isCreatingDirty) && !isSaving);

    const normalQuestions = questions.filter(question => !question.is_stop_question);
    const stopQuestions = questions.filter(question => question.is_stop_question);

    const questionRowStyle = {
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        gap: '0.75rem', padding: '0.6rem 0',
        borderBottom: '1px solid var(--border)'
    };

    return (
        <>
        <div {...presence.rootProps} className="container form-layout" style={{maxWidth: '1200px', marginTop: 'var(--form-page-top, 2rem)'}}>

            {showDeactivateModal && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
                    <div className="card" style={{ width: '400px', maxWidth: '92vw', padding: 'var(--modal-pad, 2rem)' }}>
                        <h3 style={{ color: 'var(--bad)', marginTop: 0 }}>Deactivate Parameter</h3>
                        <p className="small muted">Enter your admin password to confirm the operation.</p>
                        <form onSubmit={submitDeactivation}>
                            <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                                <label style={{ fontWeight: 'bold' }}>Admin Password</label>
                                <input type="password" required value={deactivateForm.password} onChange={e => setDeactivateForm({...deactivateForm, password: e.target.value})} style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)' }} />
                            </div>
                            <div style={{ marginBottom: '1.5rem' }}>
                                <label style={{ fontWeight: 'bold' }}>Reason (optional)</label>
                                <textarea rows="2" value={deactivateForm.reason} onChange={e => setDeactivateForm({...deactivateForm, reason: e.target.value})} style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)' }} />
                            </div>
                            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                                <button type="button" className="btn" onClick={() => setShowDeactivateModal(false)}>Cancel</button>
                                <button type="submit" className="btn btn--danger" style={{ background: 'var(--brand)', color: 'white' }}>Confirm Deactivation</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--form-col-gap, 1.5rem)', minWidth: 0 }}>
                <div className="card">
                    <header style={{
                        marginBottom: 'var(--form-card-header-mb, 1.5rem)',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        gap: '1rem', flexWrap: 'wrap',
                        ...(presence.others > 0 ? {
                            position: 'sticky',
                            top: 'var(--topbar-height)',
                            zIndex: 5,
                            marginBottom: 0,
                            paddingTop: '0.5rem',
                            paddingBottom: '0.75rem',
                            borderBottom: '1px solid var(--border)',
                            background: 'var(--surface)',
                        } : {}),
                    }}>
                        <h2 style={{margin: 0}}>{isEditMode ? `Edit Parameter: ${id}` : 'Add New Parameter'}</h2>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                            <PresencePill people={presence.people} title="Also editing this parameter right now. The yellow dot shows which field. If you both change the same field, one of you will be asked which version to keep." />
                            {isEditMode && (
                                <button
                                    type="button"
                                    onClick={handleDownloadParameterPdf}
                                    className="btn"
                                    title="Download a PDF detail report of this parameter"
                                >
                                    Download PDF
                                </button>
                            )}
                        </div>
                    </header>

                    {error && <div className="alert alert-error" style={{marginBottom: 'var(--form-field-mb, 1rem)'}}>{error}</div>}

                    <form onSubmit={handleSubmit}>
                        <div className="grid grid-2" style={{gap: 'var(--form-grid-gap, 1rem)', marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <div>
                                <label style={{fontWeight: 'bold'}}>Parameter ID<PresenceDot presence={presence.at('id')} /></label>
                                <input type="text" name="id" value={formData.id} onChange={handleIdChange} required maxLength={10} style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)', borderColor: idWarning ? 'var(--brand)' : 'inherit'}} />
                                {idWarning && <p style={{color: 'var(--brand)', fontSize: '0.85rem', marginTop: '0.4rem', fontWeight: 'bold'}}>{idWarning}</p>}
                            </div>
                            <div>
                                <label style={{fontWeight: 'bold'}}>Position<PresenceDot presence={presence.at('position')} /></label>
                                <input type="number" name="position" value={formData.position} onChange={handleChange} required style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)'}} />
                            </div>
                        </div>

                        {isEditMode && initialData && formData.id !== initialData.id && (
                            <div className="small" style={{ marginTop: '-0.4rem', marginBottom: 'var(--form-field-mb, 1rem)', fontSize: '0.75rem', lineHeight: 1.4, color: 'var(--warn-text)', background: 'var(--pill-warn-bg)', border: '1px solid color-mix(in oklab, var(--warn) 35%, var(--border))', borderRadius: '6px', padding: '0.5rem 0.7rem' }}>
                                The new ID must be unique, ≤ 10 characters and contain only letters, digits or underscore.
                            </div>
                        )}

                        <div style={{marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <label style={{fontWeight: 'bold'}}>Name<PresenceDot presence={presence.at('name')} /></label>
                            <input type="text" name="name" value={formData.name} onChange={handleChange} required style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)'}} />
                        </div>

                        <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--form-grid-gap, 1rem)', marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <LookupField
                                label="Schema"
                                name="schema"
                                presence={presence.at('schema')}
                                value={formData.schema}
                                items={lookups.schemas}
                                kind="schemas"
                                onChange={handleChange}
                                newInputValue={newLookupInputs.schema}
                                onNewInputChange={(v) => setNewLookupInputs({ ...newLookupInputs, schema: v })}
                                onAdd={() => handleAddLookup('schemas', 'schemas', 'schema')}
                                onDelete={handleDeleteLookup}
                            />
                            <LookupField
                                label="Type"
                                name="param_type"
                                presence={presence.at('param_type')}
                                value={formData.param_type}
                                items={lookups.types}
                                kind="types"
                                onChange={handleChange}
                                newInputValue={newLookupInputs.type}
                                onNewInputChange={(v) => setNewLookupInputs({ ...newLookupInputs, type: v })}
                                onAdd={() => handleAddLookup('types', 'types', 'type')}
                                onDelete={handleDeleteLookup}
                            />
                            <LookupField
                                label="Level"
                                name="level_of_comparison"
                                presence={presence.at('level_of_comparison')}
                                value={formData.level_of_comparison}
                                items={lookups.levels}
                                kind="levels"
                                onChange={handleChange}
                                newInputValue={newLookupInputs.level}
                                onNewInputChange={(v) => setNewLookupInputs({ ...newLookupInputs, level: v })}
                                onAdd={() => handleAddLookup('levels', 'levels', 'level')}
                                onDelete={handleDeleteLookup}
                            />
                        </div>

                        <div data-needs-work-section="short_description" style={{marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <div style={sectionHeaderStyle}>
                                <label style={{fontWeight: 'bold'}}>Short Description<PresenceDot presence={presence.at('short_description')} /></label>
                                <NeedsWorkToggle checked={isFlagged('short_description')} onChange={() => toggleNeedsWork('short_description')} />
                            </div>
                            <textarea name="short_description" value={formData.short_description} onChange={handleChange} rows="2" style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)'}} />
                        </div>

                        <div data-needs-work-section="long_description" style={{marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <div style={sectionHeaderStyle}>
                                <label style={{fontWeight: 'bold'}}>Long Description<PresenceDot presence={presence.at('long_description')} /></label>
                                <NeedsWorkToggle checked={isFlagged('long_description')} onChange={() => toggleNeedsWork('long_description')} />
                            </div>
                            <textarea name="long_description" value={formData.long_description || ''} onChange={handleChange} rows="4" style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)'}} placeholder="Extended description of the parameter (optional)" />
                        </div>

                        <div style={{marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <label style={{fontWeight: 'bold'}}>Admin remarks<PresenceDot presence={presence.at('admin_remarks')} /></label>
                            <textarea name="admin_remarks" value={formData.admin_remarks || ''} onChange={handleChange} rows="3" style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)'}} placeholder="Internal admin notes about this parameter (not shown to users, not exported)" />
                            <p className="small muted" style={{ marginTop: '0.3rem', fontSize: '0.78rem' }}>
                                Internal field for admins only — like the other fields, editing it requires a change note to save. Not included in the exported Excel files.
                            </p>
                        </div>

                        <div data-needs-work-section="implicational_condition" style={{marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <div style={sectionHeaderStyle}>
                                <label style={{fontWeight: 'bold'}}>Implicational Condition(s)<PresenceDot presence={presence.at('implicational_condition')} /></label>
                                <NeedsWorkToggle checked={isFlagged('implicational_condition')} onChange={() => toggleNeedsWork('implicational_condition')} />
                            </div>
                            <input
                                type="text"
                                name="implicational_condition"
                                value={formData.implicational_condition || ''}
                                onChange={handleChange}
                                placeholder="e.g. (+FGM | -ABC)"
                                style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)', borderColor: syntaxError ? 'var(--brand)' : 'inherit'}}
                            />
                            {syntaxError && <p style={{color: 'var(--brand)', fontSize: '0.85rem', marginTop: '0.4rem', fontWeight: 'bold'}}>{syntaxError}</p>}
                        </div>

                        <div data-needs-work-section="description_of_the_implicational_condition" style={{marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                            <div style={sectionHeaderStyle}>
                                <label style={{fontWeight: 'bold'}}>Explanation of the Implicational Condition(s)<PresenceDot presence={presence.at('description_of_the_implicational_condition')} /></label>
                                <NeedsWorkToggle checked={isFlagged('description_of_the_implicational_condition')} onChange={() => toggleNeedsWork('description_of_the_implicational_condition')} />
                            </div>
                            <textarea name="description_of_the_implicational_condition" value={formData.description_of_the_implicational_condition || ''} onChange={handleChange} rows="3" style={{width: '100%', padding: 'var(--form-input-pad, 0.5rem)'}} placeholder="Textual explanation (optional)" />
                        </div>

                        {isEditMode && (
                            <div style={{
                                marginBottom: 'var(--form-col-gap, 1.5rem)',
                                ...(isDirty ? {
                                    background: 'var(--pill-warn-bg)',
                                    padding: 'var(--form-box-pad-lg, 1.5rem)',
                                    borderRadius: '8px',
                                    border: '1px solid color-mix(in oklab, var(--warn) 35%, var(--border))',
                                } : {}),
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', marginBottom: '0.5rem' }}>
                                    <h4 style={{ margin: 0, color: isDirty ? 'var(--warn-text)' : 'inherit' }}>
                                        {isDirty ? 'Changes Detected' : 'Brief summary of changes'}
                                    </h4>
                                    <button
                                        type="button"
                                        className="btn btn--small"
                                        onClick={handleDownloadChangelogPdf}
                                        title="Download the change history of this parameter as PDF"
                                    >
                                        Download PDF
                                    </button>
                                </div>
                                <p style={{ color: isDirty ? 'var(--warn-text)' : 'var(--text-muted)', marginBottom: 'var(--form-field-mb, 1rem)', fontSize: '0.9rem' }}>
                                    {isDirty
                                        ? 'You have modified this parameter. You must enter a reason in order to save.'
                                        : 'No changes detected. Edit at least one field to enable saving and to add a note.'}
                                </p>

                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'var(--form-grid-gap, 1.5rem)' }}>
                                    <div>
                                        <textarea
                                            value={changeNote}
                                            onChange={e => setChangeNote(e.target.value)}
                                            rows="4"
                                            placeholder="Describe the reason for the change..."
                                            disabled={!isDirty}
                                            style={{
                                                width: '100%',
                                                padding: '0.5rem',
                                                borderColor: (isDirty && !changeNote.trim()) ? 'var(--brand)' : 'var(--border)',
                                                borderRadius: '4px',
                                                cursor: !isDirty ? 'not-allowed' : 'text',
                                                opacity: !isDirty ? 0.7 : 1
                                            }}
                                        />
                                        <label
                                            style={{
                                                display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                                                marginTop: '0.5rem', fontSize: '0.82rem',
                                                opacity: !isDirty ? 0.5 : 1,
                                                cursor: !isDirty ? 'not-allowed' : 'pointer',
                                                color: !isDirty ? 'var(--text)' : (isTestEdit ? 'var(--warn-text)' : 'var(--text)'),
                                            }}
                                            title="If checked, this entry will be excluded from change history (dashboard, panel, PDF)"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isTestEdit}
                                                disabled={!isDirty}
                                                onChange={e => setIsTestEdit(e.target.checked)}
                                            />
                                            <span>Minor change</span>
                                        </label>
                                        {isTestEdit && isDirty && (
                                            <div style={{
                                                marginTop: '0.4rem', fontSize: '0.72rem',
                                                color: 'var(--warn-text)', fontStyle: 'italic',
                                            }}>
                                                This entry will be hidden from change history.
                                            </div>
                                        )}
                                    </div>

                                    <div style={{ maxHeight: '130px', overflowY: 'auto' }}>
                                        <h5 style={{ marginTop: 0, marginBottom: '0.5rem' }}>Latest Recorded Changes</h5>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                            {changeLogs
                                                .filter(log => !log.change_note.startsWith("Test edit") && !log.change_note.startsWith("DEACTIVATED"))
                                                .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                                                .map(log => (
                                                    <div key={log.id} style={{ fontSize: '0.8rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.25rem' }}>
                                                        <strong style={{ color: 'var(--link)' }}>{new Date(log.created_at).toLocaleDateString()}</strong>: {log.change_note}
                                                    </div>
                                                ))
                                            }
                                            {changeLogs.filter(log => !log.change_note.startsWith("Test edit") && !log.change_note.startsWith("DEACTIVATED")).length === 0 && (
                                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No recent changes recorded.</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                            <button
                                type="submit"
                                className="btn btn--primary"
                                disabled={isEditMode && (!isDirty || !changeNote.trim())}
                            >
                                Save Parameter
                            </button>
                            <Link to="/admin/parameters" className="btn">Cancel</Link>
                        </div>
                    </form>
                </div>

                {isEditMode && (
                    <div className="card" data-presence-section="questions" data-needs-work-section="questions">
                        <div style={sectionHeaderStyle}>
                            <h3>Questions<PresenceDot presence={presence.at('questions')} /></h3>
                            <NeedsWorkToggle
                                checked={isFlagged('questions')}
                                onChange={() => toggleNeedsWork('questions')}
                                title="Mark the questions as still to be completed. Saved with the parameter: use Save Parameter above"
                            />
                        </div>
                        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'var(--form-grid-gap, 1.5rem)', marginTop: 'var(--form-field-mb, 1rem)' }}>
                            <div style={{ minWidth: 0 }}>
                                <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Questions</label>
                                {normalQuestions.length > 0 ? (
                                    <div>
                                        {normalQuestions.map(question => (
                                            <div key={question.id} style={{ ...questionRowStyle, opacity: question.is_active ? 1 : 0.5 }}>
                                                <div style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' }}>
                                                    <span style={{ fontWeight: 600, marginRight: '0.5rem' }}>{question.id}</span>
                                                    <span>{question.text} {question.is_active ? '' : '(Inactive)'}</span>
                                                </div>
                                                <div style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.4rem' }}>
                                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                    {question.is_active && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleQuickFillQuestion(question.id)}
                                                            disabled={!formData.is_active}
                                                            className="btn btn--small"
                                                            title={formData.is_active ? 'Quick-fill blank answers for this question' : 'Parameter is deactivated'}
                                                            aria-label={`Quick-fill blank answers for question ${question.id}`}
                                                        >
                                                            ⚡
                                                        </button>
                                                    )}
                                                    <Link to={`/admin/parameters/${id}/edit/questions/${encodeURIComponent(question.id)}/edit`} className="btn btn--small">Edit</Link>
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleQuestionActive(question.id, question.is_active)}
                                                        className={`btn btn--small ${question.is_active ? 'btn--danger' : ''}`}
                                                        style={{ color: question.is_active ? 'var(--brand)' : 'var(--ok)', borderColor: question.is_active ? 'var(--brand)' : 'var(--ok)' }}
                                                    >
                                                        {question.is_active ? 'Deactivate' : 'Reactivate'}
                                                    </button>
                                                    {!question.is_active && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setDeleteCandidate(question.id)}
                                                            className="btn btn--small btn--danger"
                                                            style={{ color: 'var(--brand)', borderColor: 'var(--brand)' }}
                                                            title="Delete permanently (linked data is archived first)"
                                                            aria-label={`Delete question ${question.id} permanently`}
                                                        >
                                                            🗑
                                                        </button>
                                                    )}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div style={{ ...questionRowStyle, justifyContent: 'center' }}><span className="muted">No questions</span></div>
                                )}
                            </div>

                            <div style={{ minWidth: 0 }}>
                                <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Stop questions</label>
                                {stopQuestions.length > 0 ? (
                                    <div>
                                        {stopQuestions.map(question => (
                                            <div key={question.id} style={{ ...questionRowStyle, opacity: question.is_active ? 1 : 0.5 }}>
                                                <div style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' }}>
                                                    <span style={{ fontWeight: 600, marginRight: '0.5rem' }}>{question.id}</span>
                                                    <span>{question.text} {question.is_active ? '' : '(Inactive)'}</span>
                                                </div>
                                                <div style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.4rem' }}>
                                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                    {question.is_active && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleQuickFillQuestion(question.id)}
                                                            disabled={!formData.is_active}
                                                            className="btn btn--small"
                                                            title={formData.is_active ? 'Quick-fill blank answers for this question' : 'Parameter is deactivated'}
                                                            aria-label={`Quick-fill blank answers for question ${question.id}`}
                                                        >
                                                            ⚡
                                                        </button>
                                                    )}
                                                    <Link to={`/admin/parameters/${id}/edit/questions/${encodeURIComponent(question.id)}/edit`} className="btn btn--small">Edit</Link>
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleQuestionActive(question.id, question.is_active)}
                                                        className={`btn btn--small ${question.is_active ? 'btn--danger' : ''}`}
                                                        style={{ color: question.is_active ? 'var(--brand)' : 'var(--ok)', borderColor: question.is_active ? 'var(--brand)' : 'var(--ok)' }}
                                                    >
                                                        {question.is_active ? 'Deactivate' : 'Reactivate'}
                                                    </button>
                                                    {!question.is_active && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setDeleteCandidate(question.id)}
                                                            className="btn btn--small btn--danger"
                                                            style={{ color: 'var(--brand)', borderColor: 'var(--brand)' }}
                                                            title="Delete permanently (linked data is archived first)"
                                                            aria-label={`Delete question ${question.id} permanently`}
                                                        >
                                                            🗑
                                                        </button>
                                                    )}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div style={{ ...questionRowStyle, justifyContent: 'center' }}><span className="muted">No stop questions</span></div>
                                )}
                            </div>
                        </div>

                        <div style={{
                            marginTop: 'var(--form-col-gap, 1.5rem)',
                            display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap',
                        }}>
                            <button
                                type="button"
                                onClick={handleQuickFillAll}
                                disabled={!formData.is_active}
                                className="btn"
                                title={formData.is_active ? 'Quick-fill blank answers for all questions' : 'Parameter is deactivated'}
                            >
                                ⚡ Quick fill all questions
                            </button>
                        </div>
                        {quickFillResult && (
                            <p className="small muted" style={{ margin: '0.5rem 0 0', textAlign: 'right' }}>{quickFillResult}</p>
                        )}

                        <div style={{ marginTop: 'var(--form-field-mb, 1rem)', textAlign: 'right' }}>
                            <Link to={`/admin/parameters/${id}/edit/questions/add`} className="btn btn--primary">
                                Add a new question
                            </Link>
                        </div>
                    </div>
                )}
            </div>

            <aside>
                <div className="card" style={{position: 'sticky', top: '2rem'}}>
                    <div style={{display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: 'var(--form-section-gap, 2.5rem)'}}>
                        <span className={`status ${formData.is_active ? 'ok' : 'bad'}`}>
                            {formData.is_active ? 'Active' : 'Disabled'}
                        </span>
                        {isEditMode && (
                            <button
                                type="button"
                                onClick={handleToggleActiveClick}
                                className={`btn btn--small ${usedByActiveParams && formData.is_active ? 'btn--disabled' : ''}`}
                                style={{ marginLeft: 'auto' }}
                                title={usedByActiveParams ? "Locked: used in the conditions of active parameters" : ""}
                            >
                                {formData.is_active ? 'Deactivate Parameter...' : 'Reactivate Parameter'}
                            </button>
                        )}
                        {usedByActiveParams && formData.is_active && (
                            <span style={{ flexBasis: '100%', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Locked by dependencies</span>
                        )}
                    </div>

                    <h3>Where Used</h3>
                    <p className="small muted" style={{marginBottom: 'var(--form-field-mb, 1rem)'}}>
                        Other parameters that depend on this one.
                    </p>

                    <div style={{display: 'flex', flexDirection: 'column', gap: '0.5rem'}}>
                        {usage.map(parameter => (
                            <Link key={parameter.id} to={`/admin/parameters/${parameter.id}/edit`} style={{padding: '0.4rem 0', fontSize: '0.85rem', textDecoration: 'none', borderBottom: '1px solid var(--border)'}}>
                                <strong>{parameter.id}</strong>: {parameter.name}
                                {!parameter.is_active && <span className="muted"> (Inactive)</span>}
                            </Link>
                        ))}
                        {usage.length === 0 && <p className="muted italic small">Not used by other parameters.</p>}
                    </div>
                </div>
            </aside>
        </div>

        {staleDialog && <ConfirmDialog config={staleDialog} onClose={() => setStaleDialog(null)} />}
        {quickFillDialog && <ConfirmDialog config={quickFillDialog} onClose={() => setQuickFillDialog(null)} />}

        {deactivateCandidate && (
            <DeactivateQuestionDialog
                questionId={deactivateCandidate}
                onClose={() => setDeactivateCandidate(null)}
                onDeactivated={async () => {
                    setDeactivateCandidate(null);
                    const paramRes = await api.get(`/api/admin/parameters/${id}`);
                    setQuestions(paramRes.data.questions || []);
                }}
            />
        )}

        {deleteCandidate && (
            <DeleteQuestionDialog
                questionId={deleteCandidate}
                onClose={() => setDeleteCandidate(null)}
                onDeleted={async () => {
                    setDeleteCandidate(null);
                    const paramRes = await api.get(`/api/admin/parameters/${id}`);
                    setQuestions(paramRes.data.questions || []);
                }}
            />
        )}

        <Drawer
            open={isDrawerOpen}
            onClose={() => navigate(`/admin/parameters/${id}/edit`)}
            ariaLabel="Edit question"
        >
            {outlet}
        </Drawer>
        </>
    );
}

function LookupField({
    label, name, value, items, kind, presence,
    onChange, newInputValue, onNewInputChange, onAdd, onDelete,
}) {
    const [manageOpen, setManageOpen] = useState(false);
    return (
        <div>
            <label style={{ fontWeight: 'bold' }}>{label}<PresenceDot presence={presence} /></label>
            <select name={name} value={value} onChange={onChange} style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)', marginBottom: '0.5rem' }}>
                <option value="">-- Select --</option>
                {items.map(item => <option key={item.id} value={item.label}>{item.label}</option>)}
            </select>
            <div style={{ display: 'flex', gap: '0.25rem' }}>
                <input
                    type="text"
                    placeholder="New..."
                    value={newInputValue}
                    onChange={(e) => onNewInputChange(e.target.value)}
                    style={{ flex: 1, padding: '0.25rem' }}
                />
                <button type="button" onClick={onAdd} className="btn btn--small">+</button>
                <button
                    type="button"
                    onClick={() => setManageOpen(open => !open)}
                    className="btn btn--small"
                    title={manageOpen ? "Hide manage panel" : "Manage existing entries"}
                    style={{ padding: '0.25rem 0.45rem' }}
                >
                    ⚙
                </button>
            </div>
            {manageOpen && (
                <div style={{
                    marginTop: '0.4rem',
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '4px',
                    maxHeight: '160px',
                    overflowY: 'auto',
                }}>
                    {items.length === 0 ? (
                        <div style={{ padding: '0.4rem 0.5rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            No entries.
                        </div>
                    ) : items.map(item => (
                        <div key={item.id} style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.3rem 0.5rem',
                            fontSize: '0.8rem',
                            borderBottom: '1px solid var(--border)',
                        }}>
                            <span>{item.label}</span>
                            <button
                                type="button"
                                onClick={() => onDelete(kind, item.id, item.label)}
                                title={`Delete "${item.label}"`}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer',
                                    color: 'var(--text-muted)',
                                    fontSize: '0.85rem',
                                    padding: '0 0.25rem',
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--brand)'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted)'; }}
                            >
                                🗑
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}