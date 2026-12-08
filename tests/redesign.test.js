import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from './fixtures/seed.js';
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
    const ctx = { data: d, route: 'dashboard', month: new Date() };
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

test('teacher overview timetable shows only own current sections in clock order', () => {
  const db = seed();
  const d = project(db, db.users.find(u => u.role === 'teacher'));
  const section = d.classes.find(c => c.yearId === d.schoolYears.find(y => y.active).id);
  const base = {teacherId:d.user.id, sectionId:section.id, subjectId:d.gradeSubjects[0].id, days:[1,6]};
  d.teachingAssignments = [
    {...base,time:'13:00–14:00',room:'Afternoon'},
    {...base,time:'9:00 am to 10:00 am',room:'Morning'},
    {...base,teacherId:'other',time:'11:00–12:00',room:'Other teacher'},
    {...base,sectionId:'past',time:'12:00–13:00',room:'Past section'}
  ];
  const html = overview({data:d,month:new Date()}).split('My weekly timetable')[1].split('</section>')[0];
  assert.match(html, /Saturday/);
  assert.ok(html.indexOf('9:00 AM') >= 0 && html.indexOf('9:00 AM') < html.indexOf('1:00 PM'));
  assert.match(html, /Room Morning/);
  assert.doesNotMatch(html, /Other teacher|Past section/);
});
