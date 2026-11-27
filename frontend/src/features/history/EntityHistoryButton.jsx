import { useState } from 'react';
import Drawer from '../../components/Drawer';
import { VersionFeed, VersionDetail, LoadMore } from './versionParts';
import { ENTITY_LABELS } from './versionLabels';
import useVersionFeed from './useVersionFeed';

export default function EntityHistoryButton({ entityType, entityId }) {
    const [open, setOpen] = useState(false);
    const entityName = (ENTITY_LABELS[entityType]?.name || entityType).toLowerCase();

    return (
        <>
            <button
                type="button"
                className="link-btn"
                onClick={() => setOpen(true)}
                title={`Who changed this ${entityName} and when`}
            >
                View full history
            </button>
            <Drawer open={open} onClose={() => setOpen(false)} ariaLabel={`History of ${entityName} ${entityId}`}>
                {open && <EntityHistory entityType={entityType} entityId={entityId} entityName={entityName} />}
            </Drawer>
        </>
    );
}

function EntityHistory({ entityType, entityId, entityName }) {
    const feed = useVersionFeed({ entity_type: entityType, entity_id: entityId });
    const [activeId, setActiveId] = useState(null);

    return (
        <>
            <h2 style={{ marginTop: 0 }}>History of {entityName} {entityId}</h2>
            {feed.error && <div className="alert alert-error">{feed.error}</div>}
            {!feed.loading && !feed.error && feed.items.length === 0 && (
                <p className="muted">No change recorded.</p>
            )}
            {feed.loading && feed.items.length === 0 && <p>Loading...</p>}
            <VersionFeed
                items={feed.items}
                showTarget={false}
                activeId={activeId}
                onSelect={setActiveId}
                renderDetail={(id) => <VersionDetail versionId={id} showEditLink={false} />}
            />
            <LoadMore feed={feed} />
        </>
    );
}
