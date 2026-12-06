import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { ActionsHeader, ActionsCell } from '../../components/ActionsMenu';
import ExpandableText from '../../components/ExpandableText';
import { useAuth } from '../../context/AuthContext';
import { searchMatches } from '../../utils/search';
import usePersistentState from '../../utils/usePersistentState';

export default function GlossaryList() {
    const [glossary, setGlossary] = useState([]);
    const [search, setSearch] = usePersistentState('glossary:search', '');

    const { isAdmin } = useAuth();

    const fetchGlossary = async () => {
        try {
            const res = await api.get('/api/glossary');
            setGlossary(res.data);
        } catch (error) {
            console.error("Errore nel recupero del glossario", error);
        }
    };

    useEffect(() => {
        fetchGlossary();
    }, []);

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this term?')) return;

        try {
            await api.delete(`/api/admin/glossary/${id}`);
            fetchGlossary();
        } catch (error) {
            alert('Error during deletion');
            console.error(error);
        }
    };

    const filteredGlossary = glossary.filter(item => searchMatches(item, search));

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1>Glossary</h1>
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
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                alignItems: 'center',
                gap: '1rem',
            }}>
                <div className="toolbar__form" style={{ width: '100%', maxWidth: 'none' }}>
                    <input
                        type="search"
                        placeholder="Search by term or description..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        style={{ width: '100%', padding: 'var(--form-input-pad, 0.75rem)', borderRadius: '4px', border: '1px solid var(--border)' }}
                    />
                </div>
                {isAdmin && (
                    <div className="toolbar__add">
                        <Link to="/admin/glossary/add" className="btn btn--primary">Add Term</Link>
                    </div>
                )}
            </section>

            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                <table className="table">
                    <thead>
                    <tr>
                        <th style={{ width: '25%' }}>Term</th>
                        <th>Description</th>
                        {isAdmin && <ActionsHeader />}
                    </tr>
                    </thead>
                    <tbody>
                    {filteredGlossary.map(item => (
                        <tr key={item.id}>
                            <td style={{ fontWeight: 'var(--fw-bold)', overflowWrap: 'anywhere' }}>{item.word}</td>
                            <td style={{ whiteSpace: 'pre-wrap' }}>
                                <ExpandableText text={item.description} words={30} />
                            </td>
                            {isAdmin && (
                                <ActionsCell>
                                    <Link to={`/admin/glossary/${item.id}/edit`} className="btn">Edit</Link>
                                    <button onClick={() => handleDelete(item.id)} className="btn btn--danger" style={{color: 'var(--brand)'}}>Delete</button>
                                </ActionsCell>
                            )}
                        </tr>
                    ))}
                    {filteredGlossary.length === 0 && (
                        <tr>
                            <td colSpan={isAdmin ? 3 : 2} style={{textAlign: 'center', padding: '2rem', color: 'var(--text-muted)'}}>
                                No term found.
                            </td>
                        </tr>
                    )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}