import { useEffect, useRef, useState } from 'react';
import { sanitizeHtml, hasRealText } from '../utils/sanitizeHtml';

export default function WhatsNewCarousel({ slides, onClose }) {
    const [index, setIndex] = useState(0);
    const nextButtonRef = useRef(null);
    const gotItButtonRef = useRef(null);
    const count = slides.length;
    const isLast = index >= count - 1;

    useEffect(() => {
        const target = isLast ? gotItButtonRef.current : nextButtonRef.current;
        target?.focus({ preventScroll: true });
    }, [isLast]);

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === 'ArrowRight') setIndex(i => Math.min(count - 1, i + 1));
            if (event.key === 'ArrowLeft') setIndex(i => Math.max(0, i - 1));
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [count]);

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
                                {slide.title && <h2 className="wn-title">{slide.title}</h2>}
                                {slide.hasImage && (
                                    <div className="wn-shot">
                                        {slide.imageUrl && <img src={slide.imageUrl} alt="" />}
                                    </div>
                                )}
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
                    {count > 1 && (
                        <div className="wn-foot-row">
                            <div className="wn-dots">
                                {slides.map((slide, k) => (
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
                                <button
                                    type="button"
                                    className={index === 0 ? 'btn wn-invisible' : 'btn'}
                                    onClick={() => setIndex(Math.max(0, index - 1))}
                                >
                                    Back
                                </button>
                                <button
                                    ref={nextButtonRef}
                                    type="button"
                                    className={isLast ? 'btn btn--primary wn-invisible' : 'btn btn--primary'}
                                    onClick={() => setIndex(Math.min(count - 1, index + 1))}
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                    <div className="wn-foot-row wn-foot-row--end">
                        <button
                            ref={gotItButtonRef}
                            type="button"
                            className={isLast ? 'btn btn--primary' : 'btn'}
                            onClick={onClose}
                        >
                            Got it
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
