import test from 'node:test';
import assert from 'node:assert/strict';
import { planFor, buildMealView, fitAroundCalls, foodClock } from '../api/_meals.js';

const week = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
test('rotation matches the plan totals (Sun..Sat)', () => {
  const tot = week.map((d) => planFor(d).reduce((a, s) => a + s.cal, 0));
  assert.deepEqual(tot, [3440, 3400, 3350, 3530, 3490, 3560, 3360]);
  assert.equal(planFor('2026-12-31')[1].label, 'THU 2');
  assert.deepEqual(planFor('2026-12-31')[1].sides, ['Grapes']);
});
test('a meal Brock logged by name counts as done, never offered twice', () => {
  const day = { calories: 620, protein: 37, foods: [{ name: 'Everytable Chorizo Sunrise Scramble', calories: 620, protein: 37, at: '2026-12-19T20:10:00Z' }] };
  const v = buildMealView({ date: '2026-12-19', day, targets: {}, nowMs: Date.parse('2026-12-19T22:00:00Z') });
  assert.equal(v.slots[0].state, 'eaten');
  assert.equal(v.next.label, 'SAT 2');
});
test('tagged slot entries mark that slot eaten', () => {
  const day = { foods: [{ name: 'Chili Crisp Noodles', slot: 'SAT 2', calories: 740, protein: 38, at: '2026-12-19T23:00:00Z' }] };
  const v = buildMealView({ date: '2026-12-19', day, targets: {}, nowMs: Date.parse('2026-12-19T23:05:00Z') });
  assert.equal(v.slots[1].state, 'eaten');
  assert.equal(v.next.label, 'SAT 1');
});
test('back-to-back calls push the meal after both', () => {
  const now = Date.parse('2026-12-19T23:00:00Z');
  const r = fitAroundCalls(now, now, [{ title: 'A', start_iso: '2026-12-19T23:15:00Z', end_iso: '2026-12-20T00:00:00Z' }, { title: 'B', start_iso: '2026-12-20T00:00:00Z', end_iso: '2026-12-20T00:30:00Z' }]);
  assert.equal(new Date(r.at).toISOString(), '2026-12-20T00:30:00.000Z');
});
test('1:30 AM still belongs to the day before', () => {
  assert.equal(foodClock(Date.parse('2026-12-20T09:30:00Z')).date, '2026-12-19');
});
test('long blocks and meal events are not calls', () => {
  const now = Date.parse('2026-12-19T09:12:00Z');
  const r = fitAroundCalls(now, now, [{ title: 'No calls before 1 PM PT (blocked)', start_iso: '2026-12-19T08:00:00Z', end_iso: '2026-12-19T18:00:00Z' }, { title: 'food', start_iso: '2026-12-19T09:00:00Z', end_iso: '2026-12-19T09:45:00Z' }]);
  assert.equal(r.at, now);
});
