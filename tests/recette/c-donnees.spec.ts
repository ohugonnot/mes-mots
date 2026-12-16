import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { test, expect, attendreInstallation, depotComplet, positions, versionDe, type Appareil, type Serveur } from './outils'
import { ouvrirEspaceParents, ouvrirGestionContextes, ouvrirOngletReglages, ouvrirOngletSauvegarde } from '../e2e/verrou'
import type { Page } from '@playwright/test'

const photo = (nom = 'icone-512.png') => ({ name: 'photo.png', mimeType: 'image/png', buffer: readFileSync(join(versionDe('a'), nom)) })

async function demarrer(s: Serveur, a: Appareil) {
  const page = await a.ouvrir()
  await page.goto(s.adresse); await expect(page.locator('[data-case]')).toHaveCount(13)
  await attendreInstallation(page); await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
  return page
}
async function tuer(a: Appareil) {
  for (const pid of readdirSync('/proc').filter((p) => /^\d+$/.test(p) && Number(p) !== process.pid)) {
    try { if (readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(a.profil)) process.kill(Number(pid), 'SIGKILL') } catch { /* déjà parti */ }
  }
  await new Promise((ok) => setTimeout(ok, 800)); await a.fermer()
}
async function remplirMot(page: Page, mot: string, voix: boolean, nom?: string) {
  await page.locator('[data-champ-label]').fill(mot); await page.locator('[data-champ-vocalization]').fill(`Je veux ${mot}`)
  await page.setInputFiles('[data-champ-photo-galerie]', photo(nom)); await expect(page.locator('[data-apercu-photo]')).toBeVisible()
  if (voix) {
    await page.locator('[data-bouton-enregistrer-son]').click(); await page.waitForTimeout(1200)
    await page.locator('[data-bouton-enregistrer-son]').click(); await expect(page.locator('[data-lecture-son]')).toBeVisible()
  } else {
    await page.setInputFiles('[data-champ-son-fichier]', { name: 'v.mp3', mimeType: 'audio/mpeg', buffer: readFileSync(join(versionDe('a'), 'sons/papa.mp3')) })
    await expect(page.locator('[data-lecture-son]')).toBeVisible()
  }
}
async function sauvegarder(page: Page) {
  await ouvrirOngletSauvegarde(page)
  const [t] = await Promise.all([page.waitForEvent('download'), page.locator('[data-sauvegarder]').click()])
  const octets = readFileSync((await t.path())!)
  await page.locator('[data-fermer-compte-rendu]').click()
  return octets
}

for (const delai of ['carte visible', 0] as const) {
  test(`C10 : navigateur tué juste après l enregistrement (${delai})`, async ({ neufAppareil, neufServeur, moteur }) => {
    const s = await neufServeur('a'); const a = await neufAppareil()
    let page = await demarrer(s, a)
    await ouvrirEspaceParents(page); await page.locator('[data-selecteur-planche]').selectOption('exterieur')
    await page.locator('[data-ajouter-case]').nth(6).click()
    await remplirMot(page, 'BALLON', moteur === 'chromium')
    await page.locator('[data-enregistrer-case]').click({ noWaitAfter: true })
    if (delai === 'carte visible') await page.locator('[data-case-parent="ballon"] img').waitFor()
    const occupeAvant = delai === 0 ? null : 1
    await tuer(a)
    page = await a.ouvrir(); await page.goto(s.adresse); await expect(page.locator('[data-case]').first()).toBeVisible()
    const d = await depotComplet(page)
    const present = JSON.stringify(d.configuration).includes('BALLON')
    console.log(`${moteur} tué (${delai}) : mot ${present}, photo ${d.images.ballon?.split(':')[0]}, voix ${d.sons.ballon?.split(':')[0]}`)
    if (occupeAvant) {
      expect(present, 'la carte était à l écran, donc annoncée gardée').toBe(true)
      expect(d.images.ballon).toBeTruthy(); expect(d.sons.ballon).toBeTruthy()
    } else if (present) { expect(d.images.ballon).toBeTruthy(); expect(d.sons.ballon).toBeTruthy() }
  })
}

test('C11 : stockage persistant demandé quand, et dit comment si refusé', async ({ neufAppareil, neufServeur, moteur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await a.ouvrir()
  await page.addInitScript(() => {
    ;(window as any).__persist = []
    const p = StorageManager.prototype as any
    if (p.persist) p.persist = async () => { (window as any).__persist.push(Math.round(performance.now())); return false }
  })
  await page.goto(s.adresse); await expect(page.locator('[data-case]')).toHaveCount(13); await page.waitForTimeout(500)
  const appels = await page.evaluate(() => (window as any).__persist)
  await attendreInstallation(page); await page.waitForTimeout(1500)
  const e = await page.evaluate(async () => navigator.storage.estimate ? navigator.storage.estimate() : null)
  await ouvrirEspaceParents(page); await ouvrirOngletSauvegarde(page)
  const verdict = (await page.locator('[data-verdict-stockage]').innerText()).trim()
  const etat = await page.locator('[data-etat-stockage]').count() ? await page.locator('[data-etat-stockage]').innerText() : 'absent'
  console.log(`${moteur} persist() à ${JSON.stringify(appels)} ms, estimate ${JSON.stringify(e)}, affiché « ${etat} », verdict refusé : « ${verdict} »`)
  expect(appels.length).toBe(1); expect(verdict.length).toBeGreaterThan(10)
})

test('C12 : quota plein pendant l ajout d une photo', async ({ neufAppareil, neufServeur, moteur }) => {
  test.skip(moteur === 'webkit', 'Storage.overrideQuotaForOrigin n existe que par CDP, donc sur Chromium')
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a)
  await ouvrirEspaceParents(page)
  await page.locator('[data-modifier-case="moi"]').click(); await remplirMot(page, 'MOI', false)
  await page.locator('[data-enregistrer-case]').click()
  await expect(page.locator('[data-case-parent="moi"] img')).toBeVisible()
  const avant = await depotComplet(page)
  const cdp = await a.contexte.newCDPSession(page)
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: s.origine, quotaSize: 1000 })
  // Chromium garde en mémoire la place restante pendant une trentaine de secondes
  await page.waitForTimeout(40_000)
  await page.reload(); await page.waitForTimeout(1000); await ouvrirEspaceParents(page)
  await page.locator('[data-modifier-case="chambre"]').click(); await remplirMot(page, 'LIT', false)
  await page.locator('[data-enregistrer-case]').click()
  const message = page.locator('[data-erreur-enregistrement]')
  await expect(message).toBeVisible({ timeout: 15_000 }); await expect(message).toBeInViewport()
  console.log('message quota :', (await message.innerText()).trim(), '; éditeur encore ouvert :', await page.locator('[data-editeur-case]').count())
  expect(await depotComplet(page)).toEqual(avant)
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: s.origine })
  await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
  expect(await depotComplet(page)).toEqual(avant)
})

test('C12 bis : quota plein au milieu d une restauration, l existant ne doit pas bouger', async ({ neufAppareil, neufServeur, moteur }) => {
  test.skip(moteur === 'webkit', 'quota réglable seulement par CDP')
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a)
  await ouvrirEspaceParents(page)
  await page.locator('[data-modifier-case="moi"]').click(); await remplirMot(page, 'MOI', false, 'icone-192.png')
  await page.locator('[data-enregistrer-case]').click(); await expect(page.locator('[data-case-parent="moi"] img')).toBeVisible()
  const archive = unzipSync(new Uint8Array(await sauvegarder(page)))
  const cle = Object.keys(archive).find((k) => k.startsWith('images/perso/moi'))!
  archive[cle] = new Uint8Array(readFileSync(join(versionDe('a'), 'images/pictos/mal-dos.png')))
  // une seconde photo, trop lourde pour la place qui reste
  archive['images/perso/papa.png'] = new Uint8Array([...readFileSync(join(versionDe('a'), 'icone-512.png')), ...new Uint8Array(6_000_000)])
  const avant = await depotComplet(page)
  const cdp = await a.contexte.newCDPSession(page)
  const usage = (await page.evaluate(() => navigator.storage.estimate())).usage!
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: s.origine, quotaSize: usage + 1_500_000 })
  await page.waitForTimeout(40_000)
  await page.reload(); await page.waitForTimeout(1000); await ouvrirEspaceParents(page); await ouvrirOngletSauvegarde(page)
  await page.setInputFiles('[data-fichier-restauration]', { name: 'x.obz', mimeType: 'application/zip', buffer: Buffer.from(zipSync(archive)) })
  await page.locator('[data-confirmer-restauration]').click()
  await expect(page.locator('[data-erreur-enregistrement]')).toBeVisible({ timeout: 15_000 })
  const apres = await depotComplet(page)
  console.log('photo « moi » avant', avant.images.moi, 'après', apres.images.moi)
  expect(apres.configuration).toEqual(avant.configuration)
  expect(apres.images, 'une restauration ratée a remplacé une photo en place').toEqual(avant.images)
})

const sansDrapeau = (c: any) => { const x = structuredClone(c); delete x.reglages.modifieDepuisSauvegarde; delete x.ext_mesmots_livraisons; return x }

for (const [de, vers] of [['soi', 'soi'], ['chromium', 'webkit'], ['webkit', 'chromium']] as const) {
  test(`C13 : sauvegarde puis appareil neuf, ${de} vers ${vers}`, async ({ neufAppareil, neufServeur, moteur }) => {
    test.skip(de !== 'soi' && moteur !== de, 'joué une seule fois')
    const s = await neufServeur('a'); const a = await neufAppareil()
    const page = await demarrer(s, a)
    await ouvrirEspaceParents(page)
    await page.locator('[data-modifier-case="moi"]').click(); await remplirMot(page, 'MOI', moteur === 'chromium'); await page.locator('[data-enregistrer-case]').click()
    await expect(page.locator('[data-case-parent="moi"] img')).toBeVisible()
    await page.locator('[data-case-parent="promenade"]').click()
    await page.locator('[data-selecteur-planche]').selectOption('exterieur')
    await page.locator('[data-ajouter-case]').nth(9).click(); await remplirMot(page, 'VÉLO', false, 'icone-192.png'); await page.locator('[data-enregistrer-case]').click()
    await expect(page.locator('[data-case-parent="velo"] img')).toBeVisible()
    await ouvrirOngletReglages(page); await page.locator('[data-volume="fort"]').click(); await page.locator('[data-reglage-enchainement]').click()
    await page.waitForTimeout(300)
    const octets = await sauvegarder(page)
    const avant = await depotComplet(page)
    const fichier = process.env.CASSER === 'C13'
      ? (() => { const z = unzipSync(new Uint8Array(octets)); const k = Object.keys(z).find((x) => x.startsWith('sounds/perso/moi'))!; z[k]![50]! ^= 1; return Buffer.from(zipSync(z)) })()
      : octets
    await a.fermer()
    const neuf = await neufAppareil({}, vers === 'soi' ? moteur : vers)
    const p2 = await demarrer(s, neuf)
    expect((await depotComplet(p2)).images).toEqual({})
    await ouvrirEspaceParents(p2); await ouvrirOngletSauvegarde(p2)
    await p2.setInputFiles('[data-fichier-restauration]', { name: 'sauvegarde.obz', mimeType: 'application/octet-stream', buffer: fichier })
    await expect(p2.locator('[data-medias-manquants]')).toHaveCount(0)
    await p2.locator('[data-confirmer-restauration]').click()
    await expect(p2.locator('[data-case="moi"] img')).toBeVisible()
    await expect.poll(async () => (await depotComplet(p2)).configuration.reglages.volume).toBe(100)
    const apres = await depotComplet(p2)
    expect(apres.images).toEqual(avant.images); expect(apres.sons).toEqual(avant.sons)
    expect(positions(apres.configuration)).toEqual(positions(avant.configuration))
    expect(sansDrapeau(apres.configuration)).toEqual(sansDrapeau(avant.configuration))
    const voix = await p2.evaluate(async () => {
      const base = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result) })
      const b = await new Promise<Blob>((ok) => { const l = base.transaction('sons').objectStore('sons').get('moi'); l.onsuccess = () => ok(l.result) })
      const x = new Audio(URL.createObjectURL(b))
      return new Promise((ok) => {
        x.onerror = () => ok(`ILLISIBLE ${x.error?.message}`); x.ontimeupdate = () => { if (x.currentTime > 0) ok(`lue, type ${b.type}`) }
        x.play().catch((e) => ok(`ILLISIBLE ${e}`)); setTimeout(() => ok('rien en 6 s'), 6000)
      })
    })
    console.log(`voix de « moi » ${moteur} vers ${neuf.moteur} : ${voix}`)
    expect(voix).toContain('lue')
  })
}

test('C13 : fichiers abîmés ou hostiles', async ({ neufAppareil, neufServeur, moteur }) => {
  test.setTimeout(300_000)
  const s = await neufServeur('a'); const espion = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a)
  await ouvrirEspaceParents(page)
  await page.locator('[data-modifier-case="moi"]').click(); await remplirMot(page, 'MOI', false); await page.locator('[data-enregistrer-case]').click()
  await expect(page.locator('[data-case-parent="moi"] img')).toBeVisible()
  const bon = new Uint8Array(await sauvegarder(page))
  const avant = await depotComplet(page)
  const medias = Object.entries(unzipSync(bon)).filter(([k]) => k.includes('/perso/')).map(([k, o]) => [
    k.startsWith('images') ? 'images' : 'sons', k.split('/').pop()!.replace(/\.\w+$/, ''), Buffer.from(o).toString('base64'), k.startsWith('images') ? 'image/jpeg' : 'audio/mpeg'])
  type Z = Record<string, Uint8Array>
  const refaire = (f: (z: Z, man: any, maison: any) => void) => {
    const z = unzipSync(bon) as Z; const man = JSON.parse(strFromU8(z['manifest.json']!)); const maison = JSON.parse(strFromU8(z['boards/maison.obf']!))
    f(z, man, maison)
    if (z['manifest.json']!.length) z['manifest.json'] = strToU8(JSON.stringify(man))
    z['boards/maison.obf'] = strToU8(JSON.stringify(maison)); return zipSync(z)
  }
  const cas: Record<string, Uint8Array> = {
    'zip tronqué': bon.subarray(0, Math.floor(bon.length / 2)),
    'fichier vide': new Uint8Array(0),
    'manifeste JSON invalide': (() => { const z = unzipSync(bon); z['manifest.json'] = strToU8('{oups'); return zipSync(z) })(),
    'planche JSON invalide': (() => { const z = unzipSync(bon); z['boards/maison.obf'] = strToU8('{oups'); return zipSync(z) })(),
    'format inconnu': refaire((_, m) => { m.format = 'open-board-9' }),
    'date absente': refaire((_, m) => { delete m.ext_mesmots_date }),
    'aucun contexte': refaire((_, m) => { m.ext_mesmots_contextes = [] }),
    'contexte sans pages': refaire((_, m) => { delete m.ext_mesmots_contextes[0].pages }),
    'grille vide': refaire((_, __, p) => { p.grid.order = [] }),
    'ligne de grille nulle': refaire((_, __, p) => { p.grid.order[1] = null }),
    'mot nul': refaire((_, __, p) => { p.buttons[0] = null }),
    'mot sans identifiant ni texte': refaire((_, __, p) => { p.buttons[0] = {} }),
    'texte numérique': refaire((_, __, p) => { p.buttons[0].label = 42; p.buttons[0].vocalization = 42 }),
    'HTML dans un libellé': refaire((_, __, p) => { p.buttons[0].label = '<img src=x onerror="window.__pirate=1">'; p.buttons[0].vocalization = '<script>window.__pirate=1</script>' }),
    'couleur qui appelle un serveur': refaire((_, __, p) => { p.buttons[0].background_color = `url(${espion.adresse}pistage.png)`; p.buttons[0].border_color = 'red;position:fixed' }),
    'chemins hostiles': refaire((z, __, p) => { z['../../../etc/pirate'] = strToU8('x'); z['images/perso/../../moi.png'] = strToU8('x'); z['images/perso/__proto__.png'] = strToU8('x'); p.buttons[0].image_id = '../../../icone-192.png' }),
    'énorme (80 Mo décompressés)': (() => { const z = unzipSync(bon); z['images/perso/gros.png'] = new Uint8Array(80 * 1024 * 1024); return zipSync(z) })(),
  }
  const lignes: string[] = []; const graves: string[] = []
  for (const [nom, octets] of Object.entries(cas)) {
    await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
    await ouvrirEspaceParents(page); await ouvrirOngletSauvegarde(page)
    a.erreurs.length = 0
    await page.setInputFiles('[data-fichier-restauration]', { name: 'x.obz', mimeType: 'application/zip', buffer: Buffer.from(octets) })
    await page.waitForTimeout(700)
    const erreur = await page.locator('[data-erreur-restauration]').count() ? await page.locator('[data-erreur-restauration]').innerText() : null
    const apercu = await page.locator('[data-confirmer-restauration]').count() > 0
    let suite = ''
    if (JSON.stringify(await depotComplet(page)) !== JSON.stringify(avant)) graves.push(`${nom} : l'existant a bougé avant confirmation`)
    if (!erreur && !apercu) graves.push(`${nom} : ni message ni aperçu, ${a.erreurs[0]}`)
    if (apercu) {
      await page.locator('[data-confirmer-restauration]').click(); await page.waitForTimeout(700); await page.reload(); await page.waitForTimeout(700)
      const cases = await page.locator('[data-case]').count()
      const d = await depotComplet(page)
      suite = `accepté puis ${cases} cases chez l'enfant, photo « moi » ${d.images.moi ? 'gardée' : 'PERDUE'}`
      if (cases === 0) graves.push(`${nom} : remplacé, et l'enfant n'a plus aucune case`)
      await page.waitForTimeout(300)
      // on repart de la bonne sauvegarde, médias compris
      await page.evaluate(async ({ c, medias }) => {
        const base = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result) })
        await new Promise<void>((ok) => {
          const t = base.transaction(['config', 'images', 'sons'], 'readwrite'); t.objectStore('config').put(c, 'configuration')
          for (const m of ['images', 'sons']) t.objectStore(m).clear()
          for (const [m, cle, b64, type] of medias) t.objectStore(m!).put(new Blob([Uint8Array.from(atob(b64!), (x) => x.charCodeAt(0))], { type }), cle)
          t.oncomplete = () => ok()
        }); base.close()
      }, { c: avant.configuration, medias })
    }
    if (await page.evaluate(() => (window as any).__pirate)) graves.push(`${nom} : du code du fichier s'est exécuté`)
    lignes.push(`${nom} : ${erreur ? `refusé « ${erreur} »` : apercu ? suite : 'RIEN'}${a.erreurs.length ? ` [console ${a.erreurs.length} : ${a.erreurs[0]!.slice(0, 110)}]` : ''}`)
  }
  const pistage = espion.journal.filter((l) => l.url.includes('pistage')).length
  if (pistage) graves.push(`une couleur du fichier a fait partir ${pistage} requête(s) vers un autre serveur`)
  console.log(`${moteur}\n${lignes.join('\n')}\nGRAVES\n${graves.join('\n')}`)
  expect(graves).toEqual([])
})

test('C13 ter : un contexte supprimé par la famille ne revient pas après une restauration', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a)
  const contextes = async () => (await depotComplet(page)).configuration.contextes.map((c: any) => c.id)
  await ouvrirEspaceParents(page); await page.locator('[data-selecteur-planche]').selectOption('douleur')
  await ouvrirGestionContextes(page); await page.locator('[data-supprimer-contexte]').click(); await page.locator('[data-confirmer-suppression-contexte]').click()
  await expect.poll(contextes).toEqual(['maison', 'exterieur'])
  await page.reload(); await page.waitForTimeout(600); expect(await contextes(), 'sans restauration').toEqual(['maison', 'exterieur'])
  await ouvrirEspaceParents(page); const octets = await sauvegarder(page)
  await page.setInputFiles('[data-fichier-restauration]', { name: 'x.obz', mimeType: 'application/zip', buffer: octets }); await page.locator('[data-confirmer-restauration]').click()
  await page.waitForTimeout(500); expect(await contextes(), 'juste après la restauration').toEqual(['maison', 'exterieur'])
  await page.reload(); await page.waitForTimeout(800)
  expect(await contextes(), 'au lancement suivant, le contexte supprimé est revenu').toEqual(['maison', 'exterieur'])
})

test('C14 : aucune autre case ne bouge, geste après geste', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a)
  await ouvrirEspaceParents(page)
  let p = positions((await depotComplet(page)).configuration)
  const verifier = async (geste: string, partis: string[] = []) => {
    await page.waitForTimeout(250)
    const n = positions((await depotComplet(page)).configuration)
    for (const [cle, place] of Object.entries(p)) if (!partis.some((x) => cle.endsWith(`/${x}`))) expect(n[cle], `${geste} : ${cle}`).toBe(place)
    p = n
  }
  await page.locator('[data-case-parent="promenade"]').click(); await verifier('masquer')
  await page.locator('[data-case-parent="promenade"]').click(); await verifier('montrer')
  await page.locator('[data-modifier-case="douche"]').click(); await page.locator('[data-demander-suppression]').click(); await page.locator('[data-confirmer-suppression]').click()
  await verifier('supprimer', ['douche'])
  await page.locator('[data-annuler-suppression]').click(); await verifier('annuler la suppression')
  expect(p['maison/maison/douche']).toBe('0.0 ligne 1 colonne 2')
  await page.locator('[data-modifier-case="douche"]').click(); await page.locator('[data-demander-suppression]').click(); await page.locator('[data-confirmer-suppression]').click()
  await verifier('supprimer encore', ['douche'])
  await page.locator('[data-ajouter-case]').first().click(); await page.locator('[data-champ-label]').fill('BAIN'); await page.locator('[data-champ-vocalization]').fill('Le bain'); await page.locator('[data-enregistrer-case]').click()
  await verifier('ajouter dans le trou'); expect(p['maison/maison/bain']).toBe('0.0 ligne 1 colonne 2')
  await page.locator('[data-modifier-case="bain"]').click(); await page.locator('[data-champ-label]').fill('BAIGNOIRE'); await page.locator('[data-enregistrer-case]').click(); await verifier('renommer')
  await page.locator('[data-selecteur-planche]').selectOption('exterieur'); await page.locator('[data-ajouter-case]').nth(3).click()
  await page.locator('[data-champ-label]').fill('PARC'); await page.locator('[data-champ-vocalization]').fill('Le parc'); await page.locator('[data-enregistrer-case]').click(); await verifier('ajouter ailleurs')
  await ouvrirOngletReglages(page); await page.locator('[data-forme-plus="colonnes"]').click()
  await page.locator('[data-forme-changer]').click(); if (await page.locator('[data-confirmer-forme]').count()) await page.locator('[data-confirmer-forme]').click()
  await verifier('agrandir la grille')
  const octets = await sauvegarder(page); const reference = p
  await page.locator('[data-onglet="mots"]').click()
  await page.locator('[data-modifier-case="parc"]').click(); await page.locator('[data-demander-suppression]').click(); await page.locator('[data-confirmer-suppression]').click()
  await ouvrirOngletSauvegarde(page)
  await page.setInputFiles('[data-fichier-restauration]', { name: 'x.obz', mimeType: 'application/zip', buffer: octets }); await page.locator('[data-confirmer-restauration]').click()
  await page.waitForTimeout(400)
  expect(positions((await depotComplet(page)).configuration)).toEqual(reference)
})
