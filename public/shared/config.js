// Liste vrednosti na jednom mestu (kao CONFIG u Code.gs). Koriste ih i server i pregledac.
// Kad se lista promeni, stari podaci ostaju u bazi, a nove izmene moraju koristiti vrednosti odavde.

export const CONFIG = {
  funkcije: ['ČBO', 'Uzorak'],
  prioriteti: ['Visok', 'Srednji', 'Nizak'], // ovim redom se i sortira
  glasanje: ['Žrtvuju glasove', 'Glasaju pa putuju', 'Prebacuju glasanje'],
  obuka: ['Online', 'Online i Malverzacije', 'Malverzacije'],
  daNe: ['Da', 'Ne'],
  minGodina: 18,
  maxMestaPoZahtevu: 200,
};

// Najveće dužine polja (proverava server).
export const MAX = {
  ime: 100,
  napomenaPristupa: 300,
  napomenaZahteva: 300,
  komentar: 500,
  napomenaOsobe: 300,
  osoba: 200,
  razlog: 300,
};
