import test from 'node:test';
import assert from 'node:assert/strict';
import { Api } from '../dist/js/api.js';

test('all four login roles use the API even on localhost with the former demo URL', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    if (url === '/api/state') return Response.json({error:'Signed out'}, {status:401});
    assert.equal(url, '/api/login');
    const {role} = JSON.parse(options.body);
    return Response.json({csrf:'test-token', state:{user:{role}}});
  });
  globalThis.window = {location:new URL('http://localhost/?demo=1')};
  try {
    const api = new Api();
    assert.equal(await api.init(), null);
    for (const role of ['admin','teacher','student','parent']) {
      const state = await api.login('fixture', 'fixture', role);
      assert.equal(state.user.role, role);
      assert.equal(api.csrf, 'test-token');
    }
  } finally {
    delete globalThis.window;
  }
});
