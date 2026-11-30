// Mapa (faza 6). Za sada mesto u rasporedu; prava mapa iz Mapa.html dolazi u sledecem koraku.
import { esc, icon } from './ui.js';

export function mapBlock(id, title) {
  return `<section class="card section" id="${esc(id)}" aria-label="${esc(title)}"><div class="hd"><h3>${icon('map')}${esc(title)}</h3></div>
    <div class="map-slot"><div>${icon('map')}<p><b>Mapa stiže u sledećem koraku.</b></p><p class="muted small">Region se do tada bira iz padajućeg menija.</p></div></div></section>`;
}
