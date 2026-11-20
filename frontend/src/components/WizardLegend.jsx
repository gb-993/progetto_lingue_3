import LegendPopover, { LegendGroup, LegendItem } from './LegendPopover';
import ParamBadges from './ParamBadges';
import { NOTICE_KINDS, BADGE_KINDS, COLOR_CLASS, COLOR_TITLE } from './notices';

function SampleSquare({ stateClass, badgeKind }) {
    return (
        <span className={`param-btn ${stateClass}`} style={{ cursor: 'default', margin: '0.35rem 0.4rem 0.1rem 0' }}>
            ABC
            {badgeKind && <ParamBadges notices={[{ kind: badgeKind }]} />}
        </span>
    );
}

export default function WizardLegend() {
    return (
        <LegendPopover width="min(27rem, 88vw)">
            <div className="param-nav" style={{ display: 'contents' }}>
                <LegendGroup title="Colors" />
                {Object.entries(COLOR_TITLE).map(([color, title]) => (
                    <LegendItem key={color} symbol={<SampleSquare stateClass={COLOR_CLASS[color]} />}>{title}</LegendItem>
                ))}

                <LegendGroup title="Badges" />
                {BADGE_KINDS.map((kind) => (
                    <LegendItem key={kind} symbol={<SampleSquare stateClass={NOTICE_KINDS[kind].legendSquare} badgeKind={kind} />}>
                        {NOTICE_KINDS[kind].legend}
                    </LegendItem>
                ))}
            </div>
        </LegendPopover>
    );
}
