import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../../api';

export default function AccountCreate() {
    const navigate = useNavigate();
    const [formData, setFormData] = useState({
        name: '', surname: '', email: '', password: '', role: 'user'
    });
    const [error, setError] = useState('');

    const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        try {
            await api.post('/api/admin/accounts', formData);
            navigate('/admin/accounts');
        } catch (err) {
            setError(err.response?.data?.detail || 'Error while creating the account.');
        }
    };

    return (
        <div className="container" style={{ maxWidth: '800px', marginTop: 'var(--form-page-top, 2rem)' }}>
            <div className="card">
                <header style={{ marginBottom: 'var(--form-card-header-mb, 1.5rem)' }}><h2 style={{ margin: 0 }}>Create New Account</h2></header>
                {error && <div className="alert alert-error" style={{ marginBottom: 'var(--form-field-mb, 1rem)' }}>{error}</div>}

                <form onSubmit={handleSubmit} className="form-stack">
                    <div className="form-section">
                        <div className="form-pair">
                            <div>
                                <label className="form-label">Name</label>
                                <input type="text" name="name" value={formData.name} onChange={handleChange} required style={{ width: '100%' }} />
                            </div>
                            <div>
                                <label className="form-label">Surname</label>
                                <input type="text" name="surname" value={formData.surname} onChange={handleChange} required style={{ width: '100%' }} />
                            </div>
                        </div>
                        <div>
                            <label className="form-label">Email</label>
                            <input type="email" name="email" value={formData.email} onChange={handleChange} required style={{ width: '100%' }} />
                        </div>
                    </div>
                    <div className="form-pair">
                        <div>
                            <label className="form-label">Temporary Password (min 8 characters)</label>
                            <input type="password" name="password" value={formData.password} onChange={handleChange} required minLength={8} autoComplete="new-password" style={{ width: '100%' }} />
                        </div>
                        <div>
                            <label className="form-label">Role</label>
                            <select name="role" value={formData.role} onChange={handleChange} style={{ width: '100%' }}>
                                <option value="user">Standard User</option>
                                <option value="admin">Administrator</option>
                                <option value="public">Public User</option>
                            </select>
                        </div>
                    </div>
                    <div className="form-actions">
                        <button type="submit" className="btn btn--primary">Create Account</button>
                        <Link to="/admin/accounts" className="btn">Cancel</Link>
                    </div>
                </form>
            </div>
        </div>
    );
}