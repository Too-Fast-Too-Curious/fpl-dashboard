// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { funFacts, type FunFact } from '../lib/funFacts';
import { leagueSample } from '../lib/testdata/leagueSample';
import { FunFacts } from './FunFacts';

afterEach(cleanup);

// Synthetic names only.
const a = { id: 1, team_name: 'Team Alpha', player_name: 'Manager A' };
const b = { id: 2, team_name: 'Team Bravo', player_name: 'Manager B' };

describe('FunFacts', () => {
  it('renders nothing when there are no facts', () => {
    const { container } = render(<FunFacts facts={[]} completedGw={0} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders each fact with label, team, manager, GW and value (Thai default)', () => {
    const facts: FunFact[] = [
      { kind: 'top_score', who: a, value: 112, gw: 5 },
      { kind: 'hits', who: b, value: 24 },
      { kind: 'win_streak', who: a, value: 3, from: 2, to: 4 },
      { kind: 'consistent', who: b, value: 4.26, mean: 55.55, gws: 6 },
      { kind: 'closest_call', above: a, below: b, value: 0, gw: 6 },
    ];
    render(<FunFacts facts={facts} completedGw={6} />);
    expect(screen.getByRole('heading', { name: /สถิติเด็ดประจำฤดูกาล/ }).textContent).toContain('GW1–GW6');
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[0]!.textContent).toBe('แต้มสูงสุดใน GW เดียวTeam AlphaManager A · GW5112pts');
    expect(items[1]!.textContent).toContain('-24');
    expect(items[2]!.textContent).toContain('Manager A · GW2–GW4');
    expect(items[3]!.textContent).toContain('±4.3');
    expect(items[3]!.textContent).toContain('เฉลี่ย 55.6 แต้ม จาก 6 GW');
    expect(items[4]!.textContent).toContain('อันดับ 3 เฉือน Team Bravo ด้วยเกณฑ์ตัดสิน · GW6');
  });

  it('renders the computed facts for the sample league without the live GW', () => {
    const facts = funFacts(leagueSample);
    expect(facts.length).toBeGreaterThan(0);
    render(<FunFacts facts={facts} completedGw={14} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(facts.length);
    expect(screen.queryByText(/GW15/)).toBeNull();
  });
});
