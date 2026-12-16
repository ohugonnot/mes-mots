import { test, expect, attendreInstallation, depotComplet, modifierConfiguration, positions, versionAffichee, versionConstruite, versionDe, type Serveur, type Appareil } from './outils'
import { fermerEspaceParents, ouvrirEspaceParents, ouvrirOngletReglages } from '../e2e/verrou'
import { ajouterPhotoPersonnalisee } from '../e2e/mediaPersonnalise'
import type { Page } from '@playwright/test'

const A = versionConstruite('a')
const B = versionConstruite('b')
const recherches = (s: Serveur) => s.journal.filter((l) => l.url.endsWith('/sw.js')).length
const chercher = (page: Page) => page.evaluate(async () => {
  const r = await navigator.serviceWorker.getRegistration()
  await r!.update().catch(() => undefined)
})
const marquer = (page: Page) => page.evaluate(() => { (window as any).__marque = 1 })
const marquee = (page: Page) => page.evaluate(() => (window as any).__marque === 1)
/** Un nouveau service worker a pris la main : l'instant où l'appli décide ou non de recharger. */
const attendreActivation = (page: Page, version = B) => expect.poll(() => page.evaluate(async (js) => {
  const r = await navigator.serviceWorker.getRegistration()
  if (r?.installing || r?.waiting) return false
  for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) if (q.url.endsWith(js)) return true
  return false
}, version), { timeout: 15_000 }).toBe(true)

/** Appli installée en version A et relancée une fois, donc contrôlée dès le démarrage. */
async function installerA(s: Serveur, a: Appareil) {
  const page = await a.ouvrir()
  await page.goto(s.adresse); await attendreInstallation(page)
  await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
  expect(await versionAffichee(page)).toBe(A)
  return page
}

/** Un WAV de n secondes, posé comme voix de la famille sur un mot. */
async function voixLongue(page: Page, idCase: string, secondes: number) {
  await page.evaluate(async ({ idCase, secondes }) => {
    const n = 8000 * secondes; const v = new DataView(new ArrayBuffer(44 + n))
    const txt = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
    txt(0, 'RIFF'); v.setUint32(4, 36 + n, true); txt(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true)
    v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true)
    txt(36, 'data'); v.setUint32(40, n, true)
    for (let i = 0; i < n; i++) v.setUint8(44 + i, 128 + 60 * Math.sin(i / 6))
    const base = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result) })
    await new Promise<void>((ok) => {
      const t = base.transaction(['sons', 'config'], 'readwrite')
      t.objectStore('sons').put(new Blob([v.buffer], { type: 'audio/wav' }), idCase)
      const l = t.objectStore('config').get('configuration')
      l.onsuccess = () => {
        for (const b of l.result.contextes.flatMap((c: any) => c.pages).flatMap((p: any) => p.buttons)) if (b.id === idCase) b.sound_id = `perso/${idCase}`
        t.objectStore('config').put(l.result, 'configuration')
      }
      t.oncomplete = () => ok()
    })
    base.close()
  }, { idCase, secondes })
}

test('B5 : appli jamais relancée, ce qui déclenche ou non une recherche de version', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await installerA(s, a)
  // l'horloge d'abord : elle ne voit pas les minuteurs posés avant elle
  await page.clock.install(); await page.reload()
  // la relance a sa propre recherche, retardée par le navigateur : la laisser passer
  await page.waitForTimeout(8000)
  await page.locator('[data-case="manger"]').click()
  const journal = () => page.evaluate(async () => {
    const base = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result) })
    const n = await new Promise<number>((ok) => { const l = base.transaction('journal').objectStore('journal').count(); l.onsuccess = () => ok(l.result) })
    base.close(); return n
  })
  await expect.poll(journal).toBe(1)
  s.dossier = versionDe('b'); s.journal.length = 0
  const r: Record<string, number> = {}
  await page.clock.runFor('00:10:00'); await page.clock.fastForward('47:50:00')
  // la nouvelle version recharge la page, et le navigateur ajoute sa recherche quelques secondes après
  await page.waitForTimeout(8000)
  r['48 h d horloge'] = recherches(s)
  expect(await journal(), 'le journal de la veille n est pas effacé sur une tablette restée ouverte').toBe(0)
  const reveiller = () => page.evaluate(() => {
    for (const etat of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => etat })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    window.dispatchEvent(new Event('pageshow')); window.dispatchEvent(new Event('focus'))
  })
  await reveiller(); await page.waitForTimeout(1500); r['veille puis retour'] = recherches(s)
  await reveiller(); await page.waitForTimeout(1500); r['second réveil aussitôt'] = recherches(s)
  await a.contexte.setOffline(true); await page.waitForTimeout(300); await a.contexte.setOffline(false)
  await page.waitForTimeout(1500); r['retour du réseau'] = recherches(s)
  await page.locator('[data-case="boire"]').click(); await page.waitForTimeout(1500); r['un appui de l enfant'] = recherches(s)
  const restee = await versionAffichee(page)
  await page.reload().catch(() => undefined); await page.waitForTimeout(9000); r['relance de la page'] = recherches(s)
  console.log('recherches de sw.js cumulées :', JSON.stringify(r), 'version avant relance', restee === A ? 'A' : 'B')
  expect(r['48 h d horloge'], 'une tablette jamais relancée ne cherche pas de version').toBeGreaterThan(0)
  expect(r['veille puis retour'], 'deux recherches en moins de dix minutes').toBe(r['second réveil aussitôt'])
  expect(restee, 'la nouvelle version n est pas arrivée sans relance').toBe(B)
})

/** Après un geste, la page attend trente secondes avant de recharger. */
const APRES_LE_REPOS = { timeout: 45_000 }

test('B6 : bouton vérifier ; rien ne recharge pendant la saisie, une phrase ou un mot', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await installerA(s, a)
  await ouvrirEspaceParents(page)
  await page.locator('[data-modifier-case="chambre"]').click()
  await page.locator('[data-champ-label]').fill('DODO')
  await marquer(page)
  s.dossier = versionDe('b')
  await chercher(page); await attendreActivation(page); await page.waitForTimeout(1000)
  expect(await marquee(page), 'rechargé pendant la saisie').toBe(true)
  await expect(page.locator('[data-champ-label]')).toHaveValue('DODO')
  await page.locator('[data-enregistrer-case]').click()
  await ouvrirOngletReglages(page)
  await page.locator('[data-verifier-maj]').click()
  await page.waitForTimeout(3000)
  expect.soft(await page.locator('[data-etat-maj]').innerText(), 'le bouton reste sur « Recherche »').toBe('Nouvelle version prête.')
  await expect(page.locator('[data-redemarrer-maj]')).toBeVisible()
  expect(await marquee(page)).toBe(true)
  await page.locator('[data-fermer-parents]').click(); await page.locator('[data-plus-tard]').click()
  await expect.poll(() => marquee(page).catch(() => true), APRES_LE_REPOS).toBe(false)
  expect(await versionAffichee(page)).toBe(B)
  await expect(page.locator('[data-case="chambre"]')).toContainText('DODO')
})

test('B6 : une phrase composée retient le rechargement jusqu à ce qu elle soit effacée', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await installerA(s, a)
  await modifierConfiguration(page, 'c.reglages.enchainement = true'); await page.reload()
  await page.locator('[data-case="boire"]').click(); await page.locator('[data-case="manger"]').click()
  await expect(page.locator('[data-mot-pose]')).toHaveCount(2)
  await marquer(page); s.dossier = versionDe('b')
  await chercher(page); await attendreActivation(page); await page.waitForTimeout(3000)
  expect(await marquee(page)).toBe(true)
  await expect(page.locator('[data-mot-pose]')).toHaveCount(2)
  await page.locator('[data-vider-phrase]').click()
  await expect.poll(() => marquee(page).catch(() => true), APRES_LE_REPOS).toBe(false)
  expect(await versionAffichee(page)).toBe(B)
})

test('B6 : une phrase oubliée à l écran ne retient pas la mise à jour, et elle est reposée', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await installerA(s, a)
  await modifierConfiguration(page, 'c.reglages.enchainement = true; c.reglages.retourAutomatique = false'); await page.reload()
  await page.locator('[data-case="boire"]').waitFor(); await page.clock.install()
  await page.locator('[data-contextes] button').nth(1).click()
  const mots = page.locator('[data-case]'); await mots.nth(0).click(); await mots.nth(1).click()
  await expect(page.locator('[data-mot-pose]')).toHaveCount(2)
  const avant = await page.locator('[data-mot-pose]').allInnerTexts(); const cases = await mots.allInnerTexts()
  await marquer(page); s.dossier = versionDe('b')
  await chercher(page); await attendreActivation(page)
  await page.clock.runFor(170_000); expect(await marquee(page), 'rechargé avant trois minutes').toBe(true)
  await page.clock.runFor(15_000)
  await expect.poll(() => marquee(page).catch(() => true)).toBe(false)
  expect(await versionAffichee(page)).toBe(B)
  expect(await page.locator('[data-mot-pose]').allInnerTexts(), 'la phrase a disparu').toEqual(avant)
  expect(await mots.allInnerTexts(), 'l enfant ne retrouve pas sa page').toEqual(cases)
})

test('B6 : un mot en train d être dit n est pas coupé', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await installerA(s, a)
  await voixLongue(page, 'doudou', 8); await page.reload()
  await page.locator('[data-case="doudou"]').click()
  await expect(page.locator('[data-case="doudou"].parle')).toHaveCount(1)
  await marquer(page); const debut = Date.now(); s.dossier = versionDe('b')
  await chercher(page); await attendreActivation(page)
  const activee = Date.now() - debut
  await expect.poll(() => marquee(page).catch(() => true), APRES_LE_REPOS).toBe(false)
  const recharge = Date.now() - debut
  console.log(`nouvelle version active à ${activee} ms, rechargement à ${recharge} ms pour un son de 8 s`)
  expect(activee).toBeLessThan(6000); expect(recharge, 'rechargé moins de trente secondes après un geste').toBeGreaterThan(29_000)
})

test('B5 bis : pendant la toute première session, la mise à jour arrive-t-elle à l écran ?', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await a.ouvrir()
  await page.goto(s.adresse); await attendreInstallation(page); await page.waitForTimeout(500)
  await ouvrirEspaceParents(page); await ouvrirOngletReglages(page)
  s.dossier = versionDe('b')
  await page.locator('[data-verifier-maj]').click(); await attendreActivation(page); await page.waitForTimeout(2000)
  await expect(page.locator('[data-pret-sans-connexion]')).toContainText('oui')
  const dit = await page.locator('[data-etat-maj]').textContent()
  const bouton = await page.locator('[data-redemarrer-maj]').count()
  await page.locator('[data-fermer-parents]').click()
  console.log(`message « ${dit} », bouton redémarrer : ${bouton}`)
  await expect.poll(() => versionAffichee(page).catch(() => '?'), APRES_LE_REPOS).toBe(B)
})

for (const effet of [404, 500, 'coupe', 'tronque'] as const) {
  test(`B7 : déploiement abîmé (${effet}), A tient en ligne et hors ligne, puis B réparé passe`, async ({ neufAppareil, neufServeur }) => {
    const s = await neufServeur('a'); const a = await neufAppareil()
    let page = await installerA(s, a)
    s.dossier = versionDe('b'); s.pannes = [{ motif: /pictos\/non\.svg|sons\/boire\.mp3/, effet }]
    // version dont le service worker avale les erreurs : la protection retirée, le test doit rougir
    if (process.env.CASSER === 'B7') s.dossier = versionDe('b-casse')
    await chercher(page); await page.waitForTimeout(2500)
    expect(await versionAffichee(page)).toBe(A)
    await a.fermer(); await s.arreter()
    page = await a.ouvrir(); await page.goto(s.adresse)
    await expect(page.locator('[data-case]')).toHaveCount(13)
    expect(await versionAffichee(page), 'A hors ligne').toBe(A)
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))
    expect(await page.evaluate(async () => (await (await fetch('/sons/boire.mp3')).blob()).size)).toBeGreaterThan(1000)
    await a.fermer(); await s.demarrer(); s.pannes = []
    page = await a.ouvrir(); await page.goto(s.adresse)
    await expect.poll(() => versionAffichee(page).catch(() => '?'), { timeout: 20_000 }).toBe(B)
    expect(await page.evaluate(async () => (await (await fetch('/images/pictos/boire.svg')).text()).includes('fill="red"')), 'image de B').toBe(true)
  })
}

test('B8 : deux onglets pendant une mise à jour', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const un = await installerA(s, a)
  const deux = await a.contexte.newPage(); a.surveiller(deux)
  await deux.goto(s.adresse); await expect(deux.locator('[data-case]')).toHaveCount(13)
  await ouvrirEspaceParents(deux)
  await deux.locator('[data-modifier-case="chambre"]').click(); await deux.locator('[data-champ-label]').fill('LIT')
  await marquer(deux); s.dossier = versionDe('b')
  await chercher(un)
  await expect.poll(() => versionAffichee(un).catch(() => '?'), APRES_LE_REPOS).toBe(B)
  await deux.waitForTimeout(1000)
  expect(await marquee(deux)).toBe(true)
  await deux.locator('[data-enregistrer-case]').click()
  await expect.poll(async () => JSON.stringify((await depotComplet(deux)).configuration)).toContain('"LIT"')
  await fermerEspaceParents(deux)
  await expect.poll(() => versionAffichee(deux).catch(() => '?'), APRES_LE_REPOS).toBe(B)
  await expect(deux.locator('[data-case="chambre"]')).toContainText('LIT')
  expect(a.erreurs).toEqual([])
})

test('B9 C14 : les données de la famille sont identiques octet par octet après la mise à jour', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await installerA(s, a)
  await ouvrirEspaceParents(page)
  await page.locator('[data-selecteur-planche]').selectOption('exterieur')
  await page.locator('[data-ajouter-case]').nth(6).click()
  await page.locator('[data-champ-label]').fill('BALLON'); await page.locator('[data-champ-vocalization]').fill('Mon ballon')
  await page.locator('[data-enregistrer-case]').click()
  await expect.poll(async () => JSON.stringify((await depotComplet(page)).configuration)).toContain('BALLON')
  await fermerEspaceParents(page)
  await voixLongue(page, 'ballon', 1); await ajouterPhotoPersonnalisee(page, 'ballon')
  await modifierConfiguration(page, 'c.reglages.volume = 35; c.reglages.fermeteAppui = "assure"'); await page.reload()
  await expect(page.locator('[data-case]').first()).toBeVisible()
  const avant = await depotComplet(page)
  s.dossier = versionDe('b'); await chercher(page)
  await expect.poll(() => versionAffichee(page).catch(() => '?'), { timeout: 15_000 }).toBe(B)
  await page.waitForTimeout(800)
  const apres = await depotComplet(page)
  expect(Object.keys(avant.sons)).toEqual(['ballon']); expect(Object.keys(avant.images)).toEqual(['ballon'])
  expect(apres).toEqual(avant)
  expect(positions(apres.configuration)).toEqual(positions(avant.configuration))
})
