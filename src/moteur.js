// Le moteur du jeu, sans réseau ni horloge : l'état entre, l'état change, et vue() dit ce que chacun a le droit de voir.
// Règle de sécurité : un rôle ne sort de vue() que pour son propriétaire, pour la meute, ou une fois révélé.
import { NOMS, POUVOIRS } from './roles.js'

export const MIN = 5, MAX = 12
const DELAI_FORCER = 30000

export const hasard = (n) => {
  const max = Math.floor(2 ** 32 / n) * n, u = new Uint32Array(1)
  do crypto.getRandomValues(u); while (u[0] >= max)
  return u[0] % n
}
const melange = (a) => {
  for (let i = a.length - 1; i > 0; i--) { const j = hasard(i + 1); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

export const nouvelle = (code) => ({
  code, ph: 'salon', suivant: 1, joueurs: [], places: [], hote: null, demandes: [],
  reg: { loups: 2, roles: { voyante: 1, sorciere: 1, chasseur: 1, salvateur: 0, corbeau: 0, ours: 0, cupidon: 0 }, voix: 1, cap: 0, min: 3 },
  nuit: 0, morts: [], evt: { n: 0, voix: [] },
})

const j = (S, i) => S.joueurs.find((x) => x.i === i)
const nom = (S, i) => j(S, i)?.nom ?? '?'
export const parJeton = (S, jeton) => S.joueurs.find((x) => x.jeton === jeton)
export const vifs = (S) => S.places.filter((i) => !S.morts.includes(i))
const role = (S, i) => S.cartes[i]
const vivant = (S, r) => vifs(S).find((i) => role(S, i) === r)
const dis = (S, ...voix) => { S.evt = { n: S.evt.n + 1, voix } }

export function paquet(S) {
  const a = Array(S.reg.loups).fill('loup')
  for (const r of POUVOIRS) if (S.reg.roles[r]) a.push(r)
  while (a.length < S.joueurs.length) a.push('village')
  return a
}

export function gagnant(S) {
  const v = vifs(S), l = v.filter((i) => role(S, i) === 'loup').length
  if (!v.length) return 'rien'
  if (S.amour && v.length === 2 && l === 1 && S.amour.every((i) => v.includes(i))) return 'amour'
  return !l ? 'village' : l === v.length ? 'loups' : ''
}

/* ---------- déroulé ---------- */

function distribue(S) {
  const cartes = melange(paquet(S))
  S.cartes = Object.fromEntries(S.places.map((i, k) => [i, cartes[k]]))
  Object.assign(S, {
    ph: 'cartes', pret: {}, morts: [], amour: null, soin: true, poison: true, protege: null, corb: null, grogne: null,
    capitaine: null, nuit: 0, n: null, file: [], mort: null, tireur: null, bul: null, dep: null, info: '', fin: 0, journal: [], g: '',
  })
}

function nuit(S, t) {
  S.nuit++
  Object.assign(S, { ph: 'nuit', tour: 1, debut: t, info: '', corb: null, grogne: null, dep: null, n: { choix: {}, ok: {} } })
  dis(S, S.nuit === 1 ? 'nuit1' : 'nuit', 'tour1')
}

/** La victime des loups : le nom le plus choisi par la meute, au hasard en cas d'égalité. */
function majorite(ids) {
  const c = {}
  for (const i of ids) if (i != null) c[i] = (c[i] ?? 0) + 1
  const m = Math.max(0, ...Object.values(c)), t = Object.keys(c).filter((k) => c[k] === m)
  return t.length ? +t[hasard(t.length)] : null
}

function finTour1(S, t) {
  const n = S.n, un = (r) => { const i = vivant(S, r); return i == null ? null : (n.choix[i]?.[0] ?? null) }
  n.loups = majorite(vifs(S).filter((i) => role(S, i) === 'loup').map((i) => n.choix[i]?.[0]))
  n.vu = un('voyante'); n.salv = un('salvateur'); n.corb = un('corbeau')
  if (S.nuit === 1 && S.reg.roles.cupidon) {
    const c = vivant(S, 'cupidon'), p = c == null ? null : n.choix[c]
    if (p?.length === 2) S.amour = [...p]
  }
  S.tour = 2; S.debut = t; n.choix = {}; n.ok = {}; n.soin = false
  dis(S, 'tour2')
}

const protegee = (S) => S.n.salv != null && S.n.salv === S.n.loups

function finTour2(S, t) {
  const n = S.n, f = [], s = vivant(S, 'sorciere'), poison = s != null && S.poison ? (n.choix[s]?.[0] ?? null) : null
  if (n.soin) S.soin = false
  else if (n.loups != null && !protegee(S)) f.push({ i: n.loups, c: 'nuit' })
  if (poison != null) { S.poison = false; if (!f.some((d) => d.i === poison)) f.push({ i: poison, c: 'nuit' }) }
  const l = []
  if (n.loups != null) l.push(`Les loups attaquent ${nom(S, n.loups)}.`)
  if (n.salv != null) l.push(`Le salvateur protège ${nom(S, n.salv)}.`)
  if (n.vu != null) l.push(`La voyante regarde la carte de ${nom(S, n.vu)}.`)
  if (n.soin) l.push(`La sorcière sauve ${nom(S, n.loups)}.`)
  if (poison != null) l.push(`La sorcière empoisonne ${nom(S, poison)}.`)
  if (n.corb != null) l.push(`Le corbeau accuse ${nom(S, n.corb)}.`)
  S.journal.push(l)
  S.protege = n.salv; S.corb = n.corb; S.n = null
  S.file = melange(f); S.apres = 'jour'
  S.info = f.length ? '' : "Personne n'est mort cette nuit"
  suivante(S, t, ['jour', 'mort' + f.length])
}

/** Traite la file des morts, puis la victoire, puis la suite de la journée. */
function suivante(S, t, voix = []) {
  S.file = S.file.filter((d) => !S.morts.includes(d.i)); S.tireur = null; S.debut = t
  if (S.file.length) {
    const d = S.mort = S.file.shift()
    S.morts.push(d.i); S.ph = 'mort'
    if (S.amour?.includes(d.i)) {
      const o = S.amour.find((x) => x !== d.i)
      if (!S.morts.includes(o) && !S.file.some((f) => f.i === o)) S.file.push({ i: o, c: 'chagrin' })
    }
    if (d.c === 'chagrin') voix.push('chagrin')
    if (role(S, d.i) === 'chasseur' && d.c !== 'depart' && cibles(S).length) { S.tireur = d.i; voix.push('chasseur') }
    if (voix.length) dis(S, ...voix)
    return
  }
  const g = gagnant(S)
  if (g) { S.ph = 'fin'; S.g = g; dis(S, ...voix, 'g_' + g); return }
  if (S.apres === 'soir') { S.ph = 'soir'; if (voix.length) dis(S, ...voix); return }
  if (S.apres === 'reprise') { S.ph = 'debat'; return }
  // Le matin : l'ours, le corbeau, puis l'élection du capitaine ou le débat.
  const m = vivant(S, 'ours'), v = vifs(S)
  if (m == null) S.grogne = null
  else {
    const k = v.indexOf(m), n = v.length
    S.grogne = [v[(k + n - 1) % n], v[(k + 1) % n]].some((i) => role(S, i) === 'loup')
    voix.push(S.grogne ? 'ours' : 'ours_non')
  }
  if (S.morts.includes(S.corb)) S.corb = null
  if (S.corb != null) voix.push('accuse')
  S.fin = 0
  if (S.reg.cap && S.nuit === 1 && S.capitaine == null) { scrutin(S, 'election', t); voix.push('election') } else S.ph = 'debat'
  dis(S, ...voix)
}

/** Les vivants qui ne sont pas déjà dans la file des morts. */
const cibles = (S) => vifs(S).filter((i) => !S.file.some((f) => f.i === i))

function scrutin(S, ph, t) { S.ph = ph; S.bul = { choix: {}, ok: {} }; S.debut = t; S.fin = 0 }

function depouille(S, t) {
  const b = S.bul, tot = {}, votes = {}
  for (const i of vifs(S)) {
    const c = b.ok[i] ? (b.choix[i]?.[0] ?? null) : null
    votes[i] = c
    if (c != null) tot[c] = (tot[c] ?? 0) + (S.ph === 'vote' && S.capitaine === i ? 2 : 1)
  }
  if (S.ph === 'vote' && S.corb != null) tot[S.corb] = (tot[S.corb] ?? 0) + S.reg.voix
  const m = Math.max(0, ...Object.values(tot)), t1 = Object.keys(tot).map(Number).filter((k) => tot[k] === m)
  S.bul = null; S.debut = t
  if (S.ph === 'election') {
    const v = t1.length ? t1 : vifs(S)
    S.capitaine = v[hasard(v.length)]
    S.info = `${nom(S, S.capitaine)} est capitaine`; S.ph = 'debat'; dis(S, 'capitaine'); return
  }
  S.dep = { votes, totaux: Object.entries(tot).map(([i, n]) => [+i, n]).sort((a, z) => z[1] - a[1]), elu: t1.length === 1 ? t1[0] : null }
  S.ph = 'depouille'; dis(S, 'depouille')
}

const tousOk = (S, ok) => vifs(S).every((i) => ok[i])

/* ---------- écran privé ---------- */

/** L'écran de nuit d'un joueur vivant. Tous ont la même forme : un titre, un texte, une grille de noms, un bouton. */
export function ecranNuit(S, i) {
  const n = S.n, r = role(S, i), v = vifs(S), autres = v.filter((x) => x !== i), e = { max: 1, vide: false, tags: {}, non: [] }
  if (S.tour === 1) {
    e.ids = autres; e.titre = 'Qui te semble suspect ?'; e.texte = 'Ton choix reste secret et ne change rien au jeu.'
    if (r === 'loup') {
      e.titre = 'Qui dévorez-vous ?'
      const meute = v.filter((x) => role(S, x) === 'loup')
      e.ids = v; e.non = meute
      for (const x of meute) e.tags[x] = 'loup'
      for (const x of meute) { const c = n.choix[x]?.[0]; if (x !== i && c != null) e.tags[c] = 'choix de ' + nom(S, x) }
      e.texte = meute.length > 1 ? 'La meute doit choisir le même nom pour valider.' : 'Tu chasses seul cette nuit.'
      e.bloque = !meute.every((x) => n.choix[x]?.[0] != null && n.choix[x][0] === n.choix[i]?.[0])
    }
    if (r === 'voyante') { e.titre = 'Quelle carte veux-tu voir ?'; e.texte = "Tu la verras à l'écran suivant." }
    if (r === 'salvateur') {
      e.titre = 'Qui protèges-tu ?'; e.texte = 'Tu peux te choisir toi-même.'; e.ids = v
      if (S.protege != null) { e.non = [S.protege]; e.tags[S.protege] = 'protégé hier' }
    }
    if (r === 'corbeau') { e.titre = 'Qui accuses-tu ?'; e.vide = true; e.texte = `Demain, ce joueur aura ${S.reg.voix} voix contre lui. Tu peux n'accuser personne.` }
    if (r === 'cupidon' && S.nuit === 1) { e.titre = 'Qui unis-tu ?'; e.max = 2; e.ids = v; e.texte = 'Choisis deux joueurs. Tu peux te choisir.' }
  } else {
    e.titre = 'Lis, puis valide'; e.vide = true; e.ids = autres
    e.texte = 'Rien à signaler chez toi cette nuit.'; e.question = 'Et maintenant, qui te semble suspect ? Tu peux ne toucher personne.'
    if (r === 'loup') e.texte = n.loups == null ? "La meute n'a attaqué personne." : `La meute attaque ${nom(S, n.loups)}.`
    if (r === 'voyante' && n.vu != null) { e.texte = `La carte de ${nom(S, n.vu)} : ${NOMS[role(S, n.vu)]}.`; e.carte = role(S, n.vu) }
    if (r === 'salvateur') e.texte = n.salv == null ? 'Tu ne protèges personne.' : `Tu protèges ${nom(S, n.salv)}.`
    if (r === 'corbeau') e.texte = n.corb == null ? "Tu n'accuses personne." : `Tu accuses ${nom(S, n.corb)}.`
    if (r === 'cupidon' && S.nuit === 1 && S.amour) e.texte = `Tu as uni ${S.amour.map((x) => nom(S, x)).join(' et ')}.`
    if (r === 'sorciere') {
      const rien = n.loups == null || protegee(S)
      e.texte = rien ? "Les loups n'ont tué personne." : `Les loups ont attaqué ${nom(S, n.loups)}.`
      if (S.soin && !rien) e.soin = n.soin ? 'oui' : 'non'
      if (S.poison) { e.question = 'Potion de mort : touche un nom, ou personne.'; e.ids = v }
    }
    if (S.nuit === 1 && S.reg.roles.cupidon) {
      const a = S.amour?.includes(i) ? S.amour.find((x) => x !== i) : null
      e.amour = a == null ? "Cupidon ne t'a pas choisi." : `Cupidon te lie à ${nom(S, a)}. Si l'un de vous deux meurt, l'autre meurt aussi.`
    }
  }
  e.choix = n.choix[i] ?? []; e.ok = !!n.ok[i]
  return e
}

function ecranVote(S, i) {
  const el = S.ph === 'election', b = S.bul, e = { max: 1, vide: !el, non: [], tags: {}, ids: vifs(S).filter((x) => el || x !== i) }
  e.titre = el ? 'Qui sera capitaine ?' : 'Qui éliminez-vous ?'
  e.texte = el ? 'Sa voix comptera double à chaque vote.' : S.capitaine === i ? 'Tu es capitaine, ta voix compte double.' : 'Tu peux aussi voter blanc.'
  if (!el && S.corb != null) e.tags[S.corb] = `+ ${S.reg.voix} voix du corbeau`
  e.choix = b.choix[i] ?? []; e.ok = !!b.ok[i]
  return e
}

function ecranSeul(S, titre, texte) { return { titre, texte, max: 1, vide: false, non: [], tags: {}, ids: cibles(S), choix: S.seul ?? [], ok: false } }

/** Ce que voit un joueur (ou personne en particulier si i vaut null : la TV, un visiteur). */
export function vue(S, i, presents, t) {
  const jeu = S.ph !== 'salon', fini = S.ph === 'fin', hote = i != null && i === S.hote
  const V = {
    code: S.code, ph: S.ph, moi: i, hote, reg: S.reg, nuit: S.nuit, evt: S.evt, t, info: S.info || '',
    hotePresent: presents.has(S.hote),
    joueurs: S.places.map((x) => ({
      i: x, nom: nom(S, x), vif: !S.morts.includes(x), la: presents.has(x), hote: x === S.hote, cap: jeu && x === S.capitaine,
      role: jeu && (fini || S.morts.includes(x)) ? role(S, x) : undefined,
      amour: fini && S.amour?.includes(x) ? true : undefined,
    })),
  }
  if (!jeu) V.paquet = paquet(S)
  if (hote) V.demandes = S.demandes.map((d) => ({ i: d.i, nom: nom(S, d.i) }))
  if (!jeu) return V
  if (['cartes', 'nuit', 'election', 'vote'].includes(S.ph)) {
    const ok = S.ph === 'cartes' ? S.pret : S.ph === 'nuit' ? S.n.ok : S.bul.ok, v = vifs(S)
    V.compte = [v.filter((x) => ok[x]).length, v.length]
    if (hote) V.forcer = S.debut + DELAI_FORCER
  }
  if (S.ph === 'nuit') V.tour = S.tour
  if (S.ph === 'debat') { V.fin = S.fin; V.grogne = S.grogne; V.corb = S.corb }
  if (S.ph === 'election') V.grogne = S.grogne
  if (S.ph === 'vote' || S.ph === 'depouille') V.corb = S.corb
  if (S.ph === 'mort' || S.ph === 'succession') {
    V.mort = { ...S.mort, role: role(S, S.mort.i) }; V.tireur = S.tireur
    if (hote) V.forcer = S.debut + DELAI_FORCER
  }
  if (S.ph === 'depouille') V.dep = S.dep
  if (fini) { V.g = S.g; V.journal = S.journal }
  if (i == null) return V
  V.role = role(S, i)
  if (S.amour?.includes(i) && S.ph !== 'nuit') V.amour = S.amour.find((x) => x !== i)
  V.vif = !S.morts.includes(i)
  if (S.ph === 'cartes') V.pret = !!S.pret[i]
  if (S.ph === 'nuit' && V.vif) V.ecran = ecranNuit(S, i)
  if ((S.ph === 'vote' || S.ph === 'election') && V.vif) V.ecran = ecranVote(S, i)
  if (S.ph === 'mort' && S.tireur === i) V.ecran = ecranSeul(S, 'Sur qui tires-tu ?', 'Tu es mort, mais tu emportes un joueur avec toi.')
  if (S.ph === 'succession' && S.mort.i === i) V.ecran = ecranSeul(S, 'Qui devient capitaine ?', 'Tu étais capitaine. Choisis la personne qui prend ta place.')
  return V
}

/* ---------- actions ---------- */

/** Ajoute un joueur dans le salon. Renvoie un message d'erreur, ou rien. */
export function rejoindre(S, jeton, brut) {
  let n = String(brut ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16)
  if (!n) return 'Entre ton prénom.'
  const deja = parJeton(S, jeton)
  if (S.ph !== 'salon' && !deja) return 'La partie a déjà commencé.'
  if (!deja && S.joueurs.length >= MAX) return `La partie est complète (${MAX} joueurs).`
  const pris = (x) => S.joueurs.some((p) => p !== deja && p.nom.toLowerCase() === x.toLowerCase()), base = n.slice(0, 13)
  for (let k = 2; pris(n); k++) n = `${base} ${k}`
  if (deja) { if (S.ph === 'salon') deja.nom = n; return }
  const i = S.suivant++
  S.joueurs.push({ i, jeton, nom: n }); S.places.push(i)
  S.hote ??= i
}

function ecranDe(S, i) {
  if (S.ph === 'nuit') return S.morts.includes(i) ? null : [ecranNuit(S, i), S.n]
  if (S.ph === 'vote' || S.ph === 'election') return S.morts.includes(i) ? null : [ecranVote(S, i), S.bul]
  return null
}

function validerSeul(S, t) {
  const x = S.seul?.[0]
  if (x == null || !cibles(S).includes(x)) return
  S.seul = null
  if (S.ph === 'mort') { S.file.unshift({ i: x, c: 'balle' }); S.tireur = null; continuer(S, t) } else { S.capitaine = x; suivante(S, t) }
}

function continuer(S, t) {
  if (S.ph === 'mort') {
    S.seul = null
    if (S.mort.i === S.capitaine) {
      S.capitaine = null
      if (cibles(S).length && !(S.file.length === 0 && gagnant(S))) { S.ph = 'succession'; S.debut = t; dis(S, 'succession'); return }
    }
    suivante(S, t)
  } else if (S.ph === 'succession') { S.seul = null; suivante(S, t) } else if (S.ph === 'depouille') {
    if (S.dep.elu == null) { S.ph = 'soir'; S.info = "Personne n'est éliminé aujourd'hui"; dis(S, 'egalite') } else {
      S.file = [{ i: S.dep.elu, c: 'vote' }]; S.apres = 'soir'; S.info = ''; suivante(S, t, ['elimine'])
    }
  }
}

const HOTE = {
  config(S, m) {
    if (S.ph !== 'salon') return
    const r = S.reg, q = m.reg ?? {}
    if ([1, 2, 3, 4].includes(q.loups)) r.loups = q.loups
    if ([1, 2, 3].includes(q.voix)) r.voix = q.voix
    if ([0, 2, 3, 5].includes(q.min)) r.min = q.min
    if (q.cap != null) r.cap = q.cap ? 1 : 0
    if (POUVOIRS.includes(q.role)) r.roles[q.role] = r.roles[q.role] ? 0 : 1
  },
  places(S, m) {
    if (S.ph === 'nuit' || !Array.isArray(m.ids)) return
    if (m.ids.length === S.places.length && S.places.every((i) => m.ids.includes(i))) S.places = m.ids
  },
  retirer(S, m, t) {
    if (!j(S, m.i) || m.i === S.hote) return
    if (S.ph === 'salon') { S.joueurs = S.joueurs.filter((x) => x.i !== m.i); S.places = S.places.filter((x) => x !== m.i) } else if ((S.ph === 'debat' || S.ph === 'soir') && !S.morts.includes(m.i)) {
      S.apres = S.ph === 'soir' ? 'soir' : 'reprise'; S.fin = 0; S.file = [{ i: m.i, c: 'depart' }]; suivante(S, t)
    }
  },
  donner(S, m) { if (j(S, m.i)) S.hote = m.i },
  accepter(S, m) {
    const d = S.demandes.find((x) => x.i === m.i)
    S.demandes = S.demandes.filter((x) => x.i !== m.i)
    if (d && m.oui) j(S, d.i).jeton = d.jeton
  },
  distribuer(S) {
    if (S.ph !== 'salon' && S.ph !== 'fin') return
    if (S.joueurs.length < MIN) return `Il faut au moins ${MIN} joueurs.`
    if (paquet(S).length > S.joueurs.length) return 'Il y a plus de rôles que de joueurs.'
    distribue(S)
  },
  nuit(S, m, t) { if (S.ph === 'soir' || S.ph === 'cartes') nuit(S, t) },
  suite(S, m, t) { if (S.ph === 'depouille' || (S.ph === 'mort' && S.tireur == null)) continuer(S, t) },
  debat(S, m, t) { if (S.ph === 'debat' && !S.fin && S.reg.min) { S.fin = t + S.reg.min * 60000; S.dit = false; S.info = ''; dis(S, 'debat') } },
  vote(S, m, t) { if (S.ph === 'debat') { scrutin(S, 'vote', t); S.info = ''; dis(S, 'vote') } },
  forcer(S, m, t) {
    if (t < S.debut + DELAI_FORCER) return
    if (S.ph === 'nuit') S.tour === 1 ? finTour1(S, t) : finTour2(S, t)
    else if (S.ph === 'vote' || S.ph === 'election') depouille(S, t)
    else if (S.ph === 'succession' || S.ph === 'mort') continuer(S, t)
  },
  salon(S) { if (S.ph !== 'salon') Object.assign(S, { ph: 'salon', cartes: null, amour: null, morts: [], capitaine: null, info: '', n: null, bul: null, fin: 0 }) },
}

/** Applique le message m du joueur i. Renvoie un message d'erreur, ou rien. */
export function agir(S, i, m, t, presents) {
  if (Object.hasOwn(HOTE, m.a)) return i === S.hote ? HOTE[m.a](S, m, t) : "Seul l'hôte peut faire ça."
  if (m.a === 'main') { if (!presents.has(S.hote)) S.hote = i; return }
  if (m.a === 'pret' && S.ph === 'cartes') { S.pret[i] = true; return }
  if (m.a === 'quitter' && S.ph === 'salon' && i !== S.hote) {
    S.joueurs = S.joueurs.filter((x) => x.i !== i); S.places = S.places.filter((x) => x !== i); return
  }
  const seul = (S.ph === 'mort' && S.tireur === i) || (S.ph === 'succession' && S.mort.i === i)
  if (m.a === 'choix' && Array.isArray(m.ids)) {
    if (seul) { S.seul = m.ids.slice(0, 1); return }
    const p = ecranDe(S, i); if (!p) return
    const [e, z] = p, ids = [...new Set(m.ids)]
    if (e.ok || ids.length > e.max || ids.some((x) => !e.ids.includes(x) || e.non.includes(x))) return
    z.choix[i] = ids
    return
  }
  if (m.a === 'soin' && S.ph === 'nuit' && S.tour === 2) {
    const e = !S.morts.includes(i) && ecranNuit(S, i)
    if (e && e.soin && !e.ok) S.n.soin = !S.n.soin
    return
  }
  if (m.a === 'ok') {
    if (seul) { validerSeul(S, t); return }
    const p = ecranDe(S, i); if (!p) return
    const [e, z] = p
    if (e.ok || e.bloque || (!e.vide && e.choix.length !== e.max)) return
    z.ok[i] = true
    // La meute valide ensemble : un seul loup qui touche le bouton suffit une fois d'accord.
    if (S.ph === 'nuit' && S.tour === 1 && role(S, i) === 'loup') for (const x of vifs(S)) if (role(S, x) === 'loup') z.ok[x] = true
    if (tousOk(S, z.ok)) S.ph === 'nuit' ? (S.tour === 1 ? finTour1(S, t) : finTour2(S, t)) : depouille(S, t)
  }
}

/** Prochaine échéance du débat, ou null. */
export const echeance = (S) => (S.ph === 'debat' && S.fin ? (S.dit ? S.fin : S.fin - 30000) : null)
/** Passe l'échéance si elle est atteinte. Renvoie vrai si l'état a changé. */
export function tic(S, t) {
  const e = echeance(S)
  if (e == null || t < e) return false
  if (!S.dit && t < S.fin) { S.dit = true; dis(S, 'reste') } else { scrutin(S, 'vote', t); S.info = ''; dis(S, 'vote') }
  return true
}
