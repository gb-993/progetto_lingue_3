import { useEffect, useRef, useState } from 'react';
import { sanitizeHtml } from '../utils/sanitizeHtml';

function hasRealText(html) {
    if (!html) return false;
    return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length > 0;
}

export default function WhatsNewCarousel({ slides, onClose }) {
    const [index, setIndex] = useState(0);
    const [zoomedUrl, setZoomedUrl] = useState(null);
    const primaryButtonRef = useRef(null);
    const count = slides.length;
    const isLast = index >= count - 1;

    useEffect(() => {
        primaryButtonRef.current?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        const onKeyDown = (event) => {
            if (zoomedUrl) {
                if (event.key === 'Escape') setZoomedUrl(null);
                return;
            }
            if (event.key === 'ArrowRight') setIndex(i => Math.min(count - 1, i + 1));
            if (event.key === 'ArrowLeft') setIndex(i => Math.max(0, i - 1));
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [count, zoomedUrl]);

    const goNext = () => (isLast ? onClose() : setIndex(index + 1));

    return (
        <div className="wn-backdrop" role="presentation" onClick={onClose}>
            <div
                className="wn-modal"
                role="dialog"
                aria-modal="true"
                aria-label="What's New"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="wn-head">
                    <span className="wn-eyebrow">What&apos;s New</span>
                    {count > 1 && <span className="wn-count">{index + 1} of {count}</span>}
                </div>

                <div className="wn-viewport">
                    <div className="wn-track" style={{ transform: `translateX(-${index * 100}%)` }}>
                        {slides.map((slide, k) => (
                            <section
                                key={slide.key}
                                className={slide.hasImage ? 'wn-slide' : 'wn-slide wn-slide--text'}
                                aria-roledescription="slide"
                                aria-label={`${k + 1} of ${count}`}
                                inert={k !== index}
                            >
                                {slide.hasImage && (
                                    <button
                                        type="button"
                                        className="wn-shot"
                                        aria-label="Enlarge screenshot"
                                        disabled={!slide.imageUrl}
                                        onClick={() => setZoomedUrl(slide.imageUrl)}
                                    >
                                        {slide.imageUrl && <img src={slide.imageUrl} alt="" />}
                                        <span className="wn-zoom-hint">Click to enlarge</span>
                                    </button>
                                )}
                                {slide.title && <h2 className="wn-title">{slide.title}</h2>}
                                {hasRealText(slide.html) && (
                                    <div
                                        className="instructions-view wn-body"
                                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(slide.html) }}
                                    />
                                )}
                            </section>
                        ))}
                    </div>
                </div>

                <div className="wn-foot">
                    <div className="wn-dots">
                        {count > 1 && slides.map((slide, k) => (
                            <button
                                key={slide.key}
                                type="button"
                                className="wn-dot"
                                aria-label={`Go to slide ${k + 1}`}
                                aria-current={k === index ? 'true' : undefined}
                                onClick={() => setIndex(k)}
                            >
                                <span />
                            </button>
                        ))}
                    </div>
                    <div className="wn-actions">
                        {count > 1 && (
                            <button
                                type="button"
                                className={index === 0 ? 'btn wn-invisible' : 'btn'}
                                onClick={() => setIndex(Math.max(0, index - 1))}
                            >
                                Back
                            </button>
                        )}
                        <button ref={primaryButtonRef} type="button" className="btn btn--primary" onClick={goNext}>
                            {isLast ? 'Got it' : 'Next'}
                        </button>
                    </div>
                </div>
            </div>

            {zoomedUrl && (
                <div
                    className="wn-lightbox"
                    role="presentation"
                    onClick={(event) => { event.stopPropagation(); setZoomedUrl(null); }}
                >
                    <img src={zoomedUrl} alt="" />
                    <span className="wn-lightbox-hint">Click anywhere or press Esc to close</span>
                </div>
            )}
        </div>
    );
}
