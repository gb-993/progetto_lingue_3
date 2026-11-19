import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import api from '../../api';
import WhatsNewCarousel from '../../components/WhatsNewCarousel';
import useWhatsNewImages from '../../utils/useWhatsNewImages';
import useUnsavedChangesGuard from '../../utils/useUnsavedChangesGuard';

const InstructionsEditor = lazy(() => import('../instructions/InstructionsEditor'));

const MAX_SLIDES = 20;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const SLIDE_EDITOR_INIT = {
    height: 260,
    min_height: 220,
    max_height: 480,
    plugins: 'lists link autoresize',
    toolbar: 'undo redo | bold italic underline | bullist numlist | link | removeformat',
    statusbar: false,
    paste_data_images: false,
};

let lastUid = 0;
const nextUid = () => ++lastUid;

const blankSlide = () => ({ uid: nextUid(), title: '', html: '', imageId: null, file: null, localUrl: null, adminsOnly: false });

const fromServer = (slides) => slides.map(s => ({
    ...blankSlide(),
    title: s.title || '',
    html: s.html || '',
    imageId: s.image_id ?? null,
    adminsOnly: !!s.admins_only,
}));

const hasRealText = (html) => (html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length > 0;
const hasImage = (s) => s.imageId != null || !!s.file;
const isEmptySlide = (s) => !s.title.trim() && !hasImage(s) && !hasRealText(s.html);
const normalizeHtml = (html) => (html || '').replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();

const snapshot = (slides, audience) => JSON.stringify({
    audience,
    slides: slides.map(s => [s.title.trim(), normalizeHtml(s.html), s.imageId, s.file ? s.uid : null, s.adminsOnly]),
});

const errorText = (err, fallback) => {
    const detail = err.response?.data?.detail;
    return typeof detail === 'string' ? detail : fallback;
};

function SlideTextEditor({ html, onChange }) {
    const [initialHtml] = useState(html);
    return <InstructionsEditor initialValue={initialHtml} onChange={onChange} extraInit={SLIDE_EDITOR_INIT} />;
}

export default function WhatsNew() {
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [published, setPublished] = useState({ slides: [], audience: 'all' });
    const [slides, setSlides] = useState([]);
    const [audience, setAudience] = useState('all');
    const [selectedUid, setSelectedUid] = useState(null);
    const [editorRound, setEditorRound] = useState(0);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [previewOpen, setPreviewOpen] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const fileInputRef = useRef(null);
    const localUrlsRef = useRef([]);

    const serverImageUrls = useWhatsNewImages(
        published.slides.map(s => s.imageId).filter(id => id != null)
    );
    const imageUrlOf = (s) => s.localUrl ?? (s.imageId != null ? serverImageUrls[s.imageId] ?? null : null);

    useEffect(() => {
        api.get('/api/whats-new')
            .then(res => {
                const loaded = fromServer(res.data?.slides ?? []);
                const initial = loaded.length ? loaded : [blankSlide()];
                const initialAudience = res.data?.audience === 'admins' ? 'admins' : 'all';
                setPublished({ slides: initial, audience: initialAudience });
                setSlides(initial);
                setAudience(initialAudience);
                setSelectedUid(initial[0].uid);
            })
            .catch(() => setLoadError('Could not load the announcement. Reload the page to try again.'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        const urls = localUrlsRef.current;
        return () => urls.forEach(url => URL.revokeObjectURL(url));
    }, []);

    const attachImage = useCallback((uid, file) => {
        if (!file) return;
        if (!IMAGE_TYPES.includes(file.type)) {
            setError('That file is not a supported image. Use PNG, JPG or WebP.');
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            setError(`This image is ${(file.size / 1048576).toFixed(1)} MB and the limit is 2 MB. Crop it or save it as JPG, then try again.`);
            return;
        }
        const url = URL.createObjectURL(file);
        localUrlsRef.current.push(url);
        setError('');
        setSlides(prev => prev.map(s => (s.uid === uid ? { ...s, file, localUrl: url, imageId: null } : s)));
    }, []);

    useEffect(() => {
        if (!selectedUid || previewOpen || saving) return undefined;
        const onPaste = (event) => {
            const item = [...(event.clipboardData?.items ?? [])]
                .find(it => it.kind === 'file' && it.type.startsWith('image/'));
            if (!item) return;
            event.preventDefault();
            attachImage(selectedUid, item.getAsFile());
        };
        document.addEventListener('paste', onPaste);
        return () => document.removeEventListener('paste', onPaste);
    }, [selectedUid, previewOpen, saving, attachImage]);

    const isDirty = !loading && snapshot(slides, audience) !== snapshot(published.slides, published.audience);
    useUnsavedChangesGuard(isDirty && !saving, 'You have unpublished changes to the announcement. Leave anyway?');

    if (loading) {
        return (
            <div className="container mt-2">
                <p className="muted">Loading…</p>
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="container mt-2">
                <div className="alert alert-error">{loadError}</div>
            </div>
        );
    }

    const selectedIndex = Math.max(0, slides.findIndex(s => s.uid === selectedUid));
    const selected = slides[selectedIndex];
    const selectedImageUrl = imageUrlOf(selected);

    const updateSlide = (uid, patch) => {
        setSlides(prev => prev.map(s => (s.uid === uid ? { ...s, ...patch } : s)));
    };

    const addSlide = () => {
        const slide = blankSlide();
        setSlides([...slides, slide]);
        setSelectedUid(slide.uid);
        setError('');
    };

    const moveSlide = (index, step) => {
        const target = index + step;
        if (target < 0 || target >= slides.length) return;
        const next = [...slides];
        [next[index], next[target]] = [next[target], next[index]];
        setSlides(next);
        setSelectedUid(slides[index].uid);
    };

    const deleteSlide = (index) => {
        const removed = slides[index];
        const next = slides.filter((_, k) => k !== index);
        setSlides(next);
        if (removed.uid === selected.uid) {
            setSelectedUid(next[Math.min(index, next.length - 1)].uid);
        }
        setError('');
    };

    const findEmptySlideProblem = () => {
        if (slides.every(isEmptySlide)) return null;
        const emptyIndex = slides.findIndex(isEmptySlide);
        if (emptyIndex < 0) return null;
        setSelectedUid(slides[emptyIndex].uid);
        return `Slide ${emptyIndex + 1} is empty. Add a title, a screenshot or some text, or delete it.`;
    };

    const handlePreview = () => {
        if (slides.every(isEmptySlide)) {
            setError('Nothing to preview yet. Add a title, a screenshot or some text.');
            return;
        }
        const problem = findEmptySlideProblem();
        if (problem) {
            setError(problem);
            return;
        }
        setError('');
        setPreviewOpen(true);
    };

    const handleCancel = () => {
        setSlides(published.slides);
        setAudience(published.audience);
        setSelectedUid(published.slides[0].uid);
        setEditorRound(r => r + 1);
        setError('');
    };

    const handlePublish = async () => {
        const problem = findEmptySlideProblem();
        if (problem) {
            setError(problem);
            return;
        }
        setSaving(true);
        setError('');
        setNotice('');
        try {
            const toPublish = [];
            for (const slide of slides.every(isEmptySlide) ? [] : slides) {
                let imageId = slide.imageId;
                if (slide.file) {
                    const form = new FormData();
                    form.append('file', slide.file);
                    const res = await api.post('/api/admin/whats-new/images', form, {
                        headers: { 'Content-Type': 'multipart/form-data' },
                    });
                    imageId = res.data.id;
                }
                toPublish.push({ ...slide, title: slide.title.trim(), imageId, file: null });
            }
            await api.put('/api/admin/whats-new', {
                audience,
                slides: toPublish.map(s => ({ title: s.title, html: s.html, image_id: s.imageId, admins_only: s.adminsOnly })),
            });
            const next = toPublish.length ? toPublish : [blankSlide()];
            setPublished({ slides: next, audience });
            setSlides(next);
            if (!next.some(s => s.uid === selectedUid)) {
                setSelectedUid(next[0].uid);
                setEditorRound(r => r + 1);
            }
            if (!toPublish.length) {
                setNotice('Published. No announcement is shown now.');
            } else {
                setNotice(audience === 'admins'
                    ? 'Published. Administrators will see it once.'
                    : 'Published. All users will see it once.');
            }
        } catch (err) {
            setError(errorText(err, 'Publishing failed. Please retry.'));
        } finally {
            setSaving(false);
        }
    };

    const onDrop = (event) => {
        event.preventDefault();
        setDragOver(false);
        attachImage(selected.uid, event.dataTransfer.files?.[0]);
    };

    const previewSlides = slides.map(s => ({
        key: s.uid,
        title: s.title.trim(),
        html: s.html,
        hasImage: hasImage(s),
        imageUrl: imageUrlOf(s),
    }));

    return (
        <div className="container">
            <header className="dashboard-hero">
                <h1 style={{ margin: 0 }}>What&apos;s New</h1>
            </header>

            <p className="muted wn-admin-help">
                Announcement shown once to users in the welcome window.
                <strong> Saving = publishing:</strong> everyone in the selected audience sees it again once, even if you changed nothing.
                Screenshots you remove are deleted from the server when you publish.
                Leave every slide empty to show no announcement.
            </p>

            {error && <div className="alert alert-error">{error}</div>}

            <div className="wn-admin-grid">
                <div className="card">
                    <h2 className="wn-admin-list-title">Slides</h2>
                    <ol className="wn-slide-list">
                        {slides.map((s, k) => {
                            const thumbUrl = imageUrlOf(s);
                            return (
                                <li
                                    key={s.uid}
                                    className="wn-slide-item"
                                    aria-current={s.uid === selected.uid ? 'true' : undefined}
                                >
                                    <button type="button" className="wn-slide-pick" onClick={() => setSelectedUid(s.uid)}>
                                        <span className="wn-slide-num">{k + 1}</span>
                                        <span className="wn-thumb">
                                            {thumbUrl ? <img src={thumbUrl} alt="" /> : !hasImage(s) && 'Text only'}
                                        </span>
                                        <span className="wn-slide-label">
                                            <span className={s.title.trim() ? 'wn-slide-name' : 'wn-slide-name is-empty'}>
                                                {s.title.trim() || 'Untitled'}
                                            </span>
                                            {s.adminsOnly && audience === 'all' && <span className="wn-slide-tag">Admins</span>}
                                        </span>
                                    </button>
                                    <span className="wn-slide-actions">
                                        <button
                                            type="button"
                                            className="wn-icon-btn"
                                            aria-label={`Move slide ${k + 1} up`}
                                            disabled={k === 0 || saving}
                                            onClick={() => moveSlide(k, -1)}
                                        >
                                            ↑
                                        </button>
                                        <button
                                            type="button"
                                            className="wn-icon-btn"
                                            aria-label={`Move slide ${k + 1} down`}
                                            disabled={k === slides.length - 1 || saving}
                                            onClick={() => moveSlide(k, 1)}
                                        >
                                            ↓
                                        </button>
                                        <button
                                            type="button"
                                            className="wn-icon-btn"
                                            aria-label={`Delete slide ${k + 1}`}
                                            disabled={slides.length === 1 || saving}
                                            onClick={() => deleteSlide(k)}
                                        >
                                            ✕
                                        </button>
                                    </span>
                                </li>
                            );
                        })}
                    </ol>
                    <button
                        type="button"
                        className="btn"
                        onClick={addSlide}
                        disabled={saving || slides.length >= MAX_SLIDES}
                    >
                        + Add slide
                    </button>
                </div>

                <div className="card wn-admin-editor">
                    <div className="wn-editor-head">
                        <h2>Slide {selectedIndex + 1}</h2>
                        <span className="muted wn-small">
                            {slides.length} {slides.length === 1 ? 'slide' : 'slides'} in this announcement
                        </span>
                    </div>

                    <div className="form-row">
                        <label htmlFor="wn-slide-title">Title</label>
                        <input
                            id="wn-slide-title"
                            type="text"
                            maxLength={200}
                            placeholder="e.g. Your filters stay put"
                            value={selected.title}
                            disabled={saving}
                            onChange={(e) => updateSlide(selected.uid, { title: e.target.value })}
                        />
                    </div>

                    {audience === 'all' && (
                        <label className="wn-admins-only">
                            <input
                                type="checkbox"
                                checked={selected.adminsOnly}
                                disabled={saving}
                                onChange={(e) => updateSlide(selected.uid, { adminsOnly: e.target.checked })}
                            />
                            Administrators only <span className="muted wn-small">(other users skip this slide)</span>
                        </label>
                    )}

                    <div className="form-row">
                        <span className="wn-field-label">
                            Screenshot <span className="muted wn-small">(optional)</span>
                        </span>
                        <div
                            className={dragOver ? 'wn-shot-area is-over' : 'wn-shot-area'}
                            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={onDrop}
                        >
                            {hasImage(selected) ? (
                                <>
                                    <figure className="wn-shot-current">
                                        {selectedImageUrl && <img src={selectedImageUrl} alt={`Screenshot of slide ${selectedIndex + 1}`} />}
                                    </figure>
                                    <div className="wn-shot-actions">
                                        <button type="button" className="btn" disabled={saving} onClick={() => fileInputRef.current?.click()}>
                                            Replace…
                                        </button>
                                        <button
                                            type="button"
                                            className="btn"
                                            disabled={saving}
                                            onClick={() => updateSlide(selected.uid, { imageId: null, file: null, localUrl: null })}
                                        >
                                            Remove screenshot
                                        </button>
                                        <span className="muted wn-small">or paste a new one with Ctrl+V</span>
                                    </div>
                                </>
                            ) : (
                                <div className="wn-dropzone" tabIndex={0}>
                                    <strong>Paste a screenshot with Ctrl+V</strong>
                                    <span className="muted">or drop an image here</span>
                                    <button type="button" className="btn" disabled={saving} onClick={() => fileInputRef.current?.click()}>
                                        Choose file…
                                    </button>
                                    <span className="muted wn-small">PNG, JPG or WebP · up to 2 MB</span>
                                </div>
                            )}
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept={IMAGE_TYPES.join(',')}
                            hidden
                            onChange={(e) => {
                                attachImage(selected.uid, e.target.files?.[0]);
                                e.target.value = '';
                            }}
                        />
                    </div>

                    <div className="form-row">
                        <span className="wn-field-label">Text</span>
                        <div className="instructions-editor">
                            <Suspense fallback={<p className="muted">Loading editor…</p>}>
                                <SlideTextEditor
                                    key={`${selected.uid}-${editorRound}`}
                                    html={selected.html}
                                    onChange={(html) => updateSlide(selected.uid, { html })}
                                />
                            </Suspense>
                        </div>
                    </div>

                    <div className="wn-admin-foot">
                        <div className="wn-audience">
                            <strong className="wn-small">Visible to:</strong>
                            <label>
                                <input
                                    type="radio"
                                    name="wn-audience"
                                    value="all"
                                    checked={audience === 'all'}
                                    onChange={() => setAudience('all')}
                                    disabled={saving}
                                />
                                All users
                            </label>
                            <label>
                                <input
                                    type="radio"
                                    name="wn-audience"
                                    value="admins"
                                    checked={audience === 'admins'}
                                    onChange={() => setAudience('admins')}
                                    disabled={saving}
                                />
                                Administrators only
                            </label>
                        </div>
                        <div className="wn-admin-buttons">
                            <button type="button" className="btn" onClick={handlePreview} disabled={saving}>
                                Preview
                            </button>
                            <button type="button" className="btn" onClick={handleCancel} disabled={saving || !isDirty}>
                                Cancel
                            </button>
                            <button type="button" className="btn btn--primary" onClick={handlePublish} disabled={saving}>
                                {saving ? 'Publishing…' : 'Save & Publish'}
                            </button>
                        </div>
                    </div>

                    {notice && !isDirty && <div className="alert" role="status">{notice}</div>}
                </div>
            </div>

            {previewOpen && (
                <WhatsNewCarousel slides={previewSlides} onClose={() => setPreviewOpen(false)} />
            )}
        </div>
    );
}
