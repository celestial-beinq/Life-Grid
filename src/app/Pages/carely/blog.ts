import { Component, computed, inject, signal } from '@angular/core';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { BlogArticle, CarelyHubService } from '../../core/services/carely-hub.service';

@Component({
  selector: 'app-carely-blog',
  imports: [Header, FooterComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap head-sec">
        <span class="carely-pill">Health Blog</span>
        <h1>Better Health Starts With Better Knowledge</h1>
        <p class="sub">
          Stay informed with trusted health articles, childhood vaccination guides, medication routines, and wellness tips written by specialists.
        </p>

        <div class="seg" role="group" aria-label="Filter articles">
          @for (c of categories; track c) {
            <button type="button" [attr.aria-pressed]="category() === c" (click)="category.set(c)">{{ c }}</button>
          }
        </div>
      </section>

      <section class="wrap grid-sec">
        <div class="blog-grid">
          @for (post of filtered(); track post.id) {
            <article class="blog-card" (click)="activePost.set(post)" tabindex="0" (keydown.enter)="activePost.set(post)">
              <div class="bc-top">
                <div class="bc-head">
                  <h2>{{ post.title }}</h2>
                  <span class="bc-arrow" aria-hidden="true"><i class="bi bi-arrow-up-right"></i></span>
                </div>
                <p>{{ post.excerpt }}</p>
                <div class="bc-author">
                  <img [src]="post.authorAvatar" [alt]="post.author" />
                  <span>{{ post.author }} · {{ post.readTime }}</span>
                </div>
              </div>
              <div class="bc-img">
                <img [src]="post.image" [alt]="post.title" />
              </div>
            </article>
          }
        </div>
      </section>
    </main>

    @if (activePost(); as p) {
      <div class="lg-scrim" (click)="activePost.set(null)">
        <article class="lg-dialog article-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="am-head">
            <span class="carely-pill">{{ p.category }}</span>
            <button type="button" class="btn btn-icon btn-ghost" aria-label="Close" (click)="activePost.set(null)">
              <i class="bi bi-x-lg" aria-hidden="true"></i>
            </button>
          </div>
          <h2>{{ p.title }}</h2>
          <div class="am-byline">
            <img [src]="p.authorAvatar" [alt]="p.author" />
            <div>
              <strong>{{ p.author }}</strong>
              <span>{{ p.authorRole }} · {{ p.publishedAt }} · {{ p.readTime }}</span>
            </div>
          </div>
          <img [src]="p.image" [alt]="p.title" class="am-cover" />
          <div class="am-takeaways">
            <strong>Key Takeaways</strong>
            <ul>
              @for (item of p.keyTakeaways; track item) {
                <li>{{ item }}</li>
              }
            </ul>
          </div>
          <div class="am-body">
            @for (para of p.paragraphs; track para) {
              <p>{{ para }}</p>
            }
          </div>
          <div class="am-foot">
            <button type="button" class="pill pill-dark" (click)="activePost.set(null)">Done Reading</button>
          </div>
        </article>
      </div>
    }

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: #ffffff; }
    .head-sec {
      text-align: center; padding: 3.5rem 1.5rem 2.5rem;
      display: flex; flex-direction: column; align-items: center;
    }
    .head-sec h1 { font-size: clamp(2rem, 4.2vw, 3.1rem); margin: 1.1rem 0 0.65rem; max-width: 22ch; }
    .sub { color: var(--ink-2); max-width: 38rem; margin: 0 0 1.75rem; font-size: 1.05rem; }

    .grid-sec { padding-bottom: 4rem; }
    .blog-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.5rem; }
    .blog-card {
      background: var(--surface-ink);
      color: #ffffff;
      border-radius: 24px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      cursor: pointer;
      transition: transform 180ms ease, box-shadow 180ms ease;
    }
    .blog-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-card); }
    .bc-top { padding: 1.75rem 1.75rem 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; }
    .bc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
    .bc-head h2 { color: #ffffff; font-size: 1.35rem; margin: 0; line-height: 1.25; }
    .bc-arrow {
      width: 36px; height: 36px; border-radius: 50%; background: rgba(255, 255, 255, 0.1);
      display: grid; place-items: center; color: #ffffff; flex: none;
    }
    .bc-top p { color: var(--ink-on-dark-2); font-size: 0.92rem; margin: 0; line-height: 1.55; }
    .bc-author { display: flex; align-items: center; gap: 0.6rem; font-size: 0.82rem; color: #e4e4e7; margin-top: 0.35rem; }
    .bc-author img { width: 28px; height: 28px; border-radius: 50%; object-fit: cover; object-position: top; }
    .bc-img { height: 220px; margin: 0 1.125rem 1.125rem; border-radius: 18px; overflow: hidden; background: #27272a; }
    .bc-img img { width: 100%; height: 100%; object-fit: cover; display: block; }

    .article-modal { max-width: 680px; max-height: 88dvh; overflow-y: auto; padding: 1.75rem; }
    .am-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
    .article-modal h2 { font-size: 1.65rem; margin: 0 0 1rem; }
    .am-byline { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1.25rem; }
    .am-byline img { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; object-position: top; }
    .am-byline strong { display: block; font-size: 0.92rem; }
    .am-byline span { font-size: 0.8rem; color: var(--ink-3); }
    .am-cover { width: 100%; height: 220px; object-fit: cover; border-radius: 18px; margin-bottom: 1.25rem; }
    .am-takeaways { background: var(--lavender); border-radius: 18px; padding: 1rem 1.25rem; margin-bottom: 1.25rem; }
    .am-takeaways ul { margin: 0.5rem 0 0; padding-left: 1.2rem; display: grid; gap: 0.35rem; font-size: 0.92rem; }
    .am-body p { color: var(--ink-2); line-height: 1.7; font-size: 0.98rem; margin-bottom: 1rem; }
    .am-foot { display: flex; justify-content: flex-end; padding-top: 0.5rem; }

    @media (max-width: 767.98px) { .blog-grid { grid-template-columns: 1fr; } }
    @media (max-width: 575.98px) { .wrap { padding: 0 1rem; } }
  `,
})
export class CarelyBlogPage {
  private readonly hub = inject(CarelyHubService);

  protected readonly categories = ['All', 'Vaccination', 'Immunity', 'Medication', 'Records'];
  protected readonly category = signal('All');
  protected readonly activePost = signal<BlogArticle | null>(null);

  protected readonly filtered = computed(() => {
    const c = this.category();
    return c === 'All' ? this.hub.blogPosts : this.hub.blogPosts.filter((p) => p.category === c);
  });
}
