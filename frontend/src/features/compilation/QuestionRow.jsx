import React, { useState, useEffect, useRef, useCallback } from 'react';
import AsyncSelect from 'react-select/async';
import api from '../../api';
import useExampleClipboard from '../../utils/exampleClipboard';
import { NOTICE_KINDS } from '../../components/notices';

const reactSelectStyles = {
    control: (base, state) => ({
        ...base,
        minHeight: 'var(--ex-ctl-h, 38px)',
        height: 'var(--ex-ctl-h, 38px)',
        borderRadius: 'var(--ex-ctl-radius, 4px)',
        background: 'var(--surface-2)',
        borderColor: state.isFocused ? 'var(--brand, var(--link))' : 'var(--border)',
        boxShadow: state.isFocused ? '0 0 0 1px var(--brand, var(--link))' : 'none',
        ':hover': { borderColor: 'var(--border)' },
    }),
    valueContainer: (base) => ({ ...base, padding: '0 0.6rem' }),
    indicatorsContainer: (base) => ({ ...base, height: '100%' }),
    menu: (base) => ({
        ...base,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
    }),
    menuList: (base) => ({ ...base, background: 'var(--surface)' }),
    option: (base, state) => ({
        ...base,
        background: state.isSelected
            ? 'var(--surface-2)'
            : state.isFocused ? 'var(--surface-alt, var(--surface-2))' : 'var(--surface)',
        color: 'var(--text)',
        cursor: 'pointer',
    }),
    singleValue: (base) => ({ ...base, color: 'var(--text)' }),
    input: (base) => ({ ...base, margin: 0, padding: 0, color: 'var(--text)' }),
    placeholder: (base) => ({ ...base, color: 'var(--text-muted)' }),
    dropdownIndicator: (base) => ({ ...base, padding: '0 6px', color: 'var(--text-muted)' }),
    indicatorSeparator: (base) => ({ ...base, marginTop: 6, marginBottom: 6, background: 'var(--border)' }),
    noOptionsMessage: (base) => ({ ...base, color: 'var(--text-muted)' }),
    loadingMessage: (base) => ({ ...base, color: 'var(--text-muted)' }),
    clearIndicator: (base) => ({ ...base, padding: '0 6px', color: 'var(--text-muted)' }),
};

const clipboardFieldStyle = {
    width: '100%',
    minHeight: '3.4rem',
    padding: '0.4rem 0.5rem',
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '4px',
    fontSize: '0.9rem',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    color: 'var(--text)',
};

const ANSWERS = [
    { value: 'yes', label: 'YES' },
    { value: 'no', label: 'NO' },
    { value: 'unsure', label: 'UNSURE' },
    { value: 'missing', label: 'MISSING' },
];

const ICON_PATHS = {
    undo: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
};

function Icon({ name, size = 16 }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
        </svg>
    );
}

function SectionTitle({ id, children }) {
    return (
        <div className="qsec-title">
            <span id={id}>{children}</span>
        </div>
    );
}

const allowsInternalVariation = (response) => response === 'yes' || response === 'no';

const formatExampleOption = (example) => {
    // la glossa aiuta a riconoscere l'esempio
    const primary = (example.gloss || example.textarea || '').trim();
    const snippet = primary.length > 70 ? `${primary.slice(0, 70)}…` : primary;
    return {
        value: example.id,
        label: `[${example.language_id} · ${example.question_id}] ${snippet}`,
        example: example,
    };
};

export default function QuestionRow({ question, value, onChange, isReadOnly, currentLangId, isHighlighted, isAdmin = false, saveCount = 0, notices = [] }) {

    const [removed, setRemoved] = useState({ saveCount, items: [] });
    const removedExamples = removed.saveCount === saveCount ? removed.items : [];

    const cardRef = useRef(null);
    useEffect(() => {
        if (!isHighlighted) return;
        cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [isHighlighted]);

    const { copied, copy: copyToClipboard, clear: clearClipboard } = useExampleClipboard();
    const [recentlyCopiedTempId, setRecentlyCopiedTempId] = useState(null);
    useEffect(() => {
        if (recentlyCopiedTempId == null) return;
        const timer = setTimeout(() => setRecentlyCopiedTempId(null), 1500);
        return () => clearTimeout(timer);
    }, [recentlyCopiedTempId]);
    const [copiedAllCount, setCopiedAllCount] = useState(0);
    useEffect(() => {
        if (!copiedAllCount) return;
        const timer = setTimeout(() => setCopiedAllCount(0), 1500);
        return () => clearTimeout(timer);
    }, [copiedAllCount]);

    const examplesRequired = value.response_text === 'yes' || value.response_text === 'unsure';
    const validExampleCount = value.examples.filter(example => (example.textarea || '').trim() !== '').length;

    const handleAnswer = (response) => {
        const next = value.response_text === response ? '' : response;
        onChange(allowsInternalVariation(next)
            ? { response_text: next }
            : { response_text: next, internal_variation: false });
    };

    const handleMotivationToggle = (motivationId) => {
        const newIds = value.motivation_ids.includes(motivationId)
            ? value.motivation_ids.filter(id => id !== motivationId)
            : [...value.motivation_ids, motivationId];
        onChange({ motivation_ids: newIds });
    };

    const handleAddExample = () => {
        onChange({
            examples: [
                ...value.examples,
                { tempId: Date.now(), id: null, textarea: '', transliteration: '', gloss: '', translation: '', reference: '' }
            ]
        });
    };

    const handleRemoveExample = (tempId) => {
        const index = value.examples.findIndex(example => example.tempId === tempId);
        if (index < 0) return;
        const example = value.examples[index];
        onChange({
            examples: value.examples.filter(item => item.tempId !== tempId)
        });
        if (exampleHasContent(example)) {
            setRemoved({ saveCount, items: [...removedExamples, { example, index }] });
        }
    };

    const handleUndoRemove = () => {
        const last = removedExamples[removedExamples.length - 1];
        if (!last) return;
        const next = [...value.examples];
        next.splice(Math.min(last.index, next.length), 0, last.example);
        onChange({ examples: next });
        setRemoved({ saveCount, items: removedExamples.slice(0, -1) });
    };

    const handleExampleChange = (tempId, field, newValue) => {
        onChange({
            examples: value.examples.map(example =>
                example.tempId === tempId ? { ...example, [field]: newValue } : example
            )
        });
    };

    const handleCopyExample = (example) => {
        copyToClipboard([example], currentLangId, question.id);
        setRecentlyCopiedTempId(example.tempId);
    };

    const exampleHasContent = (example) =>
        [example.textarea, example.transliteration, example.gloss, example.translation, example.reference]
            .some(fieldValue => (fieldValue || '').trim() !== '');

    const handleCopyAllExamples = () => {
        const nonEmpty = value.examples.filter(exampleHasContent);
        if (nonEmpty.length === 0) return;
        copyToClipboard(nonEmpty, currentLangId, question.id);
        setCopiedAllCount(nonEmpty.length);
    };

    // -1 = su, +1 = giù
    const handleMoveExample = (tempId, direction) => {
        const idx = value.examples.findIndex(example => example.tempId === tempId);
        const target = idx + direction;
        if (idx < 0 || target < 0 || target >= value.examples.length) return;
        const next = [...value.examples];
        [next[idx], next[target]] = [next[target], next[idx]];
        onChange({ examples: next });
    };

    // il clipboard resta pieno
    const handlePasteFromClipboard = () => {
        if (!copied || !copied.examples?.length) return;
        const baseTempId = Date.now();
        onChange({
            examples: [
                ...value.examples,
                ...copied.examples.map((example, index) => ({
                    tempId: baseTempId + index,
                    id: null,
                    textarea: example.textarea || '',
                    transliteration: example.transliteration || '',
                    gloss: example.gloss || '',
                    translation: example.translation || '',
                    reference: example.reference || '',
                    is_test: !!example.is_test,
                }))
            ]
        });
    };

    const debounceRef = useRef(null);

    const fetchExamples = useCallback(async (query) => {
        try {
            const res = await api.get('/api/languages/examples/search', {
                params: {
                    q: query || '',
                    language_id: currentLangId,
                },
            });
            return (res.data || []).map(formatExampleOption);
        } catch (err) {
            console.warn('Example search failed', err);
            return [];
        }
    }, [currentLangId]);

    // debounce: parte solo l'ultima ricerca
    const loadExampleOptions = useCallback((inputValue) => {
        if (debounceRef.current) {
            clearTimeout(debounceRef.current.timer);
            debounceRef.current.reject();
        }
        return new Promise((resolve) => {
            const timer = setTimeout(async () => {
                debounceRef.current = null;
                resolve(await fetchExamples(inputValue));
            }, 300);
            debounceRef.current = { timer, reject: () => resolve([]) };
        });
    }, [fetchExamples]);

    const handleImportExample = (selected) => {
        if (!selected) return;
        const example = selected.example;
        onChange({
            examples: [
                ...value.examples,
                {
                    tempId: Date.now(),
                    id: null,
                    textarea: example.textarea || '',
                    transliteration: example.transliteration || '',
                    gloss: example.gloss || '',
                    translation: example.translation || '',
                    reference: example.reference || ''
                }
            ]
        });
    };

    const showExamples = ['yes', 'no', 'unsure', 'missing'].includes(value.response_text);
    const hasCopyableExamples = value.examples.some(exampleHasContent);
    const answerLabelId = `answer-label-${question.id}`;

    return (
        <div
            ref={cardRef}
            className={`card question-row${isHighlighted ? ' is-highlighted' : ''}`}
            style={{ padding: 'var(--form-box-pad-lg, 1.5rem)', background: 'var(--surface, #fff)', border: '1px solid var(--border)', boxShadow: 'var(--shadow)', marginBottom: 'var(--form-field-mb, 1rem)' }}
        >
            <div className="qcard-head">
                <div className="qcard-head__main">
                    <div className="qcard-head__id">
                        <strong>{question.id}</strong>
                        {notices.map((notice) => (
                            <span key={notice.kind} className="question-notice" title={NOTICE_KINDS[notice.kind].onQuestion}>
                                <span className={`question-notice__icon notice-icon ${NOTICE_KINDS[notice.kind].className}`} aria-hidden="true">
                                    {NOTICE_KINDS[notice.kind].icon}
                                </span>
                                <span className="small muted">{NOTICE_KINDS[notice.kind].questionLabel}</span>
                            </span>
                        ))}
                    </div>
                    <div className="qcard-head__text">{question.text}</div>
                </div>
                {question.help_info && (
                    <details className="qcard-more">
                        <summary>More info</summary>
                        <div className="qcard-more__body">{question.help_info}</div>
                    </details>
                )}
            </div>

            {(question.instruction || question.example_yes
                || (value.response_text === 'no' && question.instruction_no)
                || (['yes', 'unsure', 'missing'].includes(value.response_text) && question.instruction_yes)) && (
                <div className="qguide">
                    {question.instruction && (
                        <div className="qguide__item">
                            <div className="qguide__label">Instructions</div>
                            <div className="qguide__text">{question.instruction}</div>
                        </div>
                    )}
                    {question.example_yes && (
                        <div className="qguide__item qguide__item--example">
                            <div className="qguide__label">Example YES</div>
                            <div className="qguide__text">{question.example_yes}</div>
                        </div>
                    )}
                    {['yes', 'unsure', 'missing'].includes(value.response_text) && question.instruction_yes && (
                        <div className="qguide__item qguide__item--yes">
                            <div className="qguide__label">Instructions (YES)</div>
                            <div className="qguide__text">{question.instruction_yes}</div>
                        </div>
                    )}
                    {value.response_text === 'no' && question.instruction_no && (
                        <div className="qguide__item qguide__item--no">
                            <div className="qguide__label">Instructions (NO)</div>
                            <div className="qguide__text">{question.instruction_no}</div>
                        </div>
                    )}
                </div>
            )}

            <section className="qsec">
                <SectionTitle id={answerLabelId}>Answer</SectionTitle>
                <div className="answer-choice" role="group" aria-labelledby={answerLabelId}>
                    {ANSWERS.map((answer) => (
                        <button
                            key={answer.value}
                            type="button"
                            className={`answer-choice__btn is-${answer.value}${value.response_text === answer.value ? ' is-selected' : ''}`}
                            aria-pressed={value.response_text === answer.value}
                            onClick={() => handleAnswer(answer.value)}
                            disabled={isReadOnly}
                            title={value.response_text === answer.value ? 'Click again to clear the answer' : undefined}
                        >
                            {answer.label}
                        </button>
                    ))}
                </div>

                {value.response_text === 'no' && (
                    <div className="motivations">
                        <div className="qguide__label">Motivations</div>
                        {question.allowed_motivations.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'var(--surface-2)', padding: 'var(--form-box-pad, 1rem)', borderRadius: '6px' }}>
                                {question.allowed_motivations.map(motivation => (
                                    <label key={motivation.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', cursor: isReadOnly ? 'not-allowed' : 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={value.motivation_ids.includes(motivation.id)}
                                            onChange={() => handleMotivationToggle(motivation.id)}
                                            disabled={isReadOnly}
                                        />
                                        <strong>{motivation.label}</strong>
                                    </label>
                                ))}
                            </div>
                        ) : (
                            <span className="muted small" style={{ fontStyle: 'italic' }}>
                                No motivations available for this question.
                            </span>
                        )}
                    </div>
                )}
            </section>

            {showExamples && (
                <section className="qsec">
                    <SectionTitle>
                        Examples
                        <span className="qsec-title__count">
                            {examplesRequired ? `${Math.min(validExampleCount, 2)} / 2 required` : 'optional'}
                        </span>
                    </SectionTitle>

                    <div className="examples-grid" style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
                        gap: 'var(--form-grid-gap, 1rem)',
                        marginBottom: value.examples.length > 0 ? '1rem' : 0,
                    }}>
                        {value.examples.map((example, index) => (
                            <div key={example.tempId} className="card example-card" style={{ padding: '0.65rem 0.8rem', background: 'var(--surface-2)', position: 'relative' }}>
                                <div style={{ position: 'absolute', top: '0.3rem', right: '0.4rem', display: 'flex', gap: '0.15rem' }}>
                                    <button
                                        type="button"
                                        onClick={() => handleMoveExample(example.tempId, -1)}
                                        disabled={isReadOnly || index === 0}
                                        className="btn btn--small"
                                        style={{ borderColor: 'transparent', padding: '0.2rem 0.45rem' }}
                                        title="Move this example up"
                                        aria-label="Move example up"
                                    >
                                        ▲
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleMoveExample(example.tempId, 1)}
                                        disabled={isReadOnly || index === value.examples.length - 1}
                                        className="btn btn--small"
                                        style={{ borderColor: 'transparent', padding: '0.2rem 0.45rem' }}
                                        title="Move this example down"
                                        aria-label="Move example down"
                                    >
                                        ▼
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleCopyExample(example)}
                                        disabled={isReadOnly}
                                        className="btn btn--small"
                                        style={{ borderColor: 'transparent', color: recentlyCopiedTempId === example.tempId ? 'var(--ok)' : 'inherit' }}
                                        title="Copy this example to the clipboard (paste it into any question of this language)"
                                    >
                                        {recentlyCopiedTempId === example.tempId ? '✓ Copied!' : 'Copy'}
                                    </button>
                                    <button type="button" onClick={() => handleRemoveExample(example.tempId)} disabled={isReadOnly} className="btn btn--small" style={{ color: 'var(--brand)', borderColor: 'transparent' }}>Remove</button>
                                </div>
                                <div className="example-card__head">
                                    <h4>Example #{index + 1}</h4>
                                    {isAdmin ? (
                                        <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: isReadOnly ? 'not-allowed' : 'pointer', color: example.is_test ? '#a16207' : 'var(--text-muted)', fontWeight: example.is_test ? 700 : 400 }}>
                                            <input
                                                type="checkbox"
                                                checked={!!example.is_test}
                                                onChange={e => handleExampleChange(example.tempId, 'is_test', e.target.checked)}
                                                disabled={isReadOnly}
                                            />
                                            Mark as fake example
                                        </label>
                                    ) : (example.is_test && (
                                        <span className="small" style={{ padding: '0.05rem 0.45rem', borderRadius: '4px', background: '#e8a317', color: '#3a2c00', fontWeight: 700 }}>
                                            TEST EXAMPLE
                                        </span>
                                    ))}
                                </div>

                                <div className="example-card__fields">
                                    <label className="small" htmlFor={`ex-${example.tempId}-textarea`}>Example text</label>
                                    <textarea id={`ex-${example.tempId}-textarea`} rows="1" value={example.textarea || ''} onChange={e => handleExampleChange(example.tempId, 'textarea', e.target.value)} disabled={isReadOnly} style={{ width: '100%', resize: 'vertical', minHeight: 'unset' }} />
                                    <label className="small" htmlFor={`ex-${example.tempId}-transliteration`}>Transliteration</label>
                                    <textarea id={`ex-${example.tempId}-transliteration`} rows="1" value={example.transliteration || ''} onChange={e => handleExampleChange(example.tempId, 'transliteration', e.target.value)} disabled={isReadOnly} style={{ width: '100%', resize: 'vertical', minHeight: 'unset' }} />
                                    <label className="small" htmlFor={`ex-${example.tempId}-gloss`}>Gloss</label>
                                    <textarea id={`ex-${example.tempId}-gloss`} rows="1" value={example.gloss || ''} onChange={e => handleExampleChange(example.tempId, 'gloss', e.target.value)} disabled={isReadOnly} style={{ width: '100%', resize: 'vertical', minHeight: 'unset' }} />
                                    <label className="small" htmlFor={`ex-${example.tempId}-translation`}>English Translation</label>
                                    <textarea id={`ex-${example.tempId}-translation`} rows="1" value={example.translation || ''} onChange={e => handleExampleChange(example.tempId, 'translation', e.target.value)} disabled={isReadOnly} style={{ width: '100%', resize: 'vertical', minHeight: 'unset' }} />
                                    <label className="small" htmlFor={`ex-${example.tempId}-reference`}>Reference</label>
                                    <input id={`ex-${example.tempId}-reference`} type="text" value={example.reference || ''} onChange={e => handleExampleChange(example.tempId, 'reference', e.target.value)} disabled={isReadOnly} style={{ width: '100%' }} />
                                </div>
                            </div>
                        ))}
                    </div>

                    {removedExamples.length > 0 && (
                        <div role="status" className="example-undo">
                            <span className="small muted">
                                {removedExamples.length} {removedExamples.length > 1 ? 'examples' : 'example'} removed
                            </span>
                            <button
                                type="button"
                                onClick={handleUndoRemove}
                                disabled={isReadOnly}
                                className="example-undo__btn"
                                aria-label="Undo: put back the last removed example"
                                title="Put back the last removed example (possible until you save)"
                            >
                                <Icon name="undo" />
                            </button>
                        </div>
                    )}

                    {copied && copied.langId === currentLangId && (
                        <div
                            className="card"
                            style={{
                                marginBottom: 'var(--form-field-mb, 1rem)',
                                padding: 'var(--form-box-pad, 1rem)',
                                background: 'color-mix(in oklab, var(--brand) 7%, var(--surface-2))',
                                border: '1px dashed var(--brand)',
                                boxShadow: '0 0 0 3px color-mix(in oklab, var(--brand) 10%, transparent)',
                                position: 'relative',
                            }}
                        >
                            <div style={{ position: 'absolute', top: '0.5rem', right: '0.5rem', display: 'flex', gap: '0.25rem' }}>
                                <button
                                    type="button"
                                    onClick={handlePasteFromClipboard}
                                    disabled={isReadOnly}
                                    className="btn btn--small"
                                    style={{ borderColor: 'transparent', color: 'var(--ok)', fontWeight: 600 }}
                                    title="Paste the copied example(s) as new examples here (clipboard remains, you can paste into more questions)"
                                >
                                    {copied.examples.length > 1 ? 'Paste all here' : 'Paste here'}
                                </button>
                                <button
                                    type="button"
                                    onClick={clearClipboard}
                                    className="btn btn--small"
                                    style={{ color: 'var(--brand)', borderColor: 'transparent' }}
                                    title="Clear the clipboard"
                                >
                                    Clear
                                </button>
                            </div>
                            <h4 style={{ marginTop: 0, marginBottom: '0.85rem', fontSize: '0.9rem', color: 'var(--brand)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                {copied.examples.length > 1
                                    ? `${copied.examples.length} examples in clipboard`
                                    : 'Example in clipboard'}
                                {copied.sourceQuestionId ? ` · from ${copied.sourceQuestionId}` : ''}
                            </h4>

                            {copied.examples.length === 1 ? (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--form-grid-gap, 1rem)' }}>
                                    <div>
                                        <label className="small">Example text</label>
                                        <div style={clipboardFieldStyle}>{copied.examples[0].textarea || <span className="muted" style={{ fontStyle: 'italic' }}>—</span>}</div>
                                    </div>
                                    <div>
                                        <label className="small">Transliteration</label>
                                        <div style={clipboardFieldStyle}>{copied.examples[0].transliteration || <span className="muted" style={{ fontStyle: 'italic' }}>—</span>}</div>
                                    </div>
                                    <div>
                                        <label className="small">Gloss</label>
                                        <div style={clipboardFieldStyle}>{copied.examples[0].gloss || <span className="muted" style={{ fontStyle: 'italic' }}>—</span>}</div>
                                    </div>
                                    <div>
                                        <label className="small">English Translation</label>
                                        <div style={clipboardFieldStyle}>{copied.examples[0].translation || <span className="muted" style={{ fontStyle: 'italic' }}>—</span>}</div>
                                    </div>
                                    <div style={{ gridColumn: '1 / -1' }}>
                                        <label className="small">Reference</label>
                                        <div style={{ ...clipboardFieldStyle, minHeight: 'auto' }}>{copied.examples[0].reference || <span className="muted" style={{ fontStyle: 'italic' }}>—</span>}</div>
                                    </div>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                    {copied.examples.map((example, index) => (
                                        <div key={index} style={{ ...clipboardFieldStyle, minHeight: 'auto', display: 'flex', gap: '0.6rem', alignItems: 'baseline' }}>
                                            <span style={{ fontWeight: 700, color: 'var(--brand)', flex: '0 0 auto' }}>#{index + 1}</span>
                                            <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                                                {example.textarea || <span className="muted" style={{ fontStyle: 'italic' }}>(empty)</span>}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="ex-toolbar">
                        <button type="button" onClick={handleAddExample} disabled={isReadOnly} className="btn btn--primary">
                            + Add example
                        </button>
                        <button
                            type="button"
                            onClick={handleCopyAllExamples}
                            disabled={isReadOnly || !hasCopyableExamples}
                            className="btn"
                            style={copiedAllCount ? { color: 'var(--ok)', borderColor: 'var(--ok)' } : undefined}
                            title="Copy all examples of this question to the clipboard (paste them into another question of this language)"
                        >
                            {copiedAllCount ? `✓ Copied ${copiedAllCount}` : 'Copy all'}
                        </button>
                        <div className="ex-toolbar__import">
                            <AsyncSelect
                                isClearable
                                isDisabled={isReadOnly}
                                cacheOptions
                                defaultOptions
                                loadOptions={loadExampleOptions}
                                value={null}
                                onChange={handleImportExample}
                                placeholder="+ Import example from another answer..."
                                noOptionsMessage={({ inputValue }) => inputValue ? "No matching example" : "Type to search..."}
                                loadingMessage={() => "Searching..."}
                                styles={reactSelectStyles}
                            />
                        </div>
                    </div>

                    <div className="variation-toggle">
                        <button
                            type="button"
                            className={`variation-toggle__btn${value.internal_variation ? ' is-on' : ''}`}
                            aria-pressed={!!value.internal_variation}
                            aria-label="Internal variation"
                            title={allowsInternalVariation(value.response_text)
                                ? 'This answer differs from the answer to another question of this language (different speakers). Click to turn on or off.'
                                : 'Internal variation is available only with a YES or NO answer.'}
                            onClick={() => onChange({ internal_variation: !value.internal_variation })}
                            disabled={isReadOnly || !allowsInternalVariation(value.response_text)}
                        >
                            ≈
                        </button>
                        <span className="small muted">Internal variation</span>
                    </div>
                </section>
            )}

            <section className="qsec">
                <SectionTitle id={`comments-label-${question.id}`}>
                    Comments
                </SectionTitle>
                <textarea
                    rows="3"
                    aria-labelledby={`comments-label-${question.id}`}
                    value={value.comments || ''}
                    onChange={(e) => onChange({ comments: e.target.value })}
                    disabled={isReadOnly}
                    placeholder={value.internal_variation ? 'Describe the internal variation (speakers, contexts...)' : undefined}
                    style={{ width: '100%', padding: 'var(--form-input-pad, 0.5rem)', resize: 'vertical' }}
                />
            </section>
        </div>
    );
}
