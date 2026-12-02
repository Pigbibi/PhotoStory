import test from 'node:test';
import assert from 'node:assert/strict';
import { currentDraft, showOutage } from '../src/view-state.mjs';

test('the default draft is the first one in the current view', () => {
  const pending = [{ id: 'b' }, { id: 'c' }];
  assert.equal(currentDraft(pending, 'a').id, 'b');
  assert.equal(currentDraft(pending, undefined).id, 'b');
  assert.equal(currentDraft(pending, 'c').id, 'c');
  assert.equal(currentDraft([], 'a'), undefined);
});

test('the outage page appears only when no draft can be shown', () => {
  const failed = { loadFailed: true, demo: false, drafts: [], view: 'review' };
  assert.equal(showOutage(failed), true);
  assert.equal(showOutage({ ...failed, loadFailed: false }), false);
  assert.equal(showOutage({ ...failed, demo: true }), false);
  assert.equal(showOutage({ ...failed, drafts: [{ id: 'a' }] }), false);
  assert.equal(showOutage({ ...failed, view: 'settings' }), false);
});
