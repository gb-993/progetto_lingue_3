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
        onQuestion: 'This stop question and another question are both YES',
        questionLabel: 'Answer conflict',
    },
    incomplete: {
        className: 'is-unfinished',
        onQuestion: 'No answer or UNSURE: the parameter stays red until it is answered',
        questionLabel: 'Not answered',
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
        className: 'is-missing',
        label: (count) => plural(count, 'MISSING answer'),
        onQuestion: 'Answered MISSING: the parameter stays yellow',
        questionLabel: 'MISSING answer',
        explainsYellow: true,
    },
    'few-examples': {
        className: 'is-few-examples',
        label: (count) => `${count} YES with < 2 examples`,
        onQuestion: 'YES with fewer than 2 examples: add another example and save the block',
        questionLabel: 'Fewer than 2 examples',
        explainsYellow: true,
    },
    fake: {
        className: 'is-fake',
        label: (count) => plural(count, 'fake example'),
        toggleLabel: 'Fake example',
        onQuestion: 'An example of this answer is marked as fake',
        questionLabel: 'Fake example',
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
        onQuestion: 'This answer differs from another answer of this language (different speakers)',
        questionLabel: 'Subject to internal variation',
    },
    'needs-work': {
        className: 'is-needs-work',
        toggleLabel: 'Needs work',
    },
};

const kindOf = (notice) => NOTICE_KINDS[notice.kind];

export const isBadge = (notice) => !!kindOf(notice)?.onSquare;

const PRIORITY = Object.keys(NOTICE_KINDS);

export const blockNotices = (cell) => {
    const notices = cell?.notices || [];
    const unfinishedIds = cell?.color === 'red' ? cell?.targets?.unfinished_ids || [] : [];
    return unfinishedIds.length ? [...notices, { kind: 'incomplete', question_ids: unfinishedIds }] : notices;
};

export const questionNotices = (notices = [], questionId) =>
    notices
        .filter((notice) => kindOf(notice)?.onQuestion && (notice.question_ids || []).includes(questionId))
        .sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind))
        .slice(0, 1);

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
