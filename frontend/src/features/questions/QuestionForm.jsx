import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import reactSelectStyles from '../../utils/reactSelectStyles';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import Select, { components as RSComponents } from 'react-select';
import CreatableSelect from 'react-select/creatable';
import api, { getApiErrorMessage } from '../../api';
import useFormDraft from '../../utils/useFormDraft';
import useUnsavedChangesGuard from '../../utils/useUnsavedChangesGuard';
import usePresence from '../../utils/usePresence';
import { PresenceDot, PresencePill } from '../../components/Presence';
import ConfirmDialog from '../../components/ConfirmDialog';
import ChangeNote from '../../components/ChangeNote';
import ActiveStatus from '../../components/ActiveStatus';
import DeactivateQuestionDialog from './DeactivateQuestionDialog';
import DeleteQuestionDialog from './DeleteQuestionDialog';
import { LinkedDataSummary } from './QuestionDataDialog';
import { isStaleEditError, mergeDialogHeading, saveWithMerge, staleEditDialog } from '../../components/staleEditDialog';
import { changedLabels } from '../../utils/changedFields';
import { compareQuestions } from '../../utils/questionOrder';
import EntityHistoryButton from '../history/EntityHistoryButton';

// is_stop_question escluso di proposito
const QUESTION_FIELD_LABELS = {
    parameter_id: 'Destination Parameter',
    is_stop_question: 'Stop Question',
    id: 'Question ID',
    text: 'Question Text',
    instruction: 'General Instructions',
    instruction_yes: 'Instruction for YES',
    instruction_no: 'Instruction for NO',
    example_yes: 'Example for YES',
    help_info: 'Help info',
    allowed_motivations: 'Allowed Motivations',
};

const QUESTION_FIELDS = Object.keys(QUESTION_FIELD_LABELS);

const toQuestionFormValues = (data) => ({
    id: data.id || '',
    parameter_id: data.parameter_id || '',
    text: data.text || '',
    instruction: data.instruction || '',
    instruction_yes: data.instruction_yes || '',
    instruction_no: data.instruction_no || '',
    example_yes: data.example_yes || '',
    help_info: data.help_info || '',
    is_stop_question: data.is_stop_question ?? false,
    allowed_motivations: data.allowed_motivations || [],
});

const QUESTION_DRAFT_FIELDS = [
    'text', 'instruction', 'instruction_yes', 'instruction_no',
    'example_yes', 'help_info',
];

const QUESTION_ID_MAX_LENGTH = 40; // lunghezza di Question.id nel backend
const escapeRegexId = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ID suggerito: FMM_Qa, oppure FMM_Qa2 se duplicata
function computeSuggestedQuestionId({ parameterId, isStop, copySource, questions }) {
    if (!parameterId) return '';
    const siblingQuestions = (questions || []).filter(question => question.parameter_id === parameterId);

    if (!copySource) {
        const infix = isStop ? '_QS' : '_Q';
        const letterIdRe = new RegExp(`^${escapeRegexId(parameterId)}${infix}([a-z])`);
        const usedLetters = new Set();
        for (const question of siblingQuestions) {
            const match = String(question.id).match(letterIdRe);
            if (match) usedLetters.add(match[1]);
        }
        for (let i = 0; i < 26; i++) {
            const letter = String.fromCharCode(97 + i);
            if (!usedLetters.has(letter)) return `${parameterId}${infix}${letter}`;
        }
        return ''; // tutte le lettere a-z occupate
    }

    const sourceWithoutNumber = String(copySource).replace(/\d+$/, '');
    const idMatch = sourceWithoutNumber.match(/^(.*)_QS?([a-zA-Z]*)$/);
    const stem = idMatch ? `${idMatch[1]}_Q${isStop ? 'S' : ''}${idMatch[2]}` : sourceWithoutNumber;
    const numberedIdRe = new RegExp(`^${escapeRegexId(stem)}(\\d+)$`);
    const usedNumbers = new Set();
    for (const question of siblingQuestions) {
        const match = String(question.id).match(numberedIdRe);
        if (match) usedNumbers.add(parseInt(match[1], 10));
    }
    let nextNumber = 2; // l'originale (senza numero) conta come 1
    while (usedNumbers.has(nextNumber)) nextNumber++;
    const candidate = `${stem}${nextNumber}`;
    return candidate.length > QUESTION_ID_MAX_LENGTH ? candidate.slice(0, QUESTION_ID_MAX_LENGTH) : candidate;
}


export default function QuestionForm({ mode = 'page' }) {
    const params = useParams();
    const isDrawerMode = mode === 'drawer';
    const id = isDrawerMode ? params.qid : params.id;
    const drawerParentParamId = isDrawerMode ? params.id : null;
    const navigate = useNavigate();
    const isEditMode = Boolean(id);
    const [searchParams] = useSearchParams();
    const paramFromUrl = searchParams.get('param_id') || drawerParentParamId;

    const [initialData, setInitialData] = useState(null);
    const [formData, setFormData] = useState({
        id: '',
        parameter_id: '',
        text: '',
        instruction: '',
        instruction_yes: '',
        instruction_no: '',
        example_yes: '',
        help_info: '',
        is_stop_question: false,
        allowed_motivations: []
    });

    const [parameters, setParameters] = useState([]);
    const [allMotivations, setAllMotivations] = useState([]);
    const [allQuestions, setAllQuestions] = useState([]);
    const [templateSource, setTemplateSource] = useState(null);
    const [importedFrom, setImportedFrom] = useState(null);
    const [dataTemplateSource, setDataTemplateSource] = useState(null);
    const [dataImportedFrom, setDataImportedFrom] = useState(null);
    const [copyDataFrom, setCopyDataFrom] = useState(null);
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [staleDialog, setStaleDialog] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [isActive, setIsActive] = useState(null);
    const [deactivateOpen, setDeactivateOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [linkedData, setLinkedData] = useState(null);
    const [invertDialog, setInvertDialog] = useState(null);
    const [invertResult, setInvertResult] = useState('');

    const [showCreator, setShowCreator] = useState(false);
    const [newMotData, setNewMotData] = useState({ code: '', label: '' });

    const [editingMotivationId, setEditingMotivationId] = useState(null);
    const [editMotData, setEditMotData] = useState({ code: '', label: '' });
    const [initialMotData, setInitialMotData] = useState({ code: '', label: '' });
    const [motSaving, setMotSaving] = useState(false);
    const [motDeleting, setMotDeleting] = useState(false);

    const [changeNote, setChangeNote] = useState('');
    const [changeLogs, setChangeLogs] = useState([]);
    const [draftReady, setDraftReady] = useState(false);
    const [isTestEdit, setIsTestEdit] = useState(false);

    const draftKey = isEditMode
        ? `draft_question_${id}`
        : `draft_question_new_${formData.parameter_id || paramFromUrl || 'noparam'}`;
    const { clearDraft } = useFormDraft({
        storageKey: draftKey,
        formData,
        setFormData,
        fields: QUESTION_DRAFT_FIELDS,
        baseline: initialData,
        onStaleDraft: (draftFields) => setStaleDialog(staleEditDialog({
            subject: 'question',
            changes: changedLabels(initialData, { ...initialData, ...draftFields }, QUESTION_FIELD_LABELS),
            onDiscard: () => reloadForm(),
        })),
        enabled: draftReady,
    });

    const presence = usePresence('question', id, isEditMode && !!id);

    useEffect(() => {
        const fetchData = async () => {
            try {
                // with-usage: include le question collegate
                const [parametersRes, motivationsRes, questionsRes] = await Promise.all([
                    api.get('/api/admin/parameters'),
                    api.get('/api/admin/motivations/with-usage'),
                    api.get('/api/admin/questions')
                ]);
                setParameters(parametersRes.data || []);
                setAllMotivations(motivationsRes.data || []);
                setAllQuestions(questionsRes.data || []);

                if (isEditMode) {
                    const questionRes = await api.get(`/api/admin/questions/${id}`);
                    const loadedQuestion = toQuestionFormValues(questionRes.data);

                    setFormData(loadedQuestion);
                    setInitialData({ ...loadedQuestion, fingerprint: questionRes.data.fingerprint });
                    setIsActive(questionRes.data.is_active);

                    try {
                        const paramRes = await api.get(`/api/admin/parameters/${loadedQuestion.parameter_id}`);
                        setChangeLogs(paramRes.data.change_logs || []);
                    } catch(err) {
                        console.warn("Impossibile caricare i log del parametro", err);
                    }

                } else if (paramFromUrl) {
                    setFormData((prev) => ({ ...prev, parameter_id: paramFromUrl }));
                    try {
                        const paramRes = await api.get(`/api/admin/parameters/${paramFromUrl}`);
                        setChangeLogs(paramRes.data.change_logs || []);
                    } catch(err) {
                        console.warn("Impossibile caricare i log del parametro", err);
                    }
                }
            } catch (err) {
                setError(getApiErrorMessage(err, 'Could not load the data.'));
            } finally {
                setDraftReady(true);
            }
        };
        fetchData();
    }, [id, isEditMode, paramFromUrl, reloadKey]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        if (name === 'id') idEditedByUserRef.current = value.trim() !== '';
        setFormData((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));

        if (!isEditMode && name === 'parameter_id') {
            if (value) {
                api.get(`/api/admin/parameters/${value}`)
                    .then(res => setChangeLogs(res.data.change_logs || []))
                    .catch(() => setChangeLogs([]));
            } else {
                setChangeLogs([]);
            }
        }
    };

    const suggestedQuestionId = useMemo(
        () => computeSuggestedQuestionId({
            parameterId: formData.parameter_id,
            isStop: formData.is_stop_question,
            copySource: copyDataFrom,
            questions: allQuestions,
        }),
        [formData.parameter_id, formData.is_stop_question, copyDataFrom, allQuestions]
    );

    const idEditedByUserRef = useRef(false);
    useEffect(() => {
        if (isEditMode) return;
        if (!suggestedQuestionId) return;
        if (idEditedByUserRef.current) return;
        setFormData(prev => (prev.id === suggestedQuestionId ? prev : { ...prev, id: suggestedQuestionId }));
    }, [suggestedQuestionId, isEditMode]);

    const groupedQuestionOptions = useMemo(() => {
        return parameters
            .map(parameter => {
                const options = allQuestions
                    .filter(question => question.parameter_id === parameter.id)
                    .sort(compareQuestions)
                    .map(question => {
                        const text = (question.text || '').trim();
                        const snippet = text.length > 70 ? `${text.slice(0, 70)}…` : text;
                        return { value: question.id, label: `${question.id} — ${snippet}` };
                    });
                return { label: `${parameter.id} - ${parameter.name}`, options };
            })
            .filter(group => group.options.length > 0);
    }, [parameters, allQuestions]);

    const handleImportQuestion = async (selected, { withData = false } = {}) => {
        if (!selected) {
            if (withData) { setDataImportedFrom(null); setCopyDataFrom(null); }
            else { setImportedFrom(null); }
            return;
        }
        try {
            const res = await api.get(`/api/admin/questions/${selected.value}`);
            const source = res.data;
            const sourceParam = source.parameter_id || '';
            const sourceStop = source.is_stop_question ?? false;
            const newId = computeSuggestedQuestionId({
                parameterId: sourceParam,
                isStop: sourceStop,
                copySource: withData ? selected.value : null,
                questions: allQuestions,
            });
            idEditedByUserRef.current = false;
            setFormData(prev => ({
                ...prev,
                parameter_id: sourceParam,
                text: source.text || '',
                instruction: source.instruction || '',
                instruction_yes: source.instruction_yes || '',
                instruction_no: source.instruction_no || '',
                example_yes: source.example_yes || '',
                help_info: source.help_info || '',
                is_stop_question: sourceStop,
                allowed_motivations: source.allowed_motivations || [],
                id: newId,
            }));
            if (withData) {
                setCopyDataFrom(selected.value);
                setDataImportedFrom(selected);
                setImportedFrom(null);
                setTemplateSource(null);
            } else {
                setImportedFrom(selected);
                setCopyDataFrom(null);
                setDataImportedFrom(null);
                setDataTemplateSource(null);
            }
        } catch (err) {
            alert(getApiErrorMessage(err, 'Could not import the selected question.'));
        }
    };

    const selectedOptions = allMotivations
        .filter(motivation => formData.allowed_motivations.includes(motivation.id))
        .map(motivation => ({ value: motivation.id, label: `${motivation.code} - ${motivation.label}` }));

    const handleSelectChange = (newValue) => {
        setFormData(prev => ({
            ...prev,
            allowed_motivations: newValue ? newValue.map(v => v.value) : []
        }));
    };

    const handleCreateOption = (inputValue) => {
        setNewMotData({ code: inputValue.toUpperCase(), label: '' });
        setShowCreator(true);
    };

    const suggestNextMotivationCode = useCallback(() => {
        const motivationCodeRe = /^MOT(\d+)$/i;
        let maxNumber = 0;
        for (const motivation of allMotivations) {
            const match = String(motivation.code || '').match(motivationCodeRe);
            if (match) {
                const number = parseInt(match[1], 10);
                if (Number.isFinite(number) && number > maxNumber) maxNumber = number;
            }
        }
        return `MOT${String(maxNumber + 1).padStart(3, '0')}`;
    }, [allMotivations]);

    const openCreatorFromFooter = useCallback(() => {
        setNewMotData({ code: suggestNextMotivationCode(), label: '' });
        setShowCreator(true);
    }, [suggestNextMotivationCode]);

    // useCallback: serve al chip di react-select
    const openMotivationEditor = useCallback((motivationId) => {
        const motivation = allMotivations.find(candidate => candidate.id === motivationId);
        if (!motivation) return;
        const snapshot = { code: motivation.code || '', label: motivation.label || '' };
        setEditingMotivationId(motivationId);
        setEditMotData(snapshot);
        setInitialMotData(snapshot);
    }, [allMotivations]);

    const motDirty = !!editingMotivationId && (
        editMotData.code !== initialMotData.code ||
        editMotData.label !== initialMotData.label
    );

    const closeMotivationEditor = () => {
        if (motSaving || motDeleting) return;
        if (motDirty && !window.confirm('You have unsaved changes on this motivation. Discard them?')) return;
        setEditingMotivationId(null);
        setEditMotData({ code: '', label: '' });
        setInitialMotData({ code: '', label: '' });
    };

    const saveEditedMotivation = async () => {
        if (!editingMotivationId) return;
        const code = (editMotData.code || '').trim().toUpperCase();
        const label = (editMotData.label || '').trim();
        if (!code || !label) return;
        setMotSaving(true);
        try {
            const res = await api.put(`/api/admin/motivations/${editingMotivationId}`, { code, label });
            setAllMotivations(prev => prev.map(motivation =>
                motivation.id === editingMotivationId
                    ? { ...motivation, ...res.data, linked_questions: motivation.linked_questions }
                    : motivation
            ));
            setEditingMotivationId(null);
            setEditMotData({ code: '', label: '' });
            setInitialMotData({ code: '', label: '' });
        } catch (err) {
            alert(err.response?.data?.detail || 'Error while saving the motivation.');
        } finally {
            setMotSaving(false);
        }
    };

    const deleteCurrentMotivation = async () => {
        if (!editingMotivationId) return;
        const motivation = allMotivations.find(candidate => candidate.id === editingMotivationId);
        const linkedCount = motivation?.linked_questions?.length || 0;
        const confirmMsg = linkedCount > 1
            ? `This motivation is used by ${linkedCount} questions. Deleting it would remove it from all of them. Continue?`
            : 'Delete this motivation? The operation is blocked if it is used by other questions.';
        if (!window.confirm(confirmMsg)) return;
        setMotDeleting(true);
        try {
            await api.delete(`/api/admin/motivations/${editingMotivationId}`);
            setAllMotivations(prev => prev.filter(candidate => candidate.id !== editingMotivationId));
            setFormData(prev => ({
                ...prev,
                allowed_motivations: prev.allowed_motivations.filter(motivationId => motivationId !== editingMotivationId),
            }));
            setEditingMotivationId(null);
            setEditMotData({ code: '', label: '' });
            setInitialMotData({ code: '', label: '' });
        } catch (err) {
            alert(err.response?.data?.detail || 'Deletion blocked: the motivation is in use.');
        } finally {
            setMotDeleting(false);
        }
    };

    const motivationSelectComponents = useMemo(() => ({
        MultiValueLabel: (props) => (
            <div
                onClick={(e) => {
                    e.stopPropagation();
                    openMotivationEditor(props.data.value);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    textDecorationStyle: 'dotted',
                    textUnderlineOffset: '3px',
                }}
                title="Click to edit or globally delete this motivation"
            >
                <RSComponents.MultiValueLabel {...props} />
            </div>
        ),
        // preventDefault: il select non perde il focus
        MenuList: (props) => (
            <RSComponents.MenuList {...props}>
                {props.children}
                <div
                    onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openCreatorFromFooter();
                    }}
                    style={{
                        position: 'sticky',
                        bottom: 0,
                        padding: '0.55rem 0.75rem',
                        borderTop: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        color: 'var(--link)',
                    }}
                    title="Open the modal to create a new motivation with code and description"
                >
                    + Create new motivation…
                </div>
            </RSComponents.MenuList>
        ),
    }), [openMotivationEditor, openCreatorFromFooter]);

    const saveNewMotivation = async () => {
        if (!newMotData.code || !newMotData.label) return;
        try {
            const res = await api.post('/api/admin/motivations', newMotData);
            setAllMotivations(prev => [...prev, res.data]);
            setFormData(prev => ({
                ...prev,
                allowed_motivations: [...prev.allowed_motivations, res.data.id]
            }));
            setShowCreator(false);
        } catch {
            alert("Error creating the motivation.");
        }
    };

    const performSave = async () => {
        setError('');
        setIsLoading(true);

        try {
            const toPayload = (values) => ({
                ...values,
                instruction: values.instruction?.trim() || null,
                instruction_yes: values.instruction_yes?.trim() || null,
                instruction_no: values.instruction_no?.trim() || null,
                example_yes: values.example_yes?.trim() || null,
                help_info: values.help_info?.trim() || null,
                change_note: isTestEdit
                    ? `${isEditMode ? 'Test edit' : 'Test new question'}. ${changeNote}`
                    : changeNote,
                copy_data_from: !isEditMode ? copyDataFrom : null,
            });

            let savedValues = formData;
            if (isEditMode) {
                const result = await saveWithMerge({
                    values: formData,
                    base: initialData,
                    fields: QUESTION_FIELDS,
                    save: (values, start) => {
                        savedValues = values;
                        return api.put(`/api/admin/questions/${id}`, { ...toPayload(values), expected_fingerprint: start?.fingerprint });
                    },
                    loadCurrent: async () => {
                        const res = await api.get(`/api/admin/questions/${id}`);
                        return { ...toQuestionFormValues(res.data), fingerprint: res.data.fingerprint };
                    },
                    applyMerge: (merged, current) => { setFormData(merged); setInitialData(current); },
                });
                if (!result.saved) {
                    setStaleDialog(staleEditDialog({
                        subject: 'question',
                        heading: mergeDialogHeading(result),
                        changes: result.fields.map(field => QUESTION_FIELD_LABELS[field]),
                        onDiscard: () => reloadForm(),
                    }));
                    return;
                }
            } else {
                await api.post('/api/admin/questions', toPayload(formData));
            }
            clearDraft();
            navigate(`/admin/parameters/${savedValues.parameter_id}/edit`);
        } catch (err) {
            if (isStaleEditError(err)) {
                const currentId = err.response.data.detail.current_id;
                setStaleDialog(staleEditDialog({
                    subject: 'question',
                    changes: changedLabels(initialData, formData, QUESTION_FIELD_LABELS),
                    onDiscard: () => reloadForm(currentId),
                    keepLabel: 'Stay on page',
                }));
                return;
            }
            setError(getApiErrorMessage(err, 'Error while saving.'));
        } finally {
            setIsLoading(false);
        }
    };

    const reloadForm = (currentId) => {
        clearDraft();
        setError('');
        if (currentId && currentId !== id) {
            navigate(isDrawerMode
                ? `/admin/parameters/${drawerParentParamId}/edit/questions/${currentId}/edit`
                : `/admin/questions/${currentId}/edit`);
            return;
        }
        setReloadKey(key => key + 1);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        await performSave();
    };

    const safeString = (val) => val === null || val === undefined ? '' : String(val);
    const isArraysEqual = (a, b) => {
        if (!a || !b) return false;
        if (a.length !== b.length) return false;
        const sortedA = [...a].sort();
        const sortedB = [...b].sort();
        return sortedA.every((val, index) => val === sortedB[index]);
    };

    const handleInvertAnswers = () => {
        setInvertResult('');
        setInvertDialog({
            title: `Invert answers of ${id}?`,
            message: (
                <>
                    In every language, YES becomes NO and NO becomes YES.
                    <ul style={{ margin: '0.5rem 0' }}>
                        <li>UNSURE, MISSING and empty answers stay as they are</li>
                        <li>Examples are kept; new YES answers need 2 examples before the block can be saved</li>
                        <li>Validated languages go back to draft</li>
                    </ul>
                </>
            ),
            confirmLabel: 'Invert answers',
            onConfirm: async () => {
                const res = await api.post(
                    `/api/admin/parameters/${formData.parameter_id}/questions/${encodeURIComponent(id)}/invert-answers`,
                );
                const result = res.data || {};
                setInvertResult(
                    `Inversion complete: ${result.inverted} answer(s) inverted, ` +
                    `${result.languages_touched} language(s) touched.`
                );
            },
        });
    };

    const isDirty = !isEditMode || (initialData && (
        safeString(formData.id) !== safeString(initialData.id) ||
        safeString(formData.text) !== safeString(initialData.text) ||
        safeString(formData.instruction) !== safeString(initialData.instruction) ||
        safeString(formData.instruction_yes) !== safeString(initialData.instruction_yes) ||
        safeString(formData.instruction_no) !== safeString(initialData.instruction_no) ||
        safeString(formData.example_yes) !== safeString(initialData.example_yes) ||
        safeString(formData.help_info) !== safeString(initialData.help_info) ||
        formData.is_stop_question !== initialData.is_stop_question ||
        !isArraysEqual(formData.allowed_motivations, initialData.allowed_motivations)
    ));

    const isCreatingDirty = !isEditMode && (
        QUESTION_DRAFT_FIELDS.some(field => {
            const value = formData[field];
            if (value === null || value === undefined || value === '' || value === false) return false;
            if (typeof value === 'string') return value.trim().length > 0;
            return true;
        }) || (formData.allowed_motivations || []).length > 0
    );
    const isDirtyForGuard = isEditMode ? !!isDirty : isCreatingDirty;

    // una sola chiamata: useBlocker non ne regge due
    const questionDirtyForGuard = isDirtyForGuard && !isLoading;
    const guardActive = questionDirtyForGuard || motDirty;
    const guardMessage = motDirty
        ? 'You have unsaved changes on this motivation. If you leave now they will be lost. Continue?'
        : 'You have unsaved changes. If you leave now the draft stays in your browser but is not sent to the server. Continue?';
    useUnsavedChangesGuard(guardActive, guardMessage);

    const showStatusPanel = isEditMode && !isDrawerMode && isActive !== null;

    useEffect(() => {
        if (!isEditMode || isDrawerMode) return;
        api.get(`/api/admin/questions/${id}/data-stats`)
            .then(res => setLinkedData(res.data))
            .catch(() => setLinkedData(null));
    }, [id, isEditMode, isDrawerMode]);

    const handleReactivate = async () => {
        if (!window.confirm(`Reactivate question ${id}? It will reappear in the form.`)) return;
        try {
            await api.patch(`/api/admin/questions/${id}/toggle-active`);
            setIsActive(true);
        } catch (err) {
            alert(err.response?.data?.detail || 'Error while changing the question status.');
        }
    };

    const cancelLink = formData.parameter_id
        ? `/admin/parameters/${formData.parameter_id}/edit`
        : (paramFromUrl ? `/admin/parameters/${paramFromUrl}/edit` : '/admin/questions');

    return (
        <div {...presence.rootProps} className={`container ${showStatusPanel ? 'form-layout' : 'page-form'}`} style={{ marginTop: isDrawerMode ? 0 : 'var(--form-page-top, 2rem)', position: 'relative' }}>
            <div className={isDrawerMode ? undefined : 'card'} style={{ minWidth: 0 }}>
                <header style={{
                    marginBottom: 'var(--form-card-header-mb, 1.5rem)',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    gap: '1rem', flexWrap: 'wrap',
                    ...(presence.others > 0 && !isDrawerMode ? {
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
                    <h2 style={{ margin: 0 }}>{isEditMode ? `Edit Question: ${id}` : 'Add New Question'}</h2>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <PresencePill people={presence.people} title="Also editing this question right now. The yellow dot shows which field. If you both change the same field, one of you will be asked which version to keep." />
                    </div>
                </header>

                {error && <div className="alert alert-error" style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>{error}</div>}

                <form onSubmit={handleSubmit} className="form-stack">
                    {!isEditMode && (
                        <div className="form-pair">
                            <div>
                                <label className="form-label">Duplicate with data</label>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <Select
                                            isClearable
                                            options={groupedQuestionOptions}
                                            value={dataTemplateSource}
                                            onChange={setDataTemplateSource}
                                            placeholder="Pick a source question…"
                                            noOptionsMessage={() => "No question available"}
                                            styles={reactSelectStyles}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleImportQuestion(dataTemplateSource, { withData: true })}
                                        disabled={!dataTemplateSource}
                                        className="btn btn--small"
                                        title="Copies the text, and on save all its answers, examples and motivations in every language"
                                    >
                                        Duplicate
                                    </button>
                                </div>
                                {dataImportedFrom && (
                                    <span className="small" style={{ color: 'var(--link)' }}>
                                        Duplicating <strong>{dataImportedFrom.value}</strong> with its data
                                    </span>
                                )}
                            </div>
                            <div>
                                <label className="form-label">Duplicate without data</label>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <Select
                                            isClearable
                                            options={groupedQuestionOptions}
                                            value={templateSource}
                                            onChange={setTemplateSource}
                                            placeholder="Pick a source question…"
                                            noOptionsMessage={() => "No question available"}
                                            styles={reactSelectStyles}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleImportQuestion(templateSource)}
                                        disabled={!templateSource}
                                        className="btn btn--small"
                                        title="Copies the text, instructions and motivations only, no answers"
                                    >
                                        Duplicate
                                    </button>
                                </div>
                                {importedFrom && (
                                    <span className="small" style={{ color: 'var(--link)' }}>
                                        Imported from <strong>{importedFrom.value}</strong>
                                    </span>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="form-section">
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', gap: 'var(--form-grid-gap, 1rem)', alignItems: 'end' }}>
                        <div>
                            <label className="form-label">Destination Parameter<PresenceDot presence={presence.at('parameter_id')} /></label>
                            <select name="parameter_id" value={formData.parameter_id} onChange={handleChange} required disabled={isEditMode} style={{ width: '100%', backgroundColor: isEditMode ? 'var(--surface-2)' : 'var(--surface)', color: 'var(--text)' }}>
                                <option value="">Select parameter...</option>
                                {parameters.map((parameter) => <option key={parameter.id} value={parameter.id}>{parameter.id} - {parameter.name}</option>)}
                            </select>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingBottom: '0.6rem', whiteSpace: 'nowrap' }}>
                            <input type="checkbox" id="is_stop_question" name="is_stop_question" checked={formData.is_stop_question} onChange={handleChange} />
                            <label htmlFor="is_stop_question" style={{ fontWeight: 'bold' }}>Stop Question<PresenceDot presence={presence.at('is_stop_question')} /></label>
                        </div>
                        <div>
                            <label className="form-label">Question ID<PresenceDot presence={presence.at('id')} /></label>
                            <input type="text" name="id" value={formData.id} onChange={handleChange} required maxLength={40} style={{ width: '100%' }} />
                        </div>
                    </div>
                    {isEditMode && initialData && formData.id !== initialData.id && (
                        <div className="alert alert-warning" style={{ padding: '0.5rem 0.75rem', fontSize: '0.82rem' }}>
                            The new ID must be unique and ≤ 40 characters.
                        </div>
                    )}
                    <div>
                        <label className="form-label">Question Text<PresenceDot presence={presence.at('text')} /></label>
                        <textarea name="text" value={formData.text} onChange={handleChange} required rows="3" style={{ width: '100%' }} />
                    </div>
                    </div>

                    <div className="form-section">
                    <div>
                            <label className="form-label">General Instructions<PresenceDot presence={presence.at('instruction')} /></label>
                            <textarea name="instruction" value={formData.instruction} onChange={handleChange} rows="2" style={{ width: '100%' }} placeholder="Shown to users regardless of their answer..." />
                    </div>

                        <div className="form-pair">
                            <div>
                                <label className="form-label" style={{ color: 'var(--ok)' }}>Instruction for YES<PresenceDot presence={presence.at('instruction_yes')} /></label>
                                <textarea name="instruction_yes" value={formData.instruction_yes} onChange={handleChange} rows="3" style={{ width: '100%', borderLeft: '4px solid var(--ok)' }} placeholder="Specific instruction if the user answers YES..." />
                            </div>
                            <div>
                                <label className="form-label" style={{ color: 'var(--brand)' }}>Instruction for NO<PresenceDot presence={presence.at('instruction_no')} /></label>
                                <textarea name="instruction_no" value={formData.instruction_no} onChange={handleChange} rows="3" style={{ width: '100%', borderLeft: '4px solid var(--brand)' }} placeholder="Specific instruction if the user answers NO..." />
                            </div>
                        </div>

                        <div>
                            <label className="form-label">Example for YES (illustrative)<PresenceDot presence={presence.at('example_yes')} /></label>
                            <textarea name="example_yes" value={formData.example_yes} onChange={handleChange} rows="3" style={{ width: '100%' }} placeholder="Example shown when discussing a YES case..." />
                        </div>

                        <div>
                            <label className="form-label">Help info<PresenceDot presence={presence.at('help_info')} /></label>
                            <textarea name="help_info" value={formData.help_info} onChange={handleChange} rows="3" style={{ width: '100%' }} placeholder="Additional info shown in the More info expander on the compilation page..." />
                        </div>
                    </div>

                    <div className="form-section">
                    <div data-presence-section="motivations">
                        <label className="form-label">
                            Allowed Motivations
                            <PresenceDot presence={presence.at('motivations')} />
                        </label>
                        <CreatableSelect
                            isMulti
                            options={allMotivations.map(motivation => ({ value: motivation.id, label: `${motivation.code} - ${motivation.label}` }))}
                            value={selectedOptions}
                            onChange={handleSelectChange}
                            onCreateOption={handleCreateOption}
                            placeholder="Search existing motivation... "
                            formatCreateLabel={(inputValue) => `Create new: "${inputValue.toUpperCase()}"`}
                            components={motivationSelectComponents}
                            styles={reactSelectStyles}
                        />
                    </div>
                    </div>

                    <ChangeNote
                        enabled={isDirty}
                        noteLabel={isEditMode ? 'Reason for the change (required)' : 'Description of the new question (required)'}
                        notePlaceholder={isEditMode ? 'Describe the reason for the change...' : 'Describe the new question...'}
                        value={changeNote}
                        onChange={setChangeNote}
                        isMinor={isTestEdit}
                        onMinorChange={setIsTestEdit}
                        logsTitle={`Latest changes (parameter ${formData.parameter_id})`}
                        logs={formData.parameter_id ? changeLogs : null}
                        historyLink={isEditMode ? <EntityHistoryButton entityType="question" entityId={id} /> : null}
                    />

                    <div className="form-actions" style={{ marginTop: '2rem' }}>
                        <button
                            type="submit"
                            className="btn btn--primary"
                            disabled={isLoading || !isDirty || !changeNote.trim()}
                        >
                            {isLoading ? 'Saving...' : (isEditMode ? 'Save the changes' : 'Save Question')}
                        </button>
                        <Link to={cancelLink} className="btn">Cancel</Link>
                        {isEditMode && isActive && (
                            <button
                                type="button"
                                className="btn"
                                style={{ marginLeft: 'auto' }}
                                onClick={handleInvertAnswers}
                                disabled={isLoading}
                            >
                                Invert YES ↔ NO across all languages for this question
                            </button>
                        )}
                    </div>
                    {invertResult && <p className="small muted">{invertResult}</p>}
                </form>
            </div>

            {showStatusPanel && (
                <aside>
                    <div className="card" style={{ position: 'sticky', top: 'calc(var(--topbar-height) + 0.75rem)' }}>
                        <ActiveStatus isActive={isActive}>
                            <div style={{ marginLeft: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}>
                                <button
                                    type="button"
                                    onClick={isActive ? () => setDeactivateOpen(true) : handleReactivate}
                                    className="btn btn--small"
                                >
                                    {isActive ? 'Deactivate Question...' : 'Reactivate Question'}
                                </button>
                                {!isActive && (
                                    <button
                                        type="button"
                                        className="btn btn--small btn--danger"
                                        style={{ color: 'var(--brand)' }}
                                        onClick={() => setDeleteOpen(true)}
                                        title="Delete permanently (linked data is archived first)"
                                    >
                                        Delete permanently...
                                    </button>
                                )}
                            </div>
                        </ActiveStatus>
                        {linkedData && (
                            <p className="small" style={{ margin: 'var(--form-field-mb, 1rem) 0 0' }}>
                                <LinkedDataSummary stats={linkedData} describeData="linked to this question." noDataText="No linked data on this question." />
                            </p>
                        )}
                    </div>
                </aside>
            )}

            {deactivateOpen && (
                <DeactivateQuestionDialog
                    questionId={id}
                    onClose={() => setDeactivateOpen(false)}
                    onDeactivated={() => { setDeactivateOpen(false); setIsActive(false); }}
                />
            )}

            {deleteOpen && (
                <DeleteQuestionDialog
                    questionId={id}
                    onClose={() => setDeleteOpen(false)}
                    onDeleted={() => { clearDraft(); navigate('/admin/questions'); }}
                />
            )}

            {showCreator && (
                <div style={modalOverlayStyle}>
                    <div className="card" style={{ width: '400px', maxWidth: '92vw' }}>
                        <h3>New Motivation</h3>
                        <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                            <label className="small">Code</label>
                            <input type="text" value={newMotData.code} onChange={e => setNewMotData({...newMotData, code: e.target.value.toUpperCase()})} style={{ width: '100%', padding: '0.4rem' }} />
                        </div>
                        <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                            <label className="small">Description (Label)</label>
                            <textarea rows="3" value={newMotData.label} onChange={e => setNewMotData({...newMotData, label: e.target.value})} style={{ width: '100%', padding: '0.4rem' }} />
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                            <button className="btn" onClick={() => setShowCreator(false)}>Cancel</button>
                            <button className="btn btn--primary" onClick={saveNewMotivation}>Create & Add</button>
                        </div>
                    </div>
                </div>
            )}

            {staleDialog && <ConfirmDialog config={staleDialog} onClose={() => setStaleDialog(null)} />}
            {invertDialog && <ConfirmDialog config={invertDialog} onClose={() => setInvertDialog(null)} />}

            {editingMotivationId && (() => {
                const motivation = allMotivations.find(candidate => candidate.id === editingMotivationId);
                const linkedCount = motivation?.linked_questions?.length || 0;
                const linkedOthers = (motivation?.linked_questions || []).filter(questionId => questionId !== id);
                return (
                    <div style={modalOverlayStyle}>
                        <div className="card" style={{ width: '460px', maxWidth: '92vw' }}>
                            <h3 style={{ marginTop: 0 }}>Edit motivation</h3>
                            <div className="alert alert-warning" style={{ marginBottom: 'var(--form-field-mb, 1rem)', fontSize: '0.82rem' }}>
                                <strong>Warning.</strong> Changes to the <em>code</em> or the <em>label</em>
                                are global: they propagate to every answer already given and to every
                                question using it. {linkedCount > 0 && (
                                    <>This motivation is currently linked to <strong>{linkedCount}</strong>{' '}
                                    question{linkedCount === 1 ? '' : 's'}
                                    {linkedOthers.length > 0 && (
                                        <> (besides the current one: {linkedOthers.slice(0, 3).join(', ')}
                                            {linkedOthers.length > 3 ? ` and ${linkedOthers.length - 3} more` : ''})</>
                                    )}.</>
                                )}
                            </div>

                            <div style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>
                                <label className="small" style={{ fontWeight: 'bold' }}>Code</label>
                                <input
                                    type="text"
                                    value={editMotData.code}
                                    onChange={e => setEditMotData({ ...editMotData, code: e.target.value.toUpperCase() })}
                                    disabled={motSaving || motDeleting}
                                    style={{ width: '100%', padding: '0.4rem' }}
                                />
                            </div>
                            <div style={{ marginBottom: '1.2rem' }}>
                                <label className="small" style={{ fontWeight: 'bold' }}>Description (Label)</label>
                                <textarea
                                    rows="3"
                                    value={editMotData.label}
                                    onChange={e => setEditMotData({ ...editMotData, label: e.target.value })}
                                    disabled={motSaving || motDeleting}
                                    style={{ width: '100%', padding: '0.4rem' }}
                                />
                            </div>

                            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'space-between', alignItems: 'center' }}>
                                <button
                                    type="button"
                                    className="btn btn--danger"
                                    style={{ color: 'var(--brand)', borderColor: 'var(--brand)' }}
                                    onClick={deleteCurrentMotivation}
                                    disabled={motSaving || motDeleting}
                                    title={linkedCount > 1
                                        ? `Blocked if used by other questions (${linkedCount} links)`
                                        : 'Globally delete this motivation'}
                                >
                                    {motDeleting ? 'Deleting...' : 'Delete globally'}
                                </button>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button
                                        type="button"
                                        className="btn"
                                        onClick={closeMotivationEditor}
                                        disabled={motSaving || motDeleting}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn--primary"
                                        onClick={saveEditedMotivation}
                                        disabled={motSaving || motDeleting || !editMotData.code.trim() || !editMotData.label.trim()}
                                    >
                                        {motSaving ? 'Saving...' : 'Save changes'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
}

const modalOverlayStyle = {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000
};