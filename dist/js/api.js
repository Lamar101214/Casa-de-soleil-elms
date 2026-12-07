import { migrate } from './shared/school.js';

import {
  seed,
  DEMO_PASSWORD,
  addDemoAcademics
} from './shared/seed.js';

import {
  demoAccountLinks, project,
  mutate
} from './shared/domain.js';

const DATABASE_KEY = 'casa-soleil-demo-v2';
const SESSION_KEY = 'casa-user-v2';

export class Api {
  mode = 'server';
  userId = null;
  csrf = '';

async init() {
  // Demo mode must be explicitly requested on a local machine.
  const localHost = [
    'localhost',
    '127.0.0.1',
    '[::1]'
  ].includes(window.location.hostname);

  const requestedDemo =
    new URLSearchParams(window.location.search).get('demo') === '1';

  this.mode = localHost && requestedDemo
    ? 'demo'
    : 'server';

  if (this.mode === 'demo') {
    this.userId = sessionStorage.getItem(SESSION_KEY);

    if (!localStorage.getItem(DATABASE_KEY)) {
      localStorage.setItem(
        DATABASE_KEY,
        JSON.stringify(seed())
      );
    }

    try {
      return await this.state();
    } catch (error) {
      if (error.status === 401) return null;
      throw error;
    }
  }

  this.userId = null;
  this.csrf = '';

  try {
    return await this.state();
  } catch (error) {
    if (error.status === 401) return null;

    // Keep the login screen usable, but do not switch to demo mode.
    console.error('School server unavailable:', error.message);
    return null;
  }
}

  read() {
    const stored = localStorage.getItem(DATABASE_KEY);
    const db = stored ? JSON.parse(stored) : seed();

    if (db.schoolVersion !== 2 || !db.academicDemoSeeded) {
      migrate(db);
      addDemoAcademics(db);

      localStorage.setItem(
        DATABASE_KEY,
        JSON.stringify(db)
      );
    }

    return db;
  }

  async request(path, body) {
    let response;

    try {
      response = await fetch(`/api/${path}`, {
        method: body === undefined ? 'GET' : 'POST',

        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': this.csrf
        },

        credentials: 'same-origin',

        body: body === undefined
          ? undefined
          : JSON.stringify(body)
      });
    } catch {
      throw new Error(
        'Connection interrupted. Your save may not have completed. ' +
        'Check your records before trying again.'
      );
    }

    let data;

    try {
      data = await response.json();
    } catch {
      const error = new Error(
        'The server returned an unreadable response. ' +
        'Check your records before retrying.'
      );

      error.status = response.status;
      throw error;
    }

    if (!response.ok) {
      const error = new Error(
        data?.error || 'Request failed.'
      );
      if (Array.isArray(data?.accountLinks)) error.accountLinks = data.accountLinks;

      error.status = response.status;
      throw error;
    }

    return data;
  }

  async accountLinks(id) {
    if (this.mode === 'server') return (await this.request('account-links?id='+encodeURIComponent(id))).links;
    const db = this.read();
    return demoAccountLinks(db, db.users.find(u => u.id === this.userId), id);
  }

  async login(username, password, role, newPassword) {
    if (this.mode === 'server') {
      const response = await this.request('login', {
        username,
        password,
        newPassword,
        role
      });

      this.csrf = response.csrf;
      return response.state;
    }

    const db = this.read();
    const normalizedUsername = String(username ?? '')
      .toLowerCase()
      .trim();

    const user = db.users.find(item =>
      item.username === normalizedUsername &&
      item.role === role &&
      item.active
    );

    if (
      !user ||
      password !== (user.demoPassword || DEMO_PASSWORD)
    ) {
      throw new Error(
        'Incorrect username, password, or role.'
      );
    }

    if (user.mustChangePassword) {
      if (!newPassword) throw Object.assign(new Error('Choose your own password to finish signing in.'), {status:428});
      if (newPassword === password || newPassword.length < 12 || newPassword.length > 256) throw new Error('Choose a different password with 12–256 characters.');
      user.demoPassword = newPassword;
      user.mustChangePassword = false;
      localStorage.setItem(DATABASE_KEY, JSON.stringify(db));
    }
    const state = project(db, user);

    sessionStorage.setItem(SESSION_KEY, user.id);
    this.userId = user.id;

    return state;
  }

  async state() {
    if (this.mode === 'server') {
      const response = await this.request('state');

      this.csrf = response.csrf;
      return response.state;
    }

    if (!this.userId) {
      const error = new Error('Please log in.');
      error.status = 401;
      throw error;
    }

    return project(this.read(), {
      id: this.userId
    });
  }

  async action(action, payload = {}) {
    if (this.mode === 'server') {
      const response = await this.request('action', {
        action,
        payload
      });

      return response.state;
    }

    if (!this.userId) {
      const error = new Error('Please log in.');
      error.status = 401;
      throw error;
    }

    // Each action works on a fresh parsed database.
    // Failed validation is not persisted.
    const db = this.read();

    if (
      action === 'user.save' &&
      (!payload.id || payload.password) &&
      String(payload.password || '').length < 12
    ) {
      throw new Error(
        'Password must have at least 12 characters.'
      );
    }

    const resultId = mutate(
      db,
      { id: this.userId },
      action,
      payload
    );

    if (action === 'user.save' && payload.password) {
      const account = db.users.find(
        item => item.id === resultId
      );

      if (account) {
        account.demoPassword = payload.password;
        account.mustChangePassword = ['parent','student'].includes(account.role) && (payload.temporary === 'on' || payload.temporary === true);
      }
    }

    const state = project(db, {
      id: this.userId
    });

    // Report success only after browser storage succeeds.
    localStorage.setItem(
      DATABASE_KEY,
      JSON.stringify(db)
    );

    return state;
  }

  submitAssignment(payload) {
    return this.action('submission.save', payload);
  }

  saveAssignmentDraft({
    assignmentId,
    text,
    revision = 0
  }) {
    return this.action('student.draft.save', {
      assignmentId,
      text,
      revision
    });
  }

  deleteAssignmentDraft({
    assignmentId,
    revision
  }) {
    return this.action('student.draft.delete', {
      assignmentId,
      revision
    });
  }

  startQuiz(releaseId) {
    return this.action('school.quiz.start', {
      releaseId
    });
  }

  submitQuiz(payload) {
    return this.action('school.quiz.submit', payload);
  }

  async backup() {
    if (this.mode === 'server') {
      return this.request('backup', {});
    }

    const db = this.read();

    const user = db.users.find(item =>
      item.id === this.userId && item.active
    );

    if (user?.role !== 'admin') {
      const error = new Error(
        'Administrator access required.'
      );

      error.status = 403;
      throw error;
    }

    return {
      format: 'casa-school-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: { ...db, attendance: [], audit: db.audit.filter(entry => !entry.action?.startsWith('attendance.')) }
    };
  }

  async logout() {
    if (this.mode === 'server') {
      await this.request('logout', {});
    }

    this.userId = null;
    this.csrf = '';
    sessionStorage.removeItem(SESSION_KEY);
  }
}