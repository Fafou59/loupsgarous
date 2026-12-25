import test from 'node:test'
import assert from 'node:assert/strict'
import { nouvelle, rejoindre, agir, vue, tic, vifs, gagnant } from '../src/moteur.js'

const h = (n) => Math.floor(Math.random() * n), au = (a) => a[h(a.length)]
const NOMS = ['Léa', 'Hugo', 'Marie', 'Papi', 'Zoé', 'Nico', 'Inès', 'Paul', 'Ana', 'Luc', 'Eva', 'Tom']
function table(n, reg) {
  const S = nouvelle('ABCD')
  for (let k = 0; k < n; k++) assert.equal(rejoindre(S, 'jeton-' + k, NOMS[k]), undefined)
  Object.assign(S.reg, reg, { roles: { ...S.reg.roles, ...reg?.roles } })
  return S
}
const tous = (S) => new Set(S.places)

/** Personne ne reçoit une carte qu'il ne devrait pas connaître. */
function secrets(S, t) {
  if (S.ph === 'salon' || S.ph === 'fin') return
  for (const i of [null, ...S.places]) {
    const V = vue(S, i, tous(S), t)
    for (const x of V.joueurs) if (x.vif) { assert.equal(x.role, undefined); assert.equal(x.amour, undefined) }
    const e = V.ecran, r = i == null ? null : S.cartes[i]
    if (i == null) { assert.equal(e, undefined); assert.equal(V.role, undefined) }
    if (S.ph !== 'nuit') continue
    const brut = JSON.stringify({ ...V, role: undefined, reg: undefined, evt: undefined, joueurs: undefined })
    if (r !== 'loup') assert.ok(!Object.values(e?.tags ?? {}).some((x) => x === 'loup' || x.startsWith('choix de')), 'meute visible')
    if (r !== 'voyante') assert.equal(e?.carte, undefined)
    if (r !== 'sorciere') { assert.equal(e?.soin, undefined); assert.ok(!brut.includes('ont attaqué')) }
    if (e) assert.ok(e.titre && e.texte && e.ids.length, 'tous les écrans de nuit ont la même forme')
  }
}

function joue(S) {
  let t = 1e6
  const H = (a, m) => agir(S, S.hote, { a, ...m }, t, tous(S))
  assert.equal(H('distribuer'), undefined)
  for (let pas = 0; pas < 3000; pas++) {
    t += 1000; secrets(S, t)
    const avant = S.ph
    if (S.ph === 'cartes') { for (const i of S.places) agir(S, i, { a: 'pret' }, t, tous(S)); H('nuit') } else if (S.ph === 'nuit') {
      const tour = S.tour, nuit = S.nuit, cible = au(vifs(S).filter((x) => S.cartes[x] !== 'loup'))
      for (const i of [...vifs(S)]) {
        const e = vue(S, i, tous(S), t).ecran, libres = e.ids.filter((x) => !e.non.includes(x))
        const ids = S.cartes[i] === 'loup' && tour === 1 ? [cible] : e.vide && h(2) ? [] : libres.sort(() => Math.random() - 0.5).slice(0, e.max)
        agir(S, i, { a: 'choix', ids }, t, tous(S)); if (e.soin && h(2)) agir(S, i, { a: 'soin' }, t, tous(S))
      }
      for (const i of [...vifs(S)]) if (S.ph === 'nuit' && S.tour === tour && S.nuit === nuit) agir(S, i, { a: 'ok' }, t, tous(S))
      assert.ok(S.ph !== 'nuit' || S.tour !== tour, 'le tour de nuit avance')
    } else if (S.ph === 'mort' && S.tireur != null) {
      const e = vue(S, S.tireur, tous(S), t).ecran
      assert.ok(e); agir(S, S.tireur, { a: 'choix', ids: [au(e.ids)] }, t, tous(S)); agir(S, S.tireur, { a: 'ok' }, t, tous(S))
    } else if (S.ph === 'succession') {
      const i = S.mort.i, e = vue(S, i, tous(S), t).ecran
      agir(S, i, { a: 'choix', ids: [au(e.ids)] }, t, tous(S)); agir(S, i, { a: 'ok' }, t, tous(S)); assert.ok(S.capitaine != null)
    } else if (S.ph === 'mort' || S.ph === 'depouille') H('suite')
    else if (S.ph === 'debat') {
      if (S.reg.cap) assert.ok(S.capitaine != null && !S.morts.includes(S.capitaine))
      if (h(3)) H('vote'); else { H('debat'); t = S.fin - 30000; assert.ok(tic(S, t)); assert.equal(S.ph, 'debat'); t += 30000; assert.ok(tic(S, t)); assert.equal(S.ph, 'vote') }
    } else if (S.ph === 'vote' || S.ph === 'election') {
      const c = au(vifs(S))
      for (const i of [...vifs(S)]) { const e = vue(S, i, tous(S), t).ecran, x = e.ids.includes(c) ? c : au(e.ids); agir(S, i, { a: 'choix', ids: [h(4) ? x : au(e.ids)] }, t, tous(S)) }
      for (const i of [...vifs(S)]) if (S.ph === avant) agir(S, i, { a: 'ok' }, t, tous(S))
      assert.notEqual(S.ph, avant)
    } else if (S.ph === 'soir') { assert.equal(gagnant(S), ''); H('nuit') } else if (S.ph === 'fin') return S.g
  }
  assert.fail('la partie ne finit pas : ' + S.ph)
}

test('mille parties vont au bout sans fuite de secret', () => {
  const g = {}
  for (let k = 0; k < 1000; k++) {
    const n = 5 + h(8), roles = {}
    let reste = n - 2
    for (const r of ['voyante', 'sorciere', 'chasseur', 'salvateur', 'corbeau', 'ours', 'cupidon']) roles[r] = reste > 0 && h(2) ? (reste--, 1) : 0
    const x = joue(table(n, { roles, cap: h(2), voix: 1 + h(3), loups: n > 6 ? 2 : 1 }))
    g[x] = (g[x] ?? 0) + 1
  }
  console.log(g)
})

const nuitFixe = (S, cartes) => { agir(S, S.hote, { a: 'distribuer' }, 0, tous(S)); S.cartes = Object.fromEntries(S.places.map((i, k) => [i, cartes[k]])); agir(S, S.hote, { a: 'nuit' }, 0, tous(S)) }
const tourne = (S, c, soin) => { for (const [i, ids] of Object.entries(c)) agir(S, +i, { a: 'choix', ids }, 0, tous(S)); if (soin) agir(S, soin, { a: 'soin' }, 0, tous(S)); const T = S.tour; for (const i of vifs(S)) if (S.ph === 'nuit' && S.tour === T) agir(S, i, { a: 'ok' }, 0, tous(S)) }

test('le salvateur sauve, la sorcière garde sa potion, le corbeau et l’ours parlent', () => {
  const S = table(7, { roles: { salvateur: 1, corbeau: 1, ours: 1, chasseur: 0 }, voix: 2 })
  nuitFixe(S, ['ours', 'loup', 'salvateur', 'sorciere', 'loup', 'corbeau', 'voyante'])
  tourne(S, { 1: [2], 2: [4], 3: [4], 4: [1], 5: [4], 6: [7], 7: [2] })
  assert.equal(S.tour, 2)
  assert.match(vue(S, 4, tous(S), 0).ecran.texte, /tué personne/)
  assert.equal(vue(S, 4, tous(S), 0).ecran.soin, undefined)
  assert.equal(vue(S, 7, tous(S), 0).ecran.carte, 'loup')
  tourne(S, {})
  assert.equal(S.ph, 'debat'); assert.deepEqual(S.morts, []); assert.equal(S.grogne, true); assert.equal(S.corb, 7)
  assert.deepEqual(S.evt.voix, ['jour', 'mort0', 'ours', 'accuse'])
  agir(S, 1, { a: 'vote' }, 0, tous(S))
  for (const i of S.places) agir(S, i, { a: 'choix', ids: i === 1 ? [7] : [] }, 0, tous(S))
  for (const i of S.places) if (S.ph === 'vote') agir(S, i, { a: 'ok' }, 0, tous(S))
  assert.deepEqual(S.dep.totaux, [[7, 3]]); assert.equal(S.dep.elu, 7)
})

test('la meute doit être d’accord, et seul l’hôte commande', () => {
  const S = table(7)
  nuitFixe(S, ['village', 'loup', 'loup', 'sorciere', 'chasseur', 'village', 'voyante'])
  agir(S, 2, { a: 'choix', ids: [1] }, 0, tous(S)); agir(S, 3, { a: 'choix', ids: [4] }, 0, tous(S)); agir(S, 2, { a: 'ok' }, 0, tous(S))
  assert.ok(!S.n.ok[2])
  agir(S, 3, { a: 'choix', ids: [3] }, 0, tous(S)); assert.deepEqual(S.n.choix[3], [4], 'un loup ne vise pas un loup')
  agir(S, 3, { a: 'choix', ids: [1] }, 0, tous(S)); agir(S, 3, { a: 'ok' }, 0, tous(S)); assert.ok(S.n.ok[2] && S.n.ok[3])
  assert.match(agir(S, 5, { a: 'forcer' }, 1e9, tous(S)), /hôte/)
  agir(S, 1, { a: 'forcer' }, 1000, tous(S)); assert.equal(S.tour, 1)
  agir(S, 1, { a: 'forcer' }, 40000, tous(S)); assert.equal(S.tour, 2)
  assert.match(vue(S, 4, tous(S), 0).ecran.texte, /attaqué Léa/)
})
