import { COLOR_CLASS } from '../../components/notices';

export default function WhereBox({ color, label, title, questionId }) {
    return (
        <span className="where-box" title={`${title}${questionId ? `
Question ${questionId}` : ''}`}>
            <span className="where-box__param">
                <span className={`sq ${COLOR_CLASS[color] || 'is-empty'}`} />
                <span className="where-box__text">{label}</span>
            </span>
            <span className="where-box__text">{questionId}</span>
        </span>
    );
}
