import { Component } from '@angular/core';

// Illustrations « Sidi Bou Saïd » : de petits SVG dessinés à la main, dans le code (aucune
// image à télécharger). Elles décorent seulement : aria-hidden="true", et le sens est
// toujours porté par le texte à côté. Les couleurs viennent des classes sa-* de ui-sidi.css,
// qui lisent les variables de la charte (styles.css).

/** Porte bleue en arche, cloutée : page 404 et états vides. */
@Component({
  selector: 'app-sidi-door',
  template: `
    <svg class="sidi-art sidi-door" viewBox="0 0 120 150" aria-hidden="true" focusable="false">
      <!-- mur passé à la chaux et encadrement -->
      <path class="sa-wall-shade" d="M8 150V58a52 52 0 01104 0v92z" />
      <path class="sa-gold" d="M16 150V60a44 44 0 0188 0v90z" />
      <!-- la porte -->
      <path class="sa-blue" d="M20 150V61a40 40 0 0180 0v89z" />
      <path class="sa-line sa-line--light" d="M60 22v128M28 88h64" opacity=".35" />
      <!-- éventail au-dessus de la porte -->
      <path
        class="sa-line sa-line--light"
        d="M36 60a24 24 0 0148 0M60 36v24M43 43l17 17M77 43L60 60"
        opacity=".5"
      />
      <!-- clous -->
      <g class="sa-night">
        @for (y of studs; track y) {
          <circle cx="32" [attr.cy]="y" r="2.2" />
          <circle cx="48" [attr.cy]="y + 8" r="2.2" />
          <circle cx="72" [attr.cy]="y + 8" r="2.2" />
          <circle cx="88" [attr.cy]="y" r="2.2" />
        }
      </g>
      <!-- heurtoir -->
      <circle class="sa-line" cx="68" cy="106" r="5" />
      <!-- marche -->
      <rect class="sa-wall" x="12" y="144" width="96" height="6" rx="2" />
    </svg>
  `,
})
export class SidiDoor {
  readonly studs = [72, 98, 124];
}

/** Village blanc, mer en vagues, soleil ocre : en bas de l'accueil, au-dessus du pied de page. */
@Component({
  selector: 'app-sidi-village',
  template: `
    <svg
      class="sidi-art sidi-village"
      viewBox="0 0 1200 170"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <circle class="sa-gold" cx="1010" cy="56" r="30" />
      <!-- maisons blanches aux portes et fenêtres bleues -->
      <g class="sa-wall">
        <path d="M60 120V70h90v50zM150 120V54h70v66zM230 120V80h110v40zM470 120V62h80v58z" />
        <path d="M560 120V44h60v76zM620 120V76h120v44zM760 120V58h90v62zM860 120V84h120v36z" />
        <path d="M352 120V66h100v54z" />
        <path d="M402 66a28 28 0 0156 0z" transform="translate(-6 0)" />
        <path d="M560 44a30 30 0 0160 0z" />
        <rect x="586" y="10" width="8" height="34" />
      </g>
      <g class="sa-blue">
        <path
          d="M95 120V98a10 10 0 0120 0v22zM176 120V96a9 9 0 0118 0v24zM386 120V96a12 12 0 0124 0v24z"
        />
        <path
          d="M640 120V100a10 10 0 0120 0v20zM790 120V92a12 12 0 0124 0v28zM900 120V102a9 9 0 0118 0v18z"
        />
        <rect x="248" y="92" width="14" height="14" rx="2" />
        <rect x="300" y="92" width="14" height="14" rx="2" />
        <rect x="490" y="80" width="14" height="16" rx="7" />
        <rect x="575" y="64" width="12" height="14" rx="6" />
        <rect x="690" y="90" width="14" height="14" rx="2" />
        <rect x="940" y="98" width="14" height="12" rx="2" />
        <rect x="180" y="66" width="12" height="12" rx="6" />
      </g>
      <!-- bougainvillier sur un mur -->
      <g class="sa-rose">
        <circle cx="226" cy="80" r="6" />
        <circle cx="236" cy="76" r="5" />
        <circle cx="232" cy="86" r="4" />
        <circle cx="856" cy="62" r="5" />
        <circle cx="864" cy="68" r="4" />
      </g>
      <!-- la mer -->
      <path
        class="sa-sky"
        d="M0 128q50-14 100 0t100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0V170H0z"
      />
      <path
        class="sa-blue"
        d="M0 146q50-12 100 0t100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0V170H0z"
      />
      <path
        class="sa-night"
        d="M0 162q50-8 100 0t100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0 100 0V170H0z"
      />
    </svg>
  `,
})
export class SidiVillage {}

/** Lanterne (fanous) ocre : « l'assistant réfléchit… ». */
@Component({
  selector: 'app-sidi-lantern',
  template: `
    <svg class="sidi-lantern" viewBox="0 0 18 26" aria-hidden="true" focusable="false">
      <path class="sa-line sa-line--gold" d="M9 0v3" />
      <path class="sa-gold" d="M5 4h8l2 4H3z" />
      <path class="sa-gold" d="M4 9h10l-1 11H5z" opacity=".95" />
      <path class="sa-line sa-line--gold" d="M9 9v11M4 14h10" />
      <path class="sa-gold" d="M5 21h8l-2 3H7z" />
    </svg>
  `,
})
export class SidiLantern {}

/** Cage à oiseaux bleue : l'icône de l'assistant. */
@Component({
  selector: 'app-sidi-cage',
  template: `
    <svg class="sidi-cage" viewBox="0 0 22 26" aria-hidden="true" focusable="false">
      <path
        class="sa-line sa-line--blue"
        d="M11 1v3M3 22V12a8 8 0 0116 0v10M7 22V9.5M11 22V4M15 22V9.5"
      />
      <path class="sa-line sa-line--blue" d="M2 22h18M3 15h16" />
      <circle class="sa-blue" cx="11" cy="2" r="1.6" />
      <path class="sa-blue" d="M1 22h20l-2 3H3z" />
    </svg>
  `,
})
export class SidiCage {}
