import { img } from '../components/ui.js';

export function home() {
  return `
    <div class="portal-cover">
      <header class="portal-masthead">
        <div class="portal-identity">
          ${img('2:3', 'imgLogoSmall', 'portal-crest', '')}
          <span>Casa De Soleil<span class="portal-school-type">Child Development Center</span></span>
        </div>
        <button type="button" class="btn primary" data-action="login-choice">Log in</button>
      </header>
      <main id="main" class="portal-title-page">
        <h1>new ways to learn <em>for solelians</em></h1>
      </main>
    </div>
  `;
}
