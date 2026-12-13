import { useMemo, useState } from 'react';
import { coffeeCalendar, gapToLeader, tablePositions, takeawayFor, takeaways, type ChartView } from '../lib/charts';
import { completedGw, type LeagueData } from '../lib/league';
import type { Supporters } from '../lib/supporters';
import { useMyTeam } from '../lib/useMyTeam';
import { CoffeeCalendar } from './CoffeeCalendar';
import { LineChart } from './LineChart';
import { MyTeamBar } from './MyTeamBar';
import { TabList, type TabItem } from './Tabs';

const VIEWS: TabItem<ChartView>[] = [
  { id: 'calendar', label: 'ปฏิทินกาแฟ' },
  { id: 'position', label: 'อันดับ' },
  { id: 'gap', label: 'ห่างจ่าฝูง' },
];

interface Props {
  data: LeagueData;
  supporters: Supporters;
  view: ChartView;
  onView: (v: ChartView) => void;
}

/**
 * Chart tab: three SVG/table views (coffee calendar, table position, gap to leader) with a
 * "my team" highlight (localStorage) and an optional compare team (this visit only).
 */
export function ChartPanel({ data, supporters, view, onView }: Props) {
  const { pref, choose, dismiss } = useMyTeam();
  const [changing, setChanging] = useState(false);
  const [focus, setFocus] = useState<number | null>(null); // highlight when no team is chosen
  const [compare, setCompare] = useState<number | null>(null);

  const ids = useMemo(() => new Set(data.managers.map((m) => m.id)), [data]);
  const myId = pref.kind === 'team' && ids.has(pref.id) ? pref.id : null;
  const selected = myId ?? (focus !== null && ids.has(focus) ? focus : null);
  const cmp = compare !== null && compare !== selected && ids.has(compare) ? compare : null;

  const calendar = useMemo(() => coffeeCalendar(data), [data]);
  const positions = useMemo(() => tablePositions(data), [data]);
  const gaps = useMemo(() => gapToLeader(data), [data]);
  const sentences = useMemo(() => takeaways(data, selected, cmp), [data, selected, cmp]);
  const takeaway = takeawayFor(sentences, view);
  const done = completedGw(data);
  const liveGw = data.max_gw > done ? data.max_gw : null;

  /** Tap on a line, end label or column header. */
  function pick(id: number) {
    if (selected === null) setFocus(id);
    else if (id === selected) {
      if (cmp !== null) setCompare(null);
      else if (myId === null) setFocus(null);
    } else setCompare((c) => (c === id ? null : id));
  }

  const showPrompt = pref.kind === 'unset' || changing;
  const common = { managers: data.managers, supporters, selected, compare: cmp, onPick: pick };

  return (
    <section className="card chart-card" aria-labelledby="chart-heading">
      <h2 id="chart-heading" className="panel-title">
        กราฟ <span className="card-sub num">GW1–GW{data.max_gw}</span>
      </h2>
      <MyTeamBar
        managers={data.managers}
        supporters={supporters}
        prompt={showPrompt}
        myId={myId}
        compare={cmp}
        canCancel={changing}
        onChoose={(id) => {
          choose(id);
          setChanging(false);
          setFocus(null);
          if (compare === id) setCompare(null);
        }}
        onClose={() => {
          if (changing) setChanging(false);
          else dismiss();
        }}
        onChange={() => setChanging(true)}
        onClearCompare={() => setCompare(null)}
      />
      <TabList items={VIEWS} value={view} onChange={onView} label="ชนิดกราฟ" idPrefix="chart-" className="subtabs" />
      <div role="tabpanel" id={`chart-panel-${view}`} aria-labelledby={`chart-tab-${view}`}>
        {takeaway && <p className="takeaway">{takeaway.text}</p>}
        {view === 'calendar' && <CoffeeCalendar calendar={calendar} {...common} />}
        {view === 'position' && (
          <LineChart kind="position" series={positions} maxGw={data.max_gw} liveGw={liveGw} {...common} />
        )}
        {view === 'gap' && <LineChart kind="gap" series={gaps} maxGw={data.max_gw} liveGw={liveGw} {...common} />}
      </div>
    </section>
  );
}
