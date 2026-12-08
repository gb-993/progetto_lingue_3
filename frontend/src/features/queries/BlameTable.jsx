import { useState, useCallback, useMemo, Fragment } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { languageDataPath, languageDebugPath } from '../../utils/languageLinks';

const MAX_DEPTH = 20;

// cella con freccia a L verso la riga padre
function ExpandedCell({ children }) {
    const arrowColor = 'var(--text-muted)';
    return (
        <div style={{ display: 'flex', alignItems: 'stretch', minHeight: 28 }}>
            <div style={{ width: 26, flexShrink: 0, position: 'relative' }}>
                <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 11,
                    width: 14,
                    height: 22,
                    borderLeft: `1.5px solid ${arrowColor}`,
                    borderBottom: `1.5px solid ${arrowColor}`,
                    borderBottomLeftRadius: 6,
                }}>
                    <span style={{
                        position: 'absolute',
                        right: -3,
                        bottom: -5,
                        width: 0,
                        height: 0,
                        borderTop: '4px solid transparent',
                        borderBottom: '4px solid transparent',
                        borderLeft: `6px solid ${arrowColor}`,
                    }} />
                </div>
            </div>
            <div style={{ flex: 1, minWidth: 0, paddingTop: 4, paddingBottom: 6, paddingRight: 6 }}>
                {children}
            </div>
        </div>
    );
}

const STATUS_META = {
    neutralized:        { label: 'NEUTRALIZED (0)',           bg: 'var(--pill-bad-bg)', fg: 'var(--brand)', border: 'var(--brand)' },
    active:             { label: 'ACTIVE',                    bg: 'var(--pill-ok-bg)', fg: 'var(--ok)', border: 'var(--ok)' },
    set_directly:       { label: 'SET DIRECTLY (from answer)',bg: 'var(--pill-warn-bg)', fg: 'var(--warn-text)', border: 'var(--warn)' },
    warning_propagated: { label: 'WARNING (?)',               bg: 'var(--pill-warn-bg)', fg: 'var(--warn-text)', border: 'var(--warn)' },
    no_condition:       { label: 'NO CONDITION',              bg: 'var(--surface-2)', fg: 'var(--text)', border: 'var(--border)' },
    parse_error:        { label: 'PARSE ERROR',               bg: 'var(--pill-bad-bg)', fg: 'var(--brand)', border: 'var(--brand)' },
    no_answers:         { label: 'NO ANSWERS',                bg: 'var(--surface-2)', fg: 'var(--text)', border: 'var(--border)' },
};

export default function BlameTable({ q3Response, langId, depth = 0, cache: parentCache }) {
    // cache condivisa con le tabelle annidate
    const cache = useMemo(() => parentCache ?? new Map(), [parentCache]);

    const [nested, setNested] = useState({});
    const [loading, setLoading] = useState({});
    const [error, setError] = useState({});
    const [showOther, setShowOther] = useState(false);
    const [showAnswers, setShowAnswers] = useState(false);

    const handleExpand = useCallback(async (paramId) => {
        if (nested[paramId]) {
            setNested(prev => { const copy = { ...prev }; delete copy[paramId]; return copy; });
            return;
        }
        if (cache.has(paramId)) {
            setNested(prev => ({ ...prev, [paramId]: cache.get(paramId) }));
            return;
        }
        setLoading(prev => ({ ...prev, [paramId]: true }));
        setError(prev => ({ ...prev, [paramId]: null }));
        try {
            const res = await api.get(`/api/queries/q3?lang_id=${langId}&param_id=${paramId}`);
            cache.set(paramId, res.data);
            setNested(prev => ({ ...prev, [paramId]: res.data }));
        } catch {
            setError(prev => ({ ...prev, [paramId]: 'Failed to load.' }));
        } finally {
            setLoading(prev => ({ ...prev, [paramId]: false }));
        }
    }, [nested, langId, cache]);

    if (!q3Response) return null;

    const { parameter, language, current_value, value_orig, condition, status, explanation } = q3Response;
    const meta = STATUS_META[status] || STATUS_META.no_answers;
    const canExpand = depth < MAX_DEPTH;
    const compact = depth > 0;

    return (
        <div className="card" style={{
            padding: compact ? '0.55rem 0.7rem' : 'var(--form-box-pad, 1.25rem)',
            border: `1px solid ${meta.border}`,
            marginTop: 0,
            background: compact ? 'var(--surface-2)' : 'var(--surface)'
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: compact ? '0.5rem' : '0.75rem', flexWrap: 'wrap', marginBottom: compact ? '0.35rem' : '0.75rem' }}>
                {status !== 'active' && (
                    <div style={{
                        padding: compact ? '0.2rem 0.5rem' : '0.4rem 0.75rem',
                        borderRadius: 4, fontWeight: 'var(--fw-bold)',
                        background: meta.bg, color: meta.fg,
                        fontSize: compact ? 'var(--fs-sm)' : 'var(--fs-md)',
                    }}>
                        {meta.label}
                    </div>
                )}
                <div style={{ fontWeight: 'var(--fw-semibold)', fontSize: compact ? 'var(--fs-md)' : 'inherit' }}>
                    <Link to={languageDebugPath(language.id, parameter.id)}>{parameter.id}</Link>
                    <span className="muted"> — {parameter.name}</span>
                </div>
                <div className="muted">
                    in <Link to={`/languages/${language.id}/data`}>{language.name}</Link>
                </div>
            </div>

            <div style={{ display: 'flex', gap: compact ? '1rem' : '1.5rem', flexWrap: 'wrap', marginBottom: compact ? '0.45rem' : '1rem', fontSize: compact ? 'var(--fs-sm)' : 'var(--fs-1)' }}>
                <div>
                    <span className="muted">Current:</span>{' '}
                    <strong>{current_value ?? '—'}</strong>
                    {value_orig != null && value_orig !== current_value && (
                        <span className="muted"> (orig: {value_orig})</span>
                    )}
                </div>
                {condition && (
                    <div>
                        <span className="muted">Condition:</span>{' '}
                        <code>{condition}</code>
                    </div>
                )}
            </div>

            {(status === 'neutralized' || status === 'active') && (
                <>
                    <BlameLeavesView
                        explanation={explanation}
                        canExpand={canExpand}
                        nested={nested}
                        loading={loading}
                        error={error}
                        onExpand={handleExpand}
                        showOther={showOther}
                        setShowOther={setShowOther}
                        langId={langId}
                        depth={depth}
                        cache={cache}
                    />
                    {explanation?.answers?.length > 0 && (
                        <div style={{ marginTop: compact ? '0.5rem' : '1rem' }}>
                            <button
                                type="button"
                                className="btn"
                                style={{ background: 'transparent', padding: '0.25rem 0.5rem', fontSize: 'var(--fs-sm)' }}
                                onClick={() => setShowAnswers(shown => !shown)}
                            >
                                {showAnswers ? '▾' : '▸'} Answers given for this parameter ({explanation.answers.length})
                            </button>
                            {showAnswers && (
                                <div style={{ marginTop: '0.5rem' }}>
                                    <AnswersList
                                        answers={explanation.answers}
                                        languageId={language.id}
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}

            {status === 'set_directly' && (
                <AnswersList
                    answers={explanation?.answers || []}
                    languageId={language.id}
                    title="Answers that set this parameter"
                />
            )}

            {status === 'no_answers' && (
                <AnswersList
                    answers={explanation?.answers || []}
                    languageId={language.id}
                    title="No answers recorded — questions for this parameter:"
                    emptyMessage="No questions recorded for this parameter."
                />
            )}

            {status === 'warning_propagated' && (
                <ParentsList
                    parents={explanation?.parents || []}
                    canExpand={canExpand}
                    nested={nested}
                    loading={loading}
                    error={error}
                    onExpand={handleExpand}
                    langId={langId}
                    depth={depth}
                    cache={cache}
                />
            )}

            {status === 'no_condition' && (
                <div className="alert alert-info" style={{ margin: 0 }}>
                    This parameter has no implicational condition. Its value depends only on the answers given.
                    {explanation?.answers?.length > 0 && (
                        <AnswersList
                            answers={explanation.answers}
                            languageId={language.id}
                            embedded
                        />
                    )}
                </div>
            )}

            {status === 'parse_error' && (
                <div className="alert alert-error" style={{ margin: 0 }}>
                    Cannot parse the implicational condition: <code>{explanation?.message}</code>
                </div>
            )}
        </div>
    );
}

function BlameLeavesView({ explanation, canExpand, nested, loading, error, onExpand, showOther, setShowOther, langId, depth, cache }) {
    const responsible = explanation?.responsible || [];
    const other = explanation?.other_tokens || [];
    const isFailed = explanation?.type === 'implication_failed';

    return (
        <div>
            <h4 style={{ fontSize: 'var(--fs-1)', margin: '0 0 0.5rem 0' }}>
                {isFailed
                    ? 'Parameters responsible for the neutralization'
                    : 'Parameters that satisfy the condition'}
            </h4>
            <div className="card" style={{ padding: 0, marginBottom: '0.75rem', overflowX: 'auto' }}>
                <table className="table" style={{ margin: 0 }}>
                    <thead className="table-light">
                        <tr>
                            <th>Token</th>
                            <th>Parameter</th>
                            <th style={{ width: 80, textAlign: 'center' }}>Required</th>
                            <th style={{ width: 80, textAlign: 'center' }}>Current</th>
                            <th style={{ width: 110, textAlign: 'center' }}>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {responsible.length === 0 && (
                            <tr><td colSpan={5} className="muted text-center">No parameters to show</td></tr>
                        )}
                        {responsible.map((leaf, idx) => (
                            <LeafRow
                                key={`r-${idx}-${leaf.param_id}`}
                                leaf={leaf}
                                canExpand={canExpand}
                                isOpen={!!nested[leaf.param_id]}
                                isLoading={!!loading[leaf.param_id]}
                                onClick={() => onExpand(leaf.param_id)}
                                error={error[leaf.param_id]}
                                nestedResp={nested[leaf.param_id]}
                                langId={langId}
                                depth={depth}
                                cache={cache}
                            />
                        ))}
                    </tbody>
                </table>
            </div>

            {other.length > 0 && (
                <div>
                    <button
                        type="button"
                        className="btn"
                        style={{ background: 'transparent', padding: '0.25rem 0.5rem', fontSize: 'var(--fs-sm)' }}
                        onClick={() => setShowOther(shown => !shown)}
                    >
                        {showOther ? '▾' : '▸'} Other tokens in condition ({other.length})
                    </button>
                    {showOther && (
                        <div className="card" style={{ padding: 0, marginTop: '0.5rem', overflowX: 'auto' }}>
                            <table className="table" style={{ margin: 0 }}>
                                <thead className="table-light">
                                    <tr>
                                        <th>Token</th>
                                        <th>Parameter</th>
                                        <th style={{ width: 80, textAlign: 'center' }}>Required</th>
                                        <th style={{ width: 80, textAlign: 'center' }}>Current</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {other.map((leaf, idx) => {
                                        const effectivePass = leaf.leaf_eval !== leaf.negated;
                                        return (
                                            <tr key={`o-${idx}-${leaf.param_id}`} style={{ background: !effectivePass ? 'color-mix(in oklab, var(--brand) 5%, transparent)' : 'transparent' }}>
                                                <td><code>{leaf.negated ? 'not ' : ''}{leaf.sign}{leaf.param_id}</code></td>
                                                <td>{leaf.param_name || ''}</td>
                                                <td style={{ textAlign: 'center', fontWeight: 'var(--fw-bold)' }}>
                                                    {leaf.negated ? <span style={{ fontWeight: 'var(--fw-regular)' }}>not </span> : null}{leaf.sign}
                                                </td>
                                                <td style={{ textAlign: 'center' }}>{leaf.current ?? '—'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function LeafRow({ leaf, canExpand, isOpen, isLoading, onClick, error, nestedResp, langId, depth, cache }) {
    // passa se il valore rispetta il "not"
    const effectivePass = leaf.leaf_eval !== leaf.negated;
    const rowBg = !effectivePass ? 'color-mix(in oklab, var(--brand) 5%, transparent)' : 'transparent';
    return (
        <Fragment>
            <tr style={{ background: rowBg }}>
                <td><code>{leaf.negated ? 'not ' : ''}{leaf.sign}{leaf.param_id}</code></td>
                <td>{leaf.param_name || ''}</td>
                <td style={{ textAlign: 'center', fontWeight: 'var(--fw-bold)' }}>
                    {leaf.negated ? <span style={{ fontWeight: 'var(--fw-regular)' }}>not </span> : null}{leaf.sign}
                </td>
                <td style={{ textAlign: 'center' }}>{leaf.current ?? <span className="muted">—</span>}</td>
                <td style={{ textAlign: 'center' }}>
                    {canExpand ? (
                        <button
                            type="button"
                            className="btn btn--primary"
                            style={{ padding: '0.25rem 0.6rem', fontSize: 'var(--fs-sm)' }}
                            onClick={onClick}
                            disabled={isLoading}
                        >
                            {isLoading ? '...' : isOpen ? 'Hide' : 'Explore'}
                        </button>
                    ) : (
                        <span className="muted" title="Max recursion depth reached">—</span>
                    )}
                </td>
            </tr>
            {isOpen && (
                <tr>
                    <td colSpan={5} style={{ padding: 0 }}>
                        <ExpandedCell>
                            {error ? (
                                <div className="alert alert-error" style={{ margin: 0 }}>{error}</div>
                            ) : nestedResp ? (
                                <BlameTable
                                    q3Response={nestedResp}
                                    langId={langId}
                                    depth={depth + 1}
                                    cache={cache}
                                />
                            ) : (
                                <span className="muted">Loading...</span>
                            )}
                        </ExpandedCell>
                    </td>
                </tr>
            )}
        </Fragment>
    );
}

export function AnswersList({ answers, languageId, title, emptyMessage, embedded }) {
    if (!answers || answers.length === 0) {
        if (embedded) return null;
        return <div className="muted" style={{ marginTop: embedded ? '0.5rem' : 0 }}>{emptyMessage || 'No answers recorded.'}</div>;
    }
    return (
        <div style={{ marginTop: embedded ? '0.75rem' : 0 }}>
            {title && <h4 style={{ fontSize: 'var(--fs-1)', margin: '0 0 0.5rem 0' }}>{title}</h4>}
            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                <table className="table" style={{ margin: 0 }}>
                    <thead className="table-light">
                        <tr>
                            <th style={{ width: 80, textAlign: 'center' }}>Answer</th>
                            <th>Question</th>
                        </tr>
                    </thead>
                    <tbody>
                        {answers.map(answer => (
                            <tr key={answer.q_id}>
                                <td style={{
                                    textAlign: 'center', fontWeight: 'var(--fw-bold)',
                                    color: answer.response === 'yes' ? 'var(--ok)' : answer.response === 'no' ? 'var(--brand)' : 'var(--text-muted)'
                                }}>
                                    {(answer.response || '—').toUpperCase()}
                                </td>
                                <td>
                                    <Link to={languageDataPath(languageId, { question: answer.q_id })}>
                                        <span className="muted" style={{ marginRight: '0.4rem' }}>[{answer.q_id}]</span>
                                        {answer.q_text}
                                    </Link>
                                    {answer.is_stop_question && <span className="muted" style={{ marginLeft: '0.5rem' }}>(stop)</span>}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function ParentsList({ parents, canExpand, nested, loading, error, onExpand, langId, depth, cache }) {
    if (!parents || parents.length === 0) {
        return <div className="muted">No parent parameters with active warnings.</div>;
    }
    return (
        <div>
            <h4 style={{ fontSize: 'var(--fs-1)', margin: '0 0 0.5rem 0' }}>Parent parameters with warnings</h4>
            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                <table className="table" style={{ margin: 0 }}>
                    <thead className="table-light">
                        <tr>
                            <th>Parameter</th>
                            <th style={{ width: 110, textAlign: 'center' }}>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {parents.map(parent => (
                            <Fragment key={parent.id}>
                                <tr>
                                    <td><strong>{parent.id}</strong> — {parent.name}</td>
                                    <td style={{ textAlign: 'center' }}>
                                        {canExpand ? (
                                            <button
                                                type="button"
                                                className="btn btn--primary"
                                                style={{ padding: '0.25rem 0.6rem', fontSize: 'var(--fs-sm)' }}
                                                onClick={() => onExpand(parent.id)}
                                                disabled={!!loading[parent.id]}
                                            >
                                                {loading[parent.id] ? '...' : nested[parent.id] ? 'Hide' : 'Why?'}
                                            </button>
                                        ) : (
                                            <span className="muted">—</span>
                                        )}
                                    </td>
                                </tr>
                                {nested[parent.id] && (
                                    <tr>
                                        <td colSpan={2} style={{ padding: 0 }}>
                                            <ExpandedCell>
                                                {error[parent.id] ? (
                                                    <div className="alert alert-error" style={{ margin: 0 }}>{error[parent.id]}</div>
                                                ) : (
                                                    <BlameTable q3Response={nested[parent.id]} langId={langId} depth={depth + 1} cache={cache} />
                                                )}
                                            </ExpandedCell>
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
