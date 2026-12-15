import { Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api';
import { CourseContext } from '../../core/course-context';

// Le sélecteur du cours courant, en haut des pages « Ma maîtrise », « Mon parcours »,
// « Carte des chapitres » et « Ma classe ».
//   mode 'study' : les cours où je suis inscrit (ou que j'enseigne) ;
//   mode 'teach' : les cours que je peux modifier.
// Si aucun cours n'est choisi (ou si le choix n'est plus valable), le premier est pris.
//
// Sur téléphone, le sélecteur ne dépasse jamais l'écran : il prend au plus la largeur disponible
// (min-width: 0 permet à un élément flex de rétrécir) et le nom du cours est coupé proprement.
@Component({
  selector: 'app-course-switcher',
  imports: [RouterLink],
  styles: `
    :host {
      display: block;
      min-width: 0;
      max-width: 100%;
    }
    .course-switcher {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      min-width: 0;
    }
    .course-switcher__label {
      flex: none;
      font-size: 0.8rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
    }
    select {
      flex: 1 1 auto;
      min-width: 0;
      max-width: 22rem;
      text-overflow: ellipsis;
    }
    a {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
  template: `
    @if (options().length > 1) {
      <label class="course-switcher">
        <span class="course-switcher__label">Cours</span>
        <select
          [value]="context.courseId() ?? ''"
          (change)="context.select($any($event.target).value)"
        >
          @for (c of options(); track c.id) {
            <option [value]="c.id">{{ c.code }} · {{ c.title }}</option>
          }
        </select>
      </label>
    } @else if (options().length === 1) {
      <p class="course-switcher">
        <span class="course-switcher__label">Cours</span>
        <a [routerLink]="['/courses', options()[0].id]"
          >{{ options()[0].code }} · {{ options()[0].title }}</a
        >
      </p>
    }
  `,
})
export class CourseSwitcher {
  private readonly api = inject(ApiService);
  readonly context = inject(CourseContext);
  readonly mode = input<'study' | 'teach'>('study');

  private readonly catalogue = rxResource({ stream: () => this.api.courses() });
  readonly loaded = computed(() => this.catalogue.hasValue() || !!this.catalogue.error());
  readonly options = computed(() => {
    const all = this.catalogue.hasValue() ? this.catalogue.value().courses : [];
    return this.mode() === 'teach'
      ? all.filter((c) => c.canEdit)
      : all.filter((c) => c.enrolled || c.canEdit);
  });

  constructor() {
    effect(() => {
      if (!this.catalogue.hasValue()) return;
      const ids = this.options().map((c) => c.id);
      const current = this.context.courseId();
      if (ids.length && (!current || !ids.includes(current))) this.context.select(ids[0]);
      if (!ids.length && current) this.context.clear();
    });
  }
}
