const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const NOTICE_KINDS = {
    conflict: {
        icon: '!',
        onSquare: true,
        className: 'is-conflict',
        label: () => 'Answer conflict',
        legend: 'Answer conflict: a question and a stop question are both YES',
        legendSquare: 'is-complete',
        aria: 'a question and a stop question are both YES',
    },
    review: {
        icon: '✎',
        onSquare: true,
        className: 'is-review',
        label: (count) => (count > 1 ? `${count} questions modified` : 'Question modified'),
        legend: 'A question was modified: re-check and save the block',
        onQuestion: 'This question was modified: re-check it and save the block',
        questionLabel: 'Question modified',
        legendSquare: 'is-warning',
        aria: 'a modified question needs re-check & re-save',
        explainsYellow: true,
    },
    missing: {
        label: (count) => plural(count, 'MISSING answer'),
        explainsYellow: true,
    },
    'few-examples': {
        label: (count) => `${count} YES with < 2 examples`,
        explainsYellow: true,
    },
    fake: {
        className: 'is-fake',
        label: (count) => plural(count, 'fake example'),
        toggleLabel: 'Fake example',
        explainsYellow: true,
    },
    variation: {
        icon: '≈',
        onSquare: true,
        className: 'is-variation',
        label: () => 'Subject to internal variation',
        toggleLabel: 'Subject to internal variation',
        legend: 'Subject to internal variation: an answer differs from another answer of this language (different speakers)',
        legendSquare: 'is-complete',
        aria: 'subject to internal variation',
    },
    'needs-work': {
        className: 'is-needs-work',
        toggleLabel: 'Needs work',
    },
};

const kindOf = (notice) => NOTICE_KINDS[notice.kind];

export const isBadge = (notice) => !!kindOf(notice)?.onSquare;

export const questionNotices = (notices = [], questionId) =>
    notices.filter((notice) => kindOf(notice)?.onQuestion && (notice.question_ids || []).includes(questionId));

export const BADGE_KINDS = Object.keys(NOTICE_KINDS).filter((kind) => NOTICE_KINDS[kind].onSquare);

export function noticesAriaText(notices = [], separator) {
    return notices
        .map((notice) => kindOf(notice)?.aria)
        .filter(Boolean)
        .map((text) => `${separator}${text}`)
        .join('');
}

export const COLOR_CLASS = { green: 'is-complete', red: 'is-incomplete', yellow: 'is-warning', grey: 'is-empty' };
export const COLOR_TITLE = {
    grey: 'Empty: no answers yet',
    red: 'Red: at least one question (stop questions included) is unanswered or UNSURE',
    yellow: 'Yellow: all questions answered, but with a MISSING answer, a YES with fewer than 2 examples, an example marked as "fake", or a modified question',
    green: 'Green: every question is answered YES or NO',
};
