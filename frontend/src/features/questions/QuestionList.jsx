import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { searchMatchesOrIdList, ID_LIST_SEARCH_TITLE } from '../../utils/search';
import usePersistentState from '../../utils/usePersistentState';
import DeactivateQuestionDialog from './DeactivateQuestionDialog';
import DeleteQuestionDialog from './DeleteQuestionDialog';
import { ActiveLabel } from '../../components/ActiveStatus';
import { ActionsHeader, ActionsCell } from '../../components/ActionsMenu';
import ExpandableText from '../../components/ExpandableText';

export default function QuestionList() {
    const [questions, setQuestions] = useState([]);
    const [search, setSearch] = usePersistentState('questions:search', '');
    const [activeFilter, setActiveFilter] = usePersistentState('questions:active', 'all');

    const fetchQuestions = async () => {
        try {
            const res = await api.get('/api/admin/questions');
            setQuestions(res.data);
        } catch (error) {
            console.error("Errore nel recupero delle domande", error);
        }
    };

    useEffect(() => {
        fetchQuestions();
    }, []);

    const filteredQuestions = questions
        .filter(question => {
            const isActive = question.is_active !== false;
            if (activeFilter === 'yes') return isActive;
            if (activeFilter === 'no') return !isActive;
            return true;
        })
        .filter(question => searchMatchesOrIdList(question, search));

    const [deactivateCandidate, setDeactivateCandidate] = useState(null);
    const [deleteCandidate, setDeleteCandidate] = useState(null);

    const doToggle = async (questionId) => {
        try {
            await api.patch(`/api/admin/questions/${questionId}/toggle-active`);
            await fetchQuestions();
        } catch (err) {
            alert(err.response?.data?.detail || 'Operation failed.');
        }
    };

    const handleToggleActive = async (question) => {
        const isActive = question.is_active !== false;
        if (!isActive) {
            if (!window.confirm(`Restore question ${question.id}? The action is logged in the parameter change history.`)) return;
            await doToggle(question.id);
            return;
        }
        setDeactivateCandidate(question.id);
    };

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1>Questions</h1>
            </header>

            <section className="toolbar" style={{
                position: 'sticky',
                top: 'var(--topbar-height)',
                zIndex: 10,
                background: 'color-mix(in oklab, var(--surface) 75%, transparent)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                padding: 'var(--filter-card-pad, 0.85rem 1rem)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                marginBottom: '1rem',
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 680px) auto minmax(0, 1fr)',
                alignItems: 'center',
                gap: '1rem',
            }}>
                <div className="toolbar__form" style={{ width: '100%' }}>
                    <input
                        type="search"
                        placeholder="Search every field (ID, parameter, text, instructions, template)..."
                        title={ID_LIST_SEARCH_TITLE}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <select
                    value={activeFilter}
                    onChange={(e) => setActiveFilter(e.target.value)}
                    aria-label="Active"
                    title="Active"
                >
                    <option value="all">All</option>
                    <option value="yes">Only Active</option>
                    <option value="no">Only Inactive</option>
                </select>
                <div className="toolbar__add" style={{ justifySelf: 'end' }}>
                    <Link to="/admin/questions/add" className="btn btn--primary">Add Question</Link>
                </div>
            </section>

            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                <table className="table table--even" style={{ '--even-cols': 1 }}>
                    <thead>
                        <tr>
                            <th className="col-fit">ID</th>
                            <th>Text</th>
                            <th className="hide-mobile col-fit">Type</th>
                            <th className="hide-mobile col-fit">Status</th>
                            <ActionsHeader />
                        </tr>
                    </thead>
                    <tbody>
                        {filteredQuestions.map(question => {
                            const isActive = question.is_active !== false;
                            return (
                                <tr key={question.id} className={isActive ? '' : 'is-disabled'}>
                                    <td className="col-fit" style={{ fontWeight: 'var(--fw-bold)' }}>{question.id}</td>
                                    <td><ExpandableText text={question.text} words={12} /></td>
                                    <td className="hide-mobile col-fit">
                                        {question.is_stop_question
                                            ? <span style={{ color: 'var(--bad)', fontWeight: 'var(--fw-bold)' }}>Stop</span>
                                            : <span className="muted">Standard</span>}
                                    </td>
                                    <td className="hide-mobile col-fit">
                                        <ActiveLabel isActive={isActive} />
                                    </td>
                                    <ActionsCell>
                                            <Link to={`/admin/questions/${question.id}/edit`} className="btn">Edit</Link>
                                            <button
                                                type="button"
                                                className={`btn ${isActive ? 'btn--danger' : ''}`}
                                                style={{ color: isActive ? 'var(--brand)' : 'var(--ok)' }}
                                                onClick={() => handleToggleActive(question)}
                                                title={isActive ? 'Deactivate (soft-delete: keeps the data, hides the question)' : 'Restore (reactivate)'}
                                            >
                                                {isActive ? 'Deactivate' : 'Restore'}
                                            </button>
                                            {!isActive && (
                                                <button
                                                    type="button"
                                                    className="btn btn--danger"
                                                    style={{ color: 'var(--brand)' }}
                                                    onClick={() => setDeleteCandidate(question.id)}
                                                    title="Delete permanently (linked data is archived first)"
                                                    aria-label={`Delete question ${question.id} permanently`}
                                                >
                                                    🗑
                                                </button>
                                            )}
                                    </ActionsCell>
                                </tr>
                            );
                        })}
                        {filteredQuestions.length === 0 && (
                            <tr>
                                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem' }}>No question found.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {deactivateCandidate && (
                <DeactivateQuestionDialog
                    questionId={deactivateCandidate}
                    onClose={() => setDeactivateCandidate(null)}
                    onDeactivated={async () => { setDeactivateCandidate(null); await fetchQuestions(); }}
                />
            )}

            {deleteCandidate && (
                <DeleteQuestionDialog
                    questionId={deleteCandidate}
                    onClose={() => setDeleteCandidate(null)}
                    onDeleted={async () => { setDeleteCandidate(null); await fetchQuestions(); }}
                />
            )}
        </div>
    );
}
