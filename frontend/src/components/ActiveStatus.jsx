export default function ActiveStatus({ isActive, children }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span className={`status ${isActive ? 'ok' : 'bad'}`}>
                {isActive ? 'Active' : 'Disabled'}
            </span>
            {children}
        </div>
    );
}
