import { img } from '../components/ui.js';

export function home() {
  return `
    <div class="landing">
      <header class="landing-header">
        ${img('2:3', 'imgLogoSmall', 'landing-logo', 'Casa De Soleil crest')}
        <h1>Casa De Soleil Child Development Center</h1>
        <nav aria-label="School information">
          <button data-action="about-elms">About eLMS</button>
          <button data-action="contact">Contact us</button>
          <button data-action="faq">FAQ</button>
          <button class="landing-login" data-action="login-choice">
            ${img('2:3', 'imgRectangle2')}<span>Log in</span>
          </button>
        </nav>
      </header>
      <main id="main">
        ${img('2:3', 'imgBanner1', 'hero-banner', 'New ways to learn for Soleilians!')}
        <section class="portal-welcome" id="about-elms">
          <h2>Casa De Soleil Learning Portal</h2>
          <p>Students can open lessons and submit activities. Teachers manage classwork and feedback, and families can follow their child’s progress.</p>
          <button type="button" class="btn primary" data-action="login-choice">Access Learning Portal</button>
        </section>
        <section class="features">
          ${img('2:3', 'imgKidsBanner', 'kids-background')}
          <article>
            <h2>Flexible Study <br>Guides</h2>
            <div class="feature-image">${img('2:3', 'imgBookLogo', 'book')}</div>
            <p>Read lessons by subject and quarter and mark the ones you have completed.</p>
          </article>
          <article>
            <h2>Engaging Tasks &amp;<br>Tests</h2>
            <div class="feature-image">${img('2:3', 'imgHpageLogo2', 'tasks')}</div>
            <p>Open activities, complete quizzes, and review feedback from your teacher.</p>
          </article>
          <article>
            <h2>Class <br>Attendance</h2>
            <div class="feature-image">${img('2:3', 'imgHpageLogo3', 'roll')}</div>
            <p>Teachers record daily attendance for their assigned classes.</p>
          </article>
        </section>
      </main>
    </div>
  `;
}