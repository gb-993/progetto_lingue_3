import { useState, useEffect } from 'react';
import { DatabaseBackup, Upload, FileArchive, Loader2 } from 'lucide-react';
import api from '../../api';
import { saveResponse } from '../../utils/download';
import useJobPolling from '../../utils/useJobPolling';
import ConfirmDialog from '../../components/ConfirmDialog';

// fasi del backend (backup_restore.py)
const PHASE_ORDER = [
    'queued',
    'wipe',
    'taxonomy',
    'schema',
    'metadata',
    'glossary',
    'compilation',
    'extras',
    'recompute',
    'state',
    'done',
];
// compilation è la fase più lunga
const PHASE_WEIGHTS = {
    queued: 0,
    wipe: 1,
    taxonomy: 1,
    schema: 2,
    metadata: 1,
    glossary: 1,
    compilation: 80,
    extras: 4,
    recompute: 10,
    state: 2,
    done: 0,
};
const TOTAL_WEIGHT = Object.values(PHASE_WEIGHTS).reduce((a, b) => a + b, 0);

const MAX_POLL_FAILURES_IN_A_ROW = 40;

function computeRestorePercent(state) {
    if (!state) return 0;
    if (state.finished) return state.error ? 0 : 100;
    const phaseIndex = PHASE_ORDER.indexOf(state.phase);
    if (phaseIndex < 0) return 0;
    let cumulative = 0;
    for (let i = 0; i < phaseIndex; i++) {
        cumulative += PHASE_WEIGHTS[PHASE_ORDER[i]] || 0;
    }
    const phaseWeight = PHASE_WEIGHTS[state.phase] || 0;
    const phaseFraction = state.total > 0 ? Math.min(1, (state.current || 0) / state.total) : 0;
    cumulative += phaseWeight * phaseFraction;
    return Math.min(99, Math.round((cumulative / TOTAL_WEIGHT) * 100));
}

function computeExportPercent(state) {
    if (!state) return 0;
    if (state.finished) return 100;
    return state.total > 0 ? Math.min(99, Math.round(((state.current || 0) / state.total) * 100)) : 0;
}

function formatElapsed(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}m ${r}s` : `${r}s`;
}

function useStopwatch(running) {
    const [startedAt, setStartedAt] = useState(0);
    const [now, setNow] = useState(0);
    useEffect(() => {
        if (!running) return undefined;
        const timer = setInterval(() => setNow(Date.now()), 500);
        return () => clearInterval(timer);
    }, [running]);
    return [Math.max(0, now - startedAt) / 1000, () => setStartedAt(Date.now())];
}

export default function BackupRestore() {
    const [restoreMode, setRestoreMode] = useState(null);
    const [busy, setBusy] = useState(false);
    const [report, setReport] = useState(null);
    const [error, setError] = useState('');
    const [jobId, setJobId] = useState(null);
    const [jobState, setJobState] = useState(null);
    const [dialog, setDialog] = useState(null);
    const [elapsed, startStopwatch] = useStopwatch(busy);

    const [exportJob, setExportJob] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState('');
    const [exportElapsed, startExportStopwatch] = useStopwatch(exporting);

    const [importing, setImporting] = useState(false);
    const [importReport, setImportReport] = useState(null);
    const [importError, setImportError] = useState('');
    const [importElapsed, startImportStopwatch] = useStopwatch(importing);

    const uploadBusy = busy || importing;

    const startImport = async (file) => {
        setImporting(true);
        startImportStopwatch();
        setImportError('');
        setImportReport(null);
        try {
            const formData = new FormData();
            formData.append('file', file);
            const res = await api.post('/api/admin/import/excel', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            setImportReport(res.data);
        } catch (err) {
            setImportError(err.response?.data?.detail || 'Error during import.');
        } finally {
            setImporting(false);
        }
    };

    const downloadImportErrors = async () => {
        try {
            const res = await api.post('/api/admin/import/error-report/xlsx', {
                errors: importReport.errors,
                target_language_id: importReport.target_language_id,
                target_language_name: importReport.target_language_name,
            }, { responseType: 'blob' });
            saveResponse(res, 'PCM_import_errors.xlsx');
        } catch {
            setImportError('Error downloading the report.');
        }
    };

    const startRestore = async (file, mode) => {
        setRestoreMode(mode);
        setBusy(true);
        startStopwatch();
        setError('');
        setReport(null);
        setJobId(null);
        setJobState(null);
        try {
            const formData = new FormData();
            formData.append('file', file);
            const res = await api.post(
                `/api/admin/backup-restore?wipe=${mode === 'wipe' ? 'true' : 'false'}`,
                formData,
                { headers: { 'Content-Type': 'multipart/form-data' } }
            );
            if (res.data?.job_id) {
                setJobId(res.data.job_id);
            } else {
                setError('Server did not return a job_id.');
                setBusy(false);
            }
        } catch (err) {
            setError(err.response?.data?.detail || 'Error starting backup restore.');
            setBusy(false);
        }
    };

    const confirmWipeRestore = (file) => setDialog({
        title: 'Wipe and restore?',
        message: 'All data will be deleted and replaced with the backup. Users are kept. This cannot be undone.',
        confirmLabel: 'Wipe and restore',
        danger: true,
        onConfirm: () => { startRestore(file, 'wipe'); },
    });

    const restoreOutcome = (mode) => restoreMode === mode && (
        <>
            {busy && (
                <JobProgress
                    percent={computeRestorePercent(jobState)}
                    label={jobState?.phase_label || 'Starting…'}
                    current={jobState?.current}
                    total={jobState?.total}
                    elapsed={elapsed}
                />
            )}
            {error && (
                <div className="alert alert-error">{error}</div>
            )}
            {report && <RestoreReport report={report} />}
        </>
    );

    useJobPolling(jobId ? `/api/admin/backup-restore/status/${jobId}` : null, {
        onUpdate: setJobState,
        onFinished: (state) => {
            if (state.error) {
                setError(state.error);
            } else {
                setReport(state.report);
            }
            setBusy(false);
        },
        onError: (err) => {
            setError(err.response?.data?.detail || 'Error polling job status.');
            setBusy(false);
        },
    });

    const handleStartFullBackup = async () => {
        setExporting(true);
        startExportStopwatch();
        setExportJob(null);
        setExportError('');
        try {
            const res = await api.post('/api/admin/export/full-backup/zip', {});
            const newJobId = res.data?.job_id;
            if (!newJobId) throw new Error('Server did not return a job_id.');
            setExportJob({ jobId: newJobId, state: null, retrying: false });
        } catch (err) {
            setExportError(err.response?.data?.detail || err.message || 'Could not start the full backup.');
            setExporting(false);
        }
    };

    const exportJobId = exportJob?.jobId;
    const updateExportJob = (patch) =>
        setExportJob(prev => prev?.jobId === exportJobId ? { ...prev, ...patch } : prev);

    useJobPolling(exportJobId ? `/api/admin/export/full-backup/zip/status/${exportJobId}` : null, {
        maxRetries: MAX_POLL_FAILURES_IN_A_ROW,
        onUpdate: (state) => updateExportJob({ state, retrying: false }),
        onRetry: () => updateExportJob({ retrying: true }),
        onFinished: async (state, isCancelled) => {
            if (state.error) {
                setExportError(state.error);
            } else {
                try {
                    const res = await api.get(
                        `/api/admin/export/full-backup/zip/download/${exportJobId}`,
                        { responseType: 'blob' }
                    );
                    saveResponse(res, 'PCM_full_backup.zip');
                } catch (err) {
                    setExportError(err.response?.data?.detail || 'Could not download the full backup file.');
                }
            }
            if (!isCancelled()) {
                setExporting(false);
                setExportJob(null);
            }
        },
        onError: (err) => {
            const status = err.response?.status;
            let message = err.response?.data?.detail || 'Error polling export job.';
            if (status === 404) {
                message = 'The server restarted while generating the backup. Please try again.';
            } else if (!err.response || status >= 500) {
                message = 'The server stopped responding while generating the backup. Please try again.';
            }
            setExportError(message);
            setExporting(false);
            setExportJob(null);
        },
    });

    const exportLabel = exportJob?.retrying
        ? 'Server not responding, retrying…'
        : exportJob?.state?.phase_label || 'Starting…';

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1>Backup &amp; Restore</h1>
            </header>

            <div className="grid grid-2">
                <div className="card card--tile">
                    <div className="card--tile__body">
                        {exporting ? (
                            <JobProgress
                                percent={computeExportPercent(exportJob?.state)}
                                label={exportLabel}
                                current={exportJob?.state?.current}
                                total={exportJob?.state?.total}
                                elapsed={exportElapsed}
                            />
                        ) : (
                            <DatabaseBackup size={96} strokeWidth={1.25} />
                        )}
                        {exportError && (
                            <div className="alert alert-error">{exportError}</div>
                        )}
                    </div>
                    <div className="card--tile__actions">
                        <button
                            type="button"
                            className="btn btn--primary"
                            onClick={handleStartFullBackup}
                            disabled={exporting}
                        >
                            {exporting ? 'Generating…' : 'Start backup'}
                        </button>
                    </div>
                </div>

                <UploadCard
                    title="Single upload"
                    accept=".xlsx,.xlsm"
                    dropLabel="Choose or drop an Excel file"
                    buttonLabel="Upload"
                    busy={uploadBusy}
                    onStart={startImport}
                >
                    {importing && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                            <Loader2 size={18} className="spin" />
                            Importing… {formatElapsed(importElapsed)}
                        </div>
                    )}
                    {importError && <div className="alert alert-error">{importError}</div>}
                    {importReport && <ImportReport report={importReport} onDownloadErrors={downloadImportErrors} />}
                </UploadCard>

                <UploadCard
                    title="Update"
                    buttonLabel="Upsert"
                    busy={uploadBusy}
                    onStart={(file) => startRestore(file, 'update')}
                >
                    {restoreOutcome('update')}
                </UploadCard>

                <UploadCard
                    title="Delete database, restart from zero"
                    buttonLabel="Wipe and restore"
                    danger
                    busy={uploadBusy}
                    onStart={confirmWipeRestore}
                >
                    {restoreOutcome('wipe')}
                </UploadCard>
            </div>

            {dialog && <ConfirmDialog config={dialog} onClose={() => setDialog(null)} />}
        </div>
    );
}

function UploadCard({
    title, buttonLabel, accept = '.zip', dropLabel = 'Choose or drop a backup .zip',
    danger = false, busy, onStart, children,
}) {
    const [file, setFile] = useState(null);
    const [dragOver, setDragOver] = useState(false);
    const handleSubmit = (e) => {
        e.preventDefault();
        if (file && !busy) onStart(file);
    };
    const handleDrop = (e) => {
        e.preventDefault();
        setDragOver(false);
        const dropped = e.dataTransfer.files[0];
        if (dropped && !busy) setFile(dropped);
    };
    const dropClass = ['file-drop', dragOver && 'is-over', file && 'has-file', busy && 'is-disabled']
        .filter(Boolean).join(' ');
    const FileIcon = file ? FileArchive : Upload;
    return (
        <form className="card card--tile" onSubmit={handleSubmit}>
            <h3 style={{ color: danger ? 'var(--brand)' : undefined }}>{title}</h3>
            <div className="card--tile__body">
                <label
                    className={dropClass}
                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                >
                    <input
                        type="file"
                        accept={accept}
                        className="sr-only"
                        onChange={(e) => setFile(e.target.files[0] || null)}
                        disabled={busy}
                    />
                    <FileIcon size={48} strokeWidth={1.25} />
                    {file ? file.name : dropLabel}
                </label>
                {children}
            </div>
            <div className="card--tile__actions">
                <button
                    type="submit"
                    className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
                    disabled={!file || busy}
                    style={danger ? { color: 'var(--brand)' } : undefined}
                >
                    {buttonLabel}
                </button>
            </div>
        </form>
    );
}

function JobProgress({ percent, label, current, total, elapsed }) {
    return (
        <div>
            <div style={{
                width: '100%',
                height: '14px',
                background: 'var(--surface-2)',
                borderRadius: '7px',
                overflow: 'hidden',
                border: '1px solid var(--border)',
                marginBottom: '0.5rem',
            }}>
                <div style={{
                    width: `${percent}%`,
                    height: '100%',
                    background: 'var(--progress-gradient)',
                    transition: 'width 0.4s ease',
                }} />
            </div>
            <div className="muted" style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span>{percent}% · {label}{total > 0 && ` (${current || 0} / ${total})`}</span>
                <span>{formatElapsed(elapsed)}</span>
            </div>
        </div>
    );
}

function RestoreReport({ report }) {
    const langsRestored = report.languages_restored || [];
    const langsFailed = report.languages_failed || [];
    const errors = report.errors || [];
    const hasProblems = errors.length > 0 || langsFailed.length > 0;

    return (
        <div style={{ textAlign: 'left' }}>
            <div className={`alert ${hasProblems ? 'alert-warning' : 'alert-success'}`}>
                <strong>{hasProblems ? 'Restore completed with warnings' : 'Restore completed'}</strong>
                {' · '}{langsRestored.length} languages restored
                {langsFailed.length > 0 && ` · ${langsFailed.length} failed`}
                {errors.length > 0 && ` · ${errors.length} errors`}
            </div>

            {hasProblems && (
                <details style={{ marginTop: '0.75rem' }}>
                    <summary style={{ cursor: 'pointer' }}>Show details</summary>
                    <ul style={{ marginTop: '0.5rem', maxHeight: '300px', overflow: 'auto' }}>
                        {langsFailed.length > 0 && (
                            <li><strong>Failed languages:</strong> {langsFailed.join(', ')}</li>
                        )}
                        {errors.slice(0, 200).map((errorEntry, index) => (
                            <li key={index}>
                                <code>{errorEntry._file || errorEntry.sheet || '?'}</code>
                                {errorEntry.row ? `, row ${errorEntry.row}` : ''}
                                {errorEntry.value ? ` (${errorEntry.value})` : ''}
                                {' — '}
                                {errorEntry.reason}
                            </li>
                        ))}
                        {errors.length > 200 && (
                            <li className="muted">…and {errors.length - 200} more</li>
                        )}
                    </ul>
                </details>
            )}
        </div>
    );
}

function ImportReport({ report, onDownloadErrors }) {
    const errors = report.errors || [];
    const hasErrors = errors.length > 0;

    return (
        <div style={{ textAlign: 'left' }}>
            <div className={`alert ${hasErrors ? 'alert-warning' : 'alert-success'}`}>
                <strong>{hasErrors ? 'Import completed with errors' : 'Import completed'}</strong>
                {report.target_language_name && ` · ${report.target_language_name}`}
                {hasErrors && ` · ${errors.length} errors`}
                {report.recompute === 'all_languages_started' && ' · values are being recomputed'}
            </div>

            {hasErrors && (
                <details style={{ marginTop: '0.75rem' }}>
                    <summary style={{ cursor: 'pointer' }}>Show details</summary>
                    <button type="button" className="btn" onClick={onDownloadErrors} style={{ marginTop: '0.5rem' }}>
                        Download error report (.xlsx)
                    </button>
                    <ul style={{ marginTop: '0.5rem', maxHeight: '300px', overflow: 'auto' }}>
                        {errors.map((errorEntry, index) => (
                            <li key={index}>
                                <code>{errorEntry.sheet}</code>
                                {errorEntry.row ? `, row ${errorEntry.row}` : ''}
                                {errorEntry.column ? `, ${errorEntry.column}` : ''}
                                {errorEntry.value ? ` (${errorEntry.value})` : ''}
                                {' — '}
                                {errorEntry.reason}
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </div>
    );
}
