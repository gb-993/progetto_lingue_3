export default function ParamBadges({ hasAnswerConflict = false, needsReview = false, hasInternalVariation = false }) {
    if (!hasAnswerConflict && !needsReview && !hasInternalVariation) return null;
    return (
        <span className="param-badges">
            {hasAnswerConflict && (
                <span
                    className="badge-conflict"
                    title="Answer conflict: a question and a stop question are both answered YES"
                >
                    !
                </span>
            )}
            {needsReview && (
                <span
                    className="badge-review"
                    title="A question was modified — re-check and re-save this parameter"
                >
                    ✎
                </span>
            )}
            {hasInternalVariation && (
                <span
                    className="badge-variation"
                    title="Internal variation: an answer differs from another answer of this language (different speakers)"
                >
                    ≈
                </span>
            )}
        </span>
    );
}
