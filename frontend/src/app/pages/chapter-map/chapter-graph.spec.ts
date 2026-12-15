// Tests de la carte des chapitres au clavier (roving tabindex, flèches, Entrée).
import { TestBed } from '@angular/core/testing';
import { ChapterMastery } from '../../core/models';
import { ChapterGraph } from './chapter-graph';

const chapter = (id: string, prerequisites: string[], level: number | null): ChapterMastery => ({
  id,
  title: id,
  short: id,
  summary: '',
  prerequisites,
  level,
  status: level === null ? 'not-assessed' : level >= 70 ? 'mastered' : 'weak',
});

describe('ChapterGraph', () => {
  function setup() {
    const fixture = TestBed.createComponent(ChapterGraph);
    // Positions réelles : signals en haut, sampling et modulation sur la rangée en dessous.
    fixture.componentRef.setInput('chapters', [
      chapter('signals', [], 90),
      chapter('sampling', ['signals'], 20),
      chapter('modulation', ['signals'], null),
    ]);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const node = (id: string) => el.querySelector(`.node[data-id="${id}"]`) as SVGGElement;
    const press = (id: string, key: string) => {
      node(id).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };
    return { fixture, el, node, press };
  }

  it('un seul chapitre est atteignable par Tab, et il annonce son niveau et ses prérequis', () => {
    const { el, node } = setup();
    expect(el.querySelectorAll('.node[tabindex="0"]').length).toBe(1);
    expect(node('signals').getAttribute('tabindex')).toBe('0');
    expect(node('sampling').getAttribute('aria-label')).toBe(
      'sampling : 20 %, faible. À voir avant : signals.',
    );
    expect(el.querySelector('svg')?.getAttribute('role')).toBe('group'); // plus de role="img"
  });

  it('les flèches déplacent le chapitre actif, Entrée le sélectionne', () => {
    const { fixture, node, press } = setup();
    let selected = '';
    fixture.componentInstance.selectedChange.subscribe((id) => (selected = id));

    press('signals', 'ArrowDown');
    expect(fixture.componentInstance.activeId()).toBe('sampling');
    press('sampling', 'ArrowRight');
    expect(fixture.componentInstance.activeId()).toBe('modulation');
    expect(node('modulation').getAttribute('tabindex')).toBe('0');

    press('modulation', 'Enter');
    expect(selected).toBe('modulation');
  });
});
