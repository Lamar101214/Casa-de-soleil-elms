import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../dist/js/shared/seed.js';
import { project } from '../dist/js/shared/domain.js';
import {
  overview,
  directory,
  reports,
  settings,
  csv,
} from '../dist/js/views/overview.js';
import { menus, shell } from '../dist/js/components/ui.js';

for (const role of ['admin', 'teacher', 'student', 'parent']) {
  test(`${role} has a working role-specific dashboard and navigation`, () => {
    const db = seed();
    const d = project(
      db,
      db.users.find((u) => u.role === role)
    );
    const ctx = { data: d, api: { mode: 'demo' }, route: 'dashboard', month: new Date() };
    const html = shell(ctx, overview(ctx));

    assert.match(html, /<main/);
    assert.ok(!html.includes('undefined'));
    assert.equal(menus[role][0][0], 'dashboard');

    if (role === 'parent') {
      assert.match(html, /Uchinaga/);
      assert.ok(!html.includes('Minjeong'));
    }

    if (role === 'student') {
      assert.ok(
        !menus[role].some((m) => ['settings', 'users', 'reports'].includes(m[0]))
      );
    }
  });
}

test('directory filters data and escapes account names', () => {
  const db = seed();
  db.users[2].name = '<img onerror=alert(1)>';
  const ctx = {
    data: project(db, db.users[0]),
    route: 'students',
    directorySearch: 'onerror',
    api: { mode: 'demo' },
  };
  const html = directory(ctx);

  assert.match(html, /&lt;img/);
  assert.ok(!html.includes('<img onerror'));
  assert.match(html, /1 accounts/);
});

test('CSV preserves quoted fields and neutralizes spreadsheet formulas', () => {
  const result = csv([
    ['Name', 'Comment'],
    ['=HYPERLINK("x")', 'line1\nline2'],
  ]);

  assert.ok(result.includes('"\'=HYPERLINK(""x"")"'));
  assert.ok(result.includes('"line1\nline2"'));
});
test('admin navigation groups contain every route once and highlight the current page', () => {
  const db = seed();
  const data = project(db, db.users.find(u => u.role === 'admin'));
  const html = shell({data, route:'classes', api:{mode:'demo'}}, '');
  const nav = html.split('<nav aria-label="Main navigation">')[1].split('</nav>')[0];
  assert.equal((nav.match(/class="admin-nav-group"/g) || []).length, 5);
  assert.deepEqual([...nav.matchAll(/href="#([^"]+)"/g)].map(m => m[1]), [
    'dashboard','setup','enrollment','classes','curriculum','releases','students','teachers','users',
    'announcements','calendar','messages','moderation','reports','audit','settings'
  ]);
  assert.match(nav, /href="#classes" aria-current="page"/);
});
