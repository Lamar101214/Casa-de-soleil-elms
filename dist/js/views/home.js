import { img } from '../components/ui.js';

export function home() {
  return `
    <div class="landing">
      <header class="landing-header">
        ${img('2:3', 'imgLogoSmall', 'landing-logo', 'Casa De Soleil crest')}
        <h1>Casa De Soleil Child Development Center</h1>
        <nav aria-label="School information">
          <button data-action="contact">Contact us</button>
          <button data-action="faq">FAQ</button>
          <button class="landing-login" data-action="login-choice">
            ${img('2:3', 'imgRectangle2')}<span>Log in</span>
          </button>
        </nav>
      </header>
      <main id="main">
        ${img('2:3', 'imgBanner1', 'hero-banner', 'New ways to learn for Soleilians!')}
        <section class="features">
          ${img('2:3', 'imgKidsBanner', 'kids-background')}
          <article>
            <h2>Flexible Study<br>Guides</h2>
            <div class="feature-image">${img('2:3', 'imgBookLogo', 'book')}</div>
            <p>Learners can replay video guides, check previous topics, or prepare early for upcoming material on any device.</p>
          </article>
          <article>
            <h2>Engaging Tasks &amp;<br>Tests</h2>
            <div class="feature-image">${img('2:3', 'imgHpageLogo2', 'tasks')}</div>
            <p>Check understanding instantly using dynamic polls, quick checks, discussions, and class exercises.</p>
          </article>
          <article>
            <h2>Automated<br>Roll Call</h2>
            <div class="feature-image">${img('2:3', 'imgHpageLogo3', 'roll')}</div>
            <p>Log daily presence effortlessly, whether learners join on schedule, show up late, or complete tasks offline.</p>
          </article>
        </section>
      </main>
    </div>
  `;
}