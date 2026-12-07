export class Api {
  csrf = '';

  async init() {
    this.csrf = '';
    try {
      return await this.state();
    } catch (error) {
      if (error.status !== 401) console.error('School server unavailable:', error.message);
      return null;
    }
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
    const response = await this.request('account-links?id=' + encodeURIComponent(id));
    return response.links;
  }

  async login(username, password, role, newPassword) {
    const response = await this.request('login', { username, password, role, newPassword });
    this.csrf = response.csrf;
    return response.state;
  }

  async state() {
    const response = await this.request('state');
    this.csrf = response.csrf;
    return response.state;
  }

  async action(action, payload = {}) {
    const response = await this.request('action', { action, payload });
    return response.state;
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

  backup() {
    return this.request('backup', {});
  }

  async logout() {
    await this.request('logout', {});
    this.csrf = '';
  }
}
