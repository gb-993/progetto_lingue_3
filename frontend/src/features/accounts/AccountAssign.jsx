import { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import api from '../../api';

export default function AccountAssign() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [user, setUser] = useState(null);
    const [languages, setLanguages] = useState([]);
    const [selectedLangs, setSelectedLangs] = useState(new Set());
    const [parameters, setParameters] = useState([]);
    const [selectedParams, setSelectedParams] = useState(new Set());
    const [error, setError] = useState('');

    useEffect(() => {
        const fetchData = async () => {
            try {
                const userRes = await api.get(`/api/admin/accounts/${id}`);
                setUser(userRes.data);
                setSelectedLangs(new Set(userRes.data.assigned_languages));
                setSelectedParams(new Set(userRes.data.assigned_parameters || []));

                const [langRes, paramRes] = await Promise.all([
                    api.get('/api/admin/languages'),
                    api.get('/api/admin/parameters'),
                ]);
                setLanguages(langRes.data);
                setParameters(paramRes.data);
            } catch {
                setError('Could not load the data.');
            }
        };
        fetchData();
    }, [id]);

    const toggle = (setSelected) => (itemId) => setSelected((previous) => {
        const next = new Set(previous);
        if (next.has(itemId)) next.delete(itemId);
        else next.add(itemId);
        return next;
    });
    const handleCheckboxChange = toggle(setSelectedLangs);
    const handleParameterChange = toggle(setSelectedParams);

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            await api.put(`/api/admin/accounts/${id}/languages`, {
                language_ids: Array.from(selectedLangs)
            });
            await api.put(`/api/admin/accounts/${id}/parameters`, {
                parameter_ids: Array.from(selectedParams)
            });
            navigate('/admin/accounts');
        } catch (err) {
            setError(err.response?.data?.detail || 'Error while saving.');
        }
    };

    if (!user) return <div className="container">Loading...</div>;

    return (
        <div className="container" style={{ marginTop: 'var(--form-page-top, 2rem)' }}>
            <div className="card">
                <header style={{ marginBottom: 'var(--form-card-header-mb, 1.5rem)' }}>
                    <h2>Assignments: {user.name} {user.surname}</h2>
                    <p className="muted">{user.email}</p>
                </header>

                {error && <div className="alert alert-error mb-1">{error}</div>}

                <div className="alert alert-warning" style={{ marginBottom: 'var(--form-col-gap, 1.5rem)' }}>
                    <span>
                        <strong>Warning:</strong> If you select a language labelled "Assigned to others", it will be <strong>immediately revoked</strong> from the previous owner and transferred to this user.
                    </span>
                </div>

                <form onSubmit={handleSubmit}>
                    <h3>Languages</h3>
                    <div style={{ maxHeight: '400px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px', padding: 'var(--form-box-pad, 1rem)', marginBottom: 'var(--form-col-gap, 1.5rem)' }}>
                        {languages.map(lang => (
                            <label key={lang.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0', borderBottom: '1px solid var(--surface-2)' }}>
                                <input
                                    type="checkbox"
                                    checked={selectedLangs.has(lang.id)}
                                    onChange={() => handleCheckboxChange(lang.id)}
                                />
                                <span><strong>{lang.id}</strong> — {lang.name_full}</span>

                                {lang.assigned_user_id && lang.assigned_user_id !== user.id && (
                                    <span className="badge" style={{ marginLeft: 'auto', backgroundColor: 'var(--pill-warn-bg)', color: 'var(--warn-text)' }}>
                                        Assigned to others (will be transferred)
                                    </span>
                                )}
                            </label>
                        ))}
                    </div>
                    <h3>Parameters</h3>
                    <p className="muted small">The user fills in these parameters in every language. A parameter can have more than one user.</p>
                    <div style={{ maxHeight: '400px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px', padding: 'var(--form-box-pad, 1rem)', marginBottom: 'var(--form-col-gap, 1.5rem)' }}>
                        {parameters.map(parameter => (
                            <label key={parameter.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0', borderBottom: '1px solid var(--surface-2)' }}>
                                <input
                                    type="checkbox"
                                    checked={selectedParams.has(parameter.id)}
                                    onChange={() => handleParameterChange(parameter.id)}
                                />
                                <span><strong>{parameter.id}</strong> — {parameter.name}</span>
                            </label>
                        ))}
                    </div>
                    <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                        <Link to="/admin/accounts" className="btn">Cancel</Link>
                        <button type="submit" className="btn btn--primary">Save Assignments</button>
                    </div>
                </form>
            </div>
        </div>
    );
}