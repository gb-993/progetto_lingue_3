import { Link, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
    LayoutDashboard, Quote, Languages, SlidersHorizontal, HelpCircle,
    MessageSquareQuote, Network, Table, Filter, Users, History,
    DatabaseZap, Upload, BookOpen, BookA, PanelLeftClose, PanelLeftOpen, Workflow,
    FileText, BookMarked, Megaphone, Menu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api';

const THEME_STORAGE_KEY = 'pcm-theme';
const DENSITY_STORAGE_KEY = 'pcm-density';
const SIDEBAR_COLLAPSED_KEY = 'pcm-sidebar-collapsed';

function getInitialTheme() {
    if (typeof window === 'undefined') return 'light';
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

const PATH_LABELS = {
    'dashboard': 'Dashboard',
    'languages': 'Languages',
    'instructions': 'Instructions',
    'manual': 'Manual',
    'glossary': 'Glossary',
    'how-to-cite': 'How to cite',
    'me': 'My Account',
    'parameters': 'Parameters',
    'graph': 'Graph',
    'questions': 'Questions',
    'motivations': 'Motivations',
    'taxonomy': 'Taxonomy',
    'accounts': 'Accounts',
    'history': 'History & Backups',
    'backups': 'History & Backups',
    'migration-import': 'Migration Import',
    'backup-restore': 'Backup Restore',
    'legal-documents': 'Legal Documents',
    'import-excel': 'Import Excel',
    'edit-content': 'Edit content',
    'submissions': 'Submissions',
    'tablea': 'Table A',
    'queries': 'Filters',
    'edit': 'Edit',
    'add': 'Add',
    'data': 'Data',
    'debug': 'Debug',
    'assign': 'Assign',
    'admin': null,
};

function Breadcrumb({ pathname }) {
    const drawerMatch = pathname.match(
        /^(\/admin\/parameters\/[^/]+\/edit)\/questions\b/
    );
    const effectivePath = drawerMatch ? drawerMatch[1] : pathname;

    const segments = effectivePath.split('/').filter(Boolean);
    const crumbs = [{ to: '/dashboard', label: 'Dashboard', clickable: true }];
    let acc = '';

    segments.forEach((seg) => {
        acc += '/' + seg;
        if (seg === 'dashboard') return;
        const mapped = PATH_LABELS[seg];
        if (mapped === null) return;
        const isDynamic = mapped === undefined;
        const label = mapped || seg;
        crumbs.push({ to: acc, label, clickable: !isDynamic });
    });

    return (
        <nav className="breadcrumb" aria-label="Breadcrumb">
            <ol>
                {crumbs.map((c, i) => {
                    const isLast = i === crumbs.length - 1;
                    return (
                        <li key={c.to + i}>
                            {(!isLast && c.clickable)
                                ? <Link to={c.to}>{c.label}</Link>
                                : <span>{c.label}</span>}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}

function BackToTop() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const onScroll = () => setVisible(window.scrollY > 400);
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    if (!visible) return null;

    return (
        <button
            type="button"
            className="back-to-top"
            aria-label="Back to top"
            title="Back to top"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
            ↑
        </button>
    );
}

export function PublicTopBar() {
    const { pathname } = useLocation();
    const { user } = useAuth();

    return (
        <header className="top-bar top-bar--public">
            <div className="top-bar-left">
                <Link to="/" className="brand" title="Home">The PCM Hub</Link>
            </div>
            <div className="top-bar-right">
                <Link to="/" className="btn">Home</Link>
                {!user && pathname !== '/login' && (
                    <Link to="/login" className="btn btn--primary">Login</Link>
                )}
            </div>
        </header>
    );
}

export function SiteFooter() {
    const year = new Date().getFullYear();

    const [legalUrls, setLegalUrls] = useState({});
    useEffect(() => {
        let active = true;
        api.get('/api/legal-documents/current')
            .then(res => { if (active) setLegalUrls(res.data || {}); })
            .catch(() => {});
        return () => { active = false; };
    }, []);
    const privacyUrl = legalUrls.privacy_notice?.public_url || '/docs/Informativa%20WebAPP_revDPO.pdf';
    const termsUrl = legalUrls.terms_of_use?.public_url || '/docs/Terms_of_use_CG.pdf';

    return (
        <footer className="site-footer" role="contentinfo">
            <div className="footer-container">
                <div className="footer-grid">

                    <div className="footer-col">
                        <h4>The PCM Hub</h4>
                        <p className="muted muted-text">
                            The Hub of the <strong>Parametric Comparison Method</strong> collects and organizes syntactic data from natural languages.
                        </p>
                        <div className="footer-license">
                            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">
                                <img
                                    src="https://licensebuttons.net/l/by/4.0/88x31.png"
                                    alt="CC BY 4.0"
                                    style={{ height: '31px', borderRadius: '3px', opacity: 0.8 }}
                                />
                            </a>
                            <span className="muted" style={{ fontSize: '0.75rem', lineHeight: 1.2 }}>
                                Licensed under <br />
                                <a
                                    href="https://creativecommons.org/licenses/by/4.0/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ color: 'inherit', textDecoration: 'underline' }}
                                >
                                    CC BY 4.0 International
                                </a>
                            </span>
                        </div>
                        <p className="muted" style={{ margin: '1rem 0 0', fontSize: '0.85rem' }}>
                            © {year} – The PCM Hub. All rights reserved.
                        </p>
                    </div>

                    <div className="footer-col">
                        <h4>Resources</h4>
                        <ul className="footer-links">
                            <li>
                                <a href={privacyUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text)', textDecoration: 'underline' }}>
                                    Privacy Policy
                                </a>
                            </li>
                            <li>
                                <a href={termsUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text)', textDecoration: 'underline' }}>
                                    Disclaimer
                                </a>
                            </li>
                            <li style={{ marginTop: '0.5rem' }}>
                                <span className="muted" style={{ fontSize: '0.85rem', display: 'block', marginBottom: '0.2rem' }}>
                                    Get in touch:
                                </span>
                                <a href="mailto:pcm_lab@unimore.it" style={{ color: 'var(--text)', fontWeight: 500 }}>
                                    pcm_lab@unimore.it
                                </a>
                            </li>
                            <li style={{ marginTop: '0.5rem' }}>
                                <span className="muted" style={{ fontSize: '0.85rem', display: 'block', marginBottom: '0.2rem' }}>
                                    Help &amp; support:
                                </span>
                                <a href="mailto:support_pcm@unimore.it" style={{ color: 'var(--text)', fontWeight: 500 }}>
                                    support_pcm@unimore.it
                                </a>
                            </li>
                        </ul>
                    </div>

                    <div className="footer-col footer-parent-project">
                        <h4>Parent Project</h4>
                        <p style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>
                            DHisGram - Syntax out of Africa. Deep history through human grammars.
                        </p>
                        <a
                            href="http://www.parametricomparison.unimore.it"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="footer-btn"
                        >
                            Visit the PCM website →
                        </a>
                    </div>

                </div>
            </div>
        </footer>
    );
}

export default function Layout({ children }) {
    const location = useLocation();
    const { logout: contextLogout, user } = useAuth();
    const role = localStorage.getItem('role');
    const isSuperAdmin = !!user?.is_super_admin;

    const [theme, setTheme] = useState(getInitialTheme);
    const [collapsed, setCollapsed] = useState(() =>
        typeof window !== 'undefined' && localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
    );
    const [navOpen, setNavOpen] = useState(false);
    useEffect(() => {
        if (!navOpen) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setNavOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [navOpen]);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem(THEME_STORAGE_KEY, theme);
        window.dispatchEvent(new CustomEvent('pcm-theme-change', { detail: theme }));
    }, [theme]);

    useEffect(() => {
        const handler = (e) => setTheme(prev => (prev === e.detail ? prev : e.detail));
        window.addEventListener('pcm-theme-change', handler);
        return () => window.removeEventListener('pcm-theme-change', handler);
    }, []);

    useEffect(() => {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
    }, [collapsed]);

    const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
    const toggleSidebar = () => setCollapsed((c) => !c);

    const handleLogout = () => {
        const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
        const savedDensity = localStorage.getItem(DENSITY_STORAGE_KEY);
        localStorage.clear();
        if (savedTheme) localStorage.setItem(THEME_STORAGE_KEY, savedTheme);
        if (savedDensity) localStorage.setItem(DENSITY_STORAGE_KEY, savedDensity);
        contextLogout('/');
    };

    const isCurrent = (path) => location.pathname.startsWith(path) ? 'is-current' : '';

    const citeLabel = role === 'admin' ? 'How to cite (edit)' : 'Citation Guidelines';

    return (
        <>
            <div className={`app-wrapper${collapsed ? ' is-sidebar-collapsed' : ''}`}>
                <header className="top-bar">
                    <div className="top-bar-left">
                        <button
                            type="button"
                            className="nav-burger"
                            onClick={() => setNavOpen(o => !o)}
                            aria-label={navOpen ? 'Close menu' : 'Open menu'}
                            aria-expanded={navOpen}
                            aria-controls="main-sidebar"
                        >
                            <Menu size={20} />
                        </button>
                        <Link to="/dashboard" className="brand" title="Dashboard">The PCM Hub</Link>
                        <Breadcrumb pathname={location.pathname} />
                    </div>
                    <div className="top-bar-right">
                        <Link to="/me" className="btn account-link" style={{ background: 'transparent', border: 'none', fontWeight: 'bold', textDecoration: 'underline' }}>
                            MyAccount
                        </Link>
                        <button
                            type="button"
                            className="theme-toggle"
                            onClick={toggleTheme}
                            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                            aria-pressed={theme === 'dark'}
                        >
                            {theme === 'dark' ? (
                                <svg className="theme-toggle__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <circle cx="12" cy="12" r="4" />
                                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                                </svg>
                            ) : (
                                <svg className="theme-toggle__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                                </svg>
                            )}
                            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
                        </button>
                        <button className="btn" onClick={handleLogout}>Logout</button>
                    </div>
                </header>

                {navOpen && (
                    <div className="sidebar-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />
                )}
                <aside className={`sidebar${collapsed ? ' is-collapsed' : ''}${navOpen ? ' is-open' : ''}`} id="main-sidebar">
                    <div className="sidebar-header">
                        <button
                            type="button"
                            className="sidebar-toggle"
                            onClick={toggleSidebar}
                            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                            aria-pressed={collapsed}
                        >
                            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
                        </button>
                    </div>
                    <nav
                        className="sidebar-nav"
                        onClick={(e) => { if (navOpen && e.target.closest('a')) setNavOpen(false); }}
                    >
                        <ul className="nav-list">
                            <li>
                                <Link className={`btn ${location.pathname === '/dashboard' ? 'is-current' : ''}`} to="/dashboard" title="Dashboard">
                                    <LayoutDashboard size={18} className="nav-icon" />
                                    <span className="nav-label">Dashboard</span>
                                </Link>
                            </li>

                            <li>
                                <Link className={`btn ${isCurrent('/how-to-cite')}`} to="/how-to-cite" title={citeLabel}>
                                    <Quote size={18} className="nav-icon" />
                                    <span className="nav-label">{citeLabel}</span>
                                </Link>
                            </li>

                            {role !== 'public' && (
                                <>
                                    <li className="nav-divider-label" aria-hidden="true"></li>
                                    <li>
                                        <Link className={`btn ${isCurrent('/languages')}`} to="/languages" title="Languages">
                                            <Languages size={18} className="nav-icon" />
                                            <span className="nav-label">Languages</span>
                                        </Link>
                                    </li>
                                    {role !== 'admin' && (
                                        <li>
                                            <Link className={`btn ${isCurrent('/parameters')}`} to="/parameters" title="Parameters">
                                                <SlidersHorizontal size={18} className="nav-icon" />
                                                <span className="nav-label">Parameters</span>
                                            </Link>
                                        </li>
                                    )}

                                    {role === 'admin' && (
                                        <>
                                            <li>
                                                <Link
                                                    className={`btn ${(location.pathname.startsWith('/admin/parameters') && !location.pathname.startsWith('/admin/parameters/graph')) || location.pathname.startsWith('/parameters/') ? 'is-current' : ''}`}
                                                    to="/admin/parameters"
                                                    title="Parameters"
                                                >
                                                    <SlidersHorizontal size={18} className="nav-icon" />
                                                    <span className="nav-label">Parameters</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/admin/parameters/graph')}`} to="/admin/parameters/graph" title="Parameters Graph">
                                                    <Network size={18} className="nav-icon" />
                                                    <span className="nav-label">Parameters Graph</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/admin/questions')}`} to="/admin/questions" title="Questions">
                                                    <HelpCircle size={18} className="nav-icon" />
                                                    <span className="nav-label">Questions</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/admin/motivations')}`} to="/admin/motivations" title="Motivations">
                                                    <MessageSquareQuote size={18} className="nav-icon" />
                                                    <span className="nav-label">Motivations</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/admin/taxonomy')}`} to="/admin/taxonomy" title="Taxonomy">
                                                    <Workflow size={18} className="nav-icon" />
                                                    <span className="nav-label">Taxonomy</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/tablea')}`} to="/tablea" title="Table A">
                                                    <Table size={18} className="nav-icon" />
                                                    <span className="nav-label">Table A</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/queries')}`} to="/queries" title="Filters">
                                                    <Filter size={18} className="nav-icon" />
                                                    <span className="nav-label">Filters</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/admin/accounts')}`} to="/admin/accounts" title="Accounts">
                                                    <Users size={18} className="nav-icon" />
                                                    <span className="nav-label">Accounts</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/admin/history')}`} to="/admin/history" title="History & Backups">
                                                    <History size={18} className="nav-icon" />
                                                    <span className="nav-label">History & Backups</span>
                                                </Link>
                                            </li>
                                            <li>
                                                <Link className={`btn ${isCurrent('/admin/legal-documents')}`} to="/admin/legal-documents" title="Legal Documents">
                                                    <FileText size={18} className="nav-icon" />
                                                    <span className="nav-label">Legal Documents</span>
                                                </Link>
                                            </li>
                                            {isSuperAdmin && (
                                                <>
                                                    <li>
                                                        <Link className={`btn ${isCurrent('/admin/migration-import')}`} to="/admin/migration-import" title="Migration Import" style={{ color: 'var(--brand)' }}>
                                                            <DatabaseZap size={18} className="nav-icon" />
                                                            <span className="nav-label">Migration Import</span>
                                                        </Link>
                                                    </li>
                                                    <li>
                                                        <Link className={`btn ${isCurrent('/admin/backup-restore')}`} to="/admin/backup-restore" title="Backup Restore">
                                                            <Upload size={18} className="nav-icon" />
                                                            <span className="nav-label">Backup Restore</span>
                                                        </Link>
                                                    </li>
                                                    <li>
                                                        <Link className={`btn ${isCurrent('/admin/whats-new')}`} to="/admin/whats-new" title="What's New">
                                                            <Megaphone size={18} className="nav-icon" />
                                                            <span className="nav-label">What&apos;s New</span>
                                                        </Link>
                                                    </li>
                                                </>
                                            )}
                                        </>
                                    )}

                                    <li>
                                        <Link className={`btn ${isCurrent('/instructions')}`} to="/instructions" title="Instructions">
                                            <BookOpen size={18} className="nav-icon" />
                                            <span className="nav-label">Instructions</span>
                                        </Link>
                                    </li>
                                    <li>
                                        <Link className={`btn ${isCurrent('/manual')}`} to="/manual" title="Manual">
                                            <BookMarked size={18} className="nav-icon" />
                                            <span className="nav-label">Manual</span>
                                        </Link>
                                    </li>
                                    <li>
                                        <Link className={`btn ${isCurrent('/glossary')}`} to="/glossary" title="Glossary">
                                            <BookA size={18} className="nav-icon" />
                                            <span className="nav-label">Glossary</span>
                                        </Link>
                                    </li>
                                </>
                            )}
                        </ul>
                    </nav>
                </aside>

                <div className="main-layout">
                    <main id="main">
                        <div className="main-container">
                            {children}
                        </div>
                    </main>
                </div>
            </div>

            <SiteFooter />
            <BackToTop />
        </>
    );
}
