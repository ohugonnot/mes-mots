import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { test, expect, attendreInstallation, modifierConfiguration, type Appareil, type Serveur } from './outils'
import {
  fermerEspaceParents,
  ouvrirEspaceParents,
  ouvrirOngletSauvegarde,
} from '../e2e/verrou'
import { ajouterPhotoPersonnalisee, ajouterSonPersonnalise } from '../e2e/mediaPersonnalise'
import type { Page } from '@playwright/test'

/**
 * Les pertes de données que la tablette ne doit plus connaître. Chaque test prépare une
 * famille (un contexte renommé, la photo et la voix de maman), abîme le dépôt comme un vrai
 * navigateur sait le faire, puis relit la base SANS passer par l'application : seule la base
 * dit ce qui est réellement gardé. Profil persistant : WebKit refuse les Blob en session privée.
 */

type Etat = {
  version: number | undefined
  images: string[]
  sons: string[]
  tailles: number[]
  maman: { image_id?: string; sound_id?: string } | null
  contextes: string[] | undefined
  caches: string
  journal: number
}

/** L'état de la base, lu à part : une connexion neuve, refermée aussitôt. */
function base(page: Page): Promise<Etat> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, ko) => {
      const r = IDBFactory.prototype.open.call(indexedDB, 'mes-mots') as IDBOpenDBRequest
      r.onsuccess = () => ok(r.result)
      r.onerror = () => ko(r.error)
    })
    const t = db.transaction(['config', 'images', 'sons', 'journal'])
    const lire = (r: IDBRequest) => new Promise<any>((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error) })
    const c = await lire(t.objectStore('config').get('configuration'))
    const sortie = {
      version: await lire(t.objectStore('config').get('version')),
      images: await lire(t.objectStore('images').getAllKeys()),
      sons: await lire(t.objectStore('sons').getAllKeys()),
      tailles: (await lire(t.objectStore('images').getAll())).map((b: Blob) => b.size),
      maman: c?.contextes[0].pages[0].buttons.find((b: any) => b.id === 'maman') ?? null,
      contextes: c?.contextes.map((x: any) => x.name),
      caches: c?.contextes[0].pages[0].buttons.filter((b: any) => b.hidden).map((b: any) => b.id).join(','),
      journal: (await lire(t.objectStore('journal').getAllKeys())).length,
    }
    db.close()
    return sortie
  })
}

async function attendreLaGrille(page: Page) {
  await expect(page.locator('[data-case]')).toHaveCount(13)
}

/** L'absence d'un effacement ne se guette pas : on laisse au démarrage le temps de faire son ménage. */
const laisserPasserLeMenage = (page: Page) => page.waitForTimeout(1500)

async function demarrer(s: Serveur, a: Appareil, avant?: () => Promise<void>) {
  const page = await a.ouvrir()
  await avant?.()
  await page.goto(s.adresse); await attendreLaGrille(page)
  return page
}

/** Une famille qui a travaillé : un contexte renommé, la photo et la voix de maman. */
async function famille(page: Page) {
  await ajouterPhotoPersonnalisee(page, 'maman'); await ajouterSonPersonnalise(page, 'maman')
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result) })
    const t = db.transaction('config', 'readwrite'); const m = t.objectStore('config')
    m.get('configuration').onsuccess = (e: any) => { const c = e.target.result; c.contextes[0].name = 'Chez nous'; m.put(c, 'configuration') }
    await new Promise<void>((ok) => { t.oncomplete = () => ok() }); db.close()
  })
  await page.reload(); await attendreLaGrille(page)
  await expect.poll(async () => (await base(page)).maman?.image_id).toBe('perso/maman')
}

async function deuxPages(s: Serveur, a: Appareil) {
  const premiere = await demarrer(s, a); await famille(premiere)
  const seconde = await a.contexte.newPage(); a.surveiller(seconde)
  await seconde.goto(s.adresse); await attendreLaGrille(seconde)
  return { premiere, seconde }
}

async function basculerUnMot(page: Page, mot: string) {
  await ouvrirEspaceParents(page)
  await page.locator(`[data-case-parent="${mot}"]`).click()
  await fermerEspaceParents(page)
}

function enFamille(avant: Etat, apres: Etat, dit: string) {
  expect(apres.images, `${dit} : la photo de maman a disparu`).toEqual(avant.images)
  expect(apres.sons, `${dit} : la voix de maman a disparu`).toEqual(avant.sons)
  expect(apres.tailles, `${dit} : la photo de maman a été remplacée`).toEqual(avant.tailles)
  expect(apres.maman?.image_id, `${dit} : maman n a plus sa photo dans les mots`).toBe(avant.maman?.image_id)
  expect(apres.contextes, `${dit} : les mots de la famille ont été remplacés par la démo`).toEqual(avant.contextes)
}

async function sauvegarder(page: Page) {
  await ouvrirOngletSauvegarde(page)
  const [telechargement] = await Promise.all([page.waitForEvent('download'), page.locator('[data-sauvegarder]').click()])
  const octets = readFileSync((await telechargement.path())!)
  await page.locator('[data-fermer-compte-rendu]').click()
  return octets
}

async function sauvegardeAvecLaPhoto(page: Page) {
  const fichier = await sauvegarder(page)
  expect(Object.keys(unzipSync(new Uint8Array(fichier))), 'la sauvegarde de départ n a pas la photo de maman').toContain('images/perso/maman.png')
  return fichier
}

async function restaurer(page: Page, octets: Buffer) {
  await page.locator('[data-fichier-restauration]').setInputFiles({ name: 'a.obz', mimeType: 'application/octet-stream', buffer: octets })
  await page.locator('[data-confirmer-restauration]').click()
}

/** La sauvegarde d'une tablette neuve : sans photo ni voix de la famille. */
async function sauvegardeVierge(s: Serveur, neufAppareil: () => Promise<Appareil>) {
  const neuf = await neufAppareil()
  const page = await demarrer(s, neuf)
  await ouvrirEspaceParents(page)
  return sauvegarder(page)
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

test('P1 : première ouverture de la base en erreur, la famille garde ses mots', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a); await famille(page)
  const avant = await base(page)

  // une VersionError réelle, une seule fois : la base existe en 5 et on la demande en 1
  await a.contexte.addInitScript(() => {
    if (sessionStorage.getItem('deja')) return
    sessionStorage.setItem('deja', '1')
    const vrai = IDBFactory.prototype.open; let n = 0
    IDBFactory.prototype.open = function (nom: string, v?: number) { return vrai.call(this, nom, n++ === 0 ? 1 : v) }
  })
  await page.reload(); await attendreLaGrille(page); await laisserPasserLeMenage(page)
  enFamille(avant, await base(page), 'après l ouverture ratée')

  await page.reload(); await attendreLaGrille(page); await laisserPasserLeMenage(page)
  enFamille(avant, await base(page), 'après la relance')
})

test('P2 : première lecture de la configuration en erreur, la famille garde ses mots', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a); await famille(page)
  const avant = await base(page)

  await a.contexte.addInitScript(() => {
    if (sessionStorage.getItem('deja')) return
    sessionStorage.setItem('deja', '1')
    const vrai = IDBObjectStore.prototype.get; let n = 0
    IDBObjectStore.prototype.get = function (c: any) {
      if (c === 'configuration' && n++ === 0) throw new DOMException('Connection to Indexed Database server lost', 'UnknownError')
      return vrai.call(this, c)
    }
  })
  await page.reload(); await attendreLaGrille(page); await laisserPasserLeMenage(page)

  const apres = await base(page)
  enFamille(avant, apres, 'après la lecture ratée')
  expect(apres.version, 'le numéro d écriture a bougé : la démo a été écrite').toBe(avant.version)
})

test('P3 : connexion fermée en cours de session, les gestes des parents s enregistrent quand même', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a, async () => {
    await a.contexte.addInitScript(() => {
      const vrai = IDBFactory.prototype.open; (window as any).demandes = []
      IDBFactory.prototype.open = function (...args: any[]) { const r = (vrai as any).apply(this, args); (window as any).demandes.push(r); return r }
    })
  })
  await famille(page)
  const avant = await base(page)
  await page.evaluate(() => (window as any).demandes.forEach((r: any) => r.result?.close()))

  await ouvrirEspaceParents(page)
  for (const mot of ['loki', 'venum', 'douche']) {
    await page.locator(`[data-case-parent="${mot}"]`).click()
    await expect(page.locator('[data-erreur-enregistrement]'), `le geste sur ${mot} a été refusé après la coupure`).toHaveCount(0)
  }
  await expect.poll(async () => (await base(page)).caches, { message: 'les trois gestes ne sont pas tous en base' }).not.toBe(avant.caches)
  const apres = (await base(page)).caches.split(',')
  for (const mot of ['loki', 'venum', 'douche']) {
    expect(apres.includes(mot) !== avant.caches.split(',').includes(mot), `la bascule de ${mot} n est pas en base`).toBe(true)
  }
})

test('P4 : page dépassée, un mot supprimé ne coûte pas sa photo et sa voix', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const { premiere, seconde } = await deuxPages(s, a)
  const avant = await base(premiere)
  await basculerUnMot(premiere, 'loki')

  await ouvrirEspaceParents(seconde)
  await seconde.locator('[data-modifier-case="maman"]').click()
  await seconde.locator('[data-demander-suppression]').click(); await seconde.locator('[data-confirmer-suppression]').click()
  await expect(seconde.locator('[data-erreur-enregistrement]'), 'la page en retard ne dit pas qu elle n a rien enregistré').toBeVisible()
  await fermerEspaceParents(seconde); await laisserPasserLeMenage(seconde)

  const apres = await base(premiere)
  expect(apres.images, 'la photo de maman a disparu').toEqual(avant.images)
  expect(apres.sons, 'la voix de maman a disparu').toEqual(avant.sons)
  expect(apres.maman, 'maman a disparu des mots d une page à jour').not.toBeNull()
})

test('P5 : page dépassée, une photo changée ne remplace pas celle de maman', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const { premiere, seconde } = await deuxPages(s, a)
  const avant = await base(premiere)
  await basculerUnMot(premiere, 'loki')

  await ouvrirEspaceParents(seconde)
  await seconde.locator('[data-modifier-case="maman"]').click()
  await seconde.locator('[data-champ-photo-galerie]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: PNG })
  await expect(seconde.locator('[data-apercu-photo]')).toBeVisible()
  await seconde.locator('[data-enregistrer-case]').click()
  await expect(seconde.locator('[data-erreur-enregistrement]'), 'la page en retard ne dit pas qu elle n a rien enregistré').toBeVisible()

  expect((await base(premiere)).tailles, 'la photo de maman a été remplacée par une page en retard').toEqual(avant.tailles)
})

test('P6 : page dépassée, une restauration ne change rien et reste chez les parents', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const fichier = await sauvegardeVierge(s, () => neufAppareil())
  const { premiere, seconde } = await deuxPages(s, a)
  const avant = await base(premiere)
  await basculerUnMot(premiere, 'loki')
  const apresLeGeste = await base(premiere)

  await ouvrirEspaceParents(seconde); await ouvrirOngletSauvegarde(seconde)
  await restaurer(seconde, fichier)
  await expect(seconde.locator('[data-erreur-enregistrement]'), 'la restauration ratée ne le dit pas').toBeVisible()

  const apres = await base(premiere)
  expect(apres.images, 'la photo de maman a disparu').toEqual(avant.images)
  expect(apres.sons, 'la voix de maman a disparu').toEqual(avant.sons)
  expect(apres, 'la restauration ratée a quand même changé la base').toEqual(apresLeGeste)
  expect(await seconde.locator('[data-ecran]').count(), 'l écran de l enfant s affiche alors que rien n est restauré').toBe(0)
})

test('P7 : tout effacer puis restaurer dans une page, une autre page à jour ne l écrase pas', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const { premiere, seconde } = await deuxPages(s, a)
  await ouvrirEspaceParents(premiere)
  for (let i = 0; i < 6; i++) { await premiere.locator('[data-case-parent="loki"]').click(); await expect.poll(async () => (await base(premiere)).version).toBeGreaterThan(i) }
  await fermerEspaceParents(premiere)
  await ouvrirEspaceParents(premiere)
  const fichier = await sauvegarder(premiere)
  await seconde.reload(); await attendreLaGrille(seconde)

  await premiere.locator('[data-demander-effacement]').click(); await premiere.locator('[data-confirmer-effacement]').click()
  await expect.poll(async () => (await base(premiere)).images).toEqual([])
  await restaurer(premiere, fichier)
  await expect(premiere.locator('[data-ecran]')).toBeVisible()
  const justeRestauree = (await base(premiere)).caches
  await ouvrirEspaceParents(premiere); await premiere.locator('[data-case-parent="venum"]').click()
  await expect.poll(async () => (await base(premiere)).caches).not.toBe(justeRestauree)
  const restauree = await base(premiere)

  await ouvrirEspaceParents(seconde); await seconde.locator('[data-case-parent="douche"]').click()

  await expect(seconde.locator('[data-erreur-enregistrement]'), 'la page en retard ne dit pas qu elle n a rien enregistré').toBeVisible()
  expect(await base(premiere), 'la restauration a été écrasée par une page plus ancienne').toEqual(restauree)
})

test('P8 : une version prête pendant une restauration ne recharge pas avant la fin de l écriture', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a); await attendreInstallation(page); await famille(page)
  await ouvrirEspaceParents(page)
  const fichier = await sauvegarder(page)
  const dansLeFichier = (await base(page)).caches

  for (let essai = 1; essai <= 6; essai++) {
    await page.locator('[data-onglet="mots"]').click()
    await page.locator('[data-case-parent="loki"]').click()
    await expect.poll(async () => (await base(page)).caches).not.toBe(dansLeFichier)
    await page.locator('[data-onglet="sauvegarde"]').click()
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')))
    await restaurer(page, fichier)
    const apres = await expect.poll(
      () => base(page).then((e) => e.caches, () => null),
      { message: `essai ${essai} : la restauration n est pas en base, le rechargement est passé avant`, timeout: 8000 },
    ).toBe(dansLeFichier).then(() => true, () => false)
    expect(apres, `essai ${essai} : la restauration a été perdue par le rechargement`).toBe(true)
    await attendreLaGrille(page)
    await ouvrirEspaceParents(page)
  }
})

test('P9 : écriture refusée (place pleine), un mot supprimé garde sa photo et sa voix', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a); await famille(page)
  const avant = await base(page)
  await ouvrirEspaceParents(page)
  await page.evaluate(() => {
    const vrai = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (x: any, c: any) {
      if (this.name === 'config') throw new DOMException('plein', 'QuotaExceededError')
      return vrai.call(this, x, c)
    }
  })
  await page.locator('[data-modifier-case="maman"]').click()
  await page.locator('[data-demander-suppression]').click(); await page.locator('[data-confirmer-suppression]').click()
  await expect(page.locator('[data-erreur-enregistrement]'), 'le refus n est pas dit au parent').toBeVisible()
  await fermerEspaceParents(page); await laisserPasserLeMenage(page)

  const apres = await base(page)
  expect(apres.images, 'la photo de maman a disparu').toEqual(avant.images)
  expect(apres.sons, 'la voix de maman a disparu').toEqual(avant.sons)
  expect(apres.maman, 'maman a disparu des mots malgré le refus').not.toBeNull()
})

test('P10 : une autre page demande la version suivante de la base, celle-ci s écarte', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a); await famille(page)
  const autre = await a.contexte.newPage(); a.surveiller(autre)
  await autre.addInitScript(() => {
    const vrai = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (nom: string, v?: number) { return vrai.call(this, nom, v === 5 ? 6 : v) }
  })
  await autre.goto(s.adresse)

  await expect(autre.locator('[data-case]'), 'la seconde page reste sans cases : la première bloque la base').toHaveCount(13, { timeout: 6000 })
})

test('P11 : base illisible, la démo s affiche, rien ne s écrit, et le parent est prévenu', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a); await famille(page)
  const avant = await base(page)

  // toute ouverture versionnée échoue (VersionError), la lecture sans version de `base` passe
  await a.contexte.addInitScript(() => {
    const vrai = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (nom: string, v?: number) { return v === undefined ? vrai.call(this, nom) : vrai.call(this, nom, 1) }
  })
  await page.reload()
  await attendreLaGrille(page)

  await page.locator('[data-case="maman"]').click()
  await ouvrirEspaceParents(page)
  await page.locator('[data-modifier-case="maman"]').click()
  await page.locator('[data-champ-photo-galerie]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.locator('[data-apercu-photo]')).toBeVisible()
  await page.locator('[data-enregistrer-case]').click()
  await laisserPasserLeMenage(page)

  const apres = await base(page)
  enFamille(avant, apres, 'pendant que la base était illisible')
  expect(apres.journal, 'le journal a écrit dans une base illisible').toBe(avant.journal)
  expect(apres.version).toBe(avant.version)
  await expect(page.locator('[data-depot-illisible]'), 'le parent n est pas prévenu que rien ne s enregistre').toBeVisible()
  await expect(page.locator('[data-erreur-enregistrement]'), 'le geste refusé ne dit pas pourquoi').toContainText("n'arrive pas à ouvrir vos mots")

  // une sauvegarde faite maintenant ne contiendrait pas les mots de la famille
  await ouvrirOngletSauvegarde(page)
  await expect(page.locator('[data-sauvegarder]'), 'la sauvegarde d une base illisible reste possible').toBeDisabled()
  await expect(page.locator('[data-sauvegarde-impossible]')).toBeVisible()
  await fermerEspaceParents(page)
  await expect(page.locator('[data-sauvegarder-rappel]'), 'le rappel de sauvegarde s est ouvert').toHaveCount(0)
})

/** Garde les images occupées : une écriture qui les touche attend la fin du verrou. */
async function verrouillerLesImages(page: Page, ms: number) {
  await page.evaluate((duree) => new Promise<void>((ok) => {
    const r = IDBFactory.prototype.open.call(indexedDB, 'mes-mots') as IDBOpenDBRequest
    r.onsuccess = () => {
      const t = r.result.transaction(['images', 'sons'], 'readwrite'); const fin = performance.now() + duree
      const tourne = () => { t.objectStore('images').count().onsuccess = () => { if (performance.now() < fin) tourne(); else r.result.close() } }
      tourne(); ok()
    }
  }), ms)
}

test('P12 : une restauration puis une bascule, l écran et la base portent les deux, photos comprises', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a); await famille(page)
  await ouvrirEspaceParents(page)
  const fichier = await sauvegardeAvecLaPhoto(page)
  const dansLeFichier = await base(page)
  await page.locator('[data-demander-effacement]').click(); await page.locator('[data-confirmer-effacement]').click()
  await expect.poll(async () => (await base(page)).images).toEqual([])

  await page.locator('[data-fichier-restauration]').setInputFiles({ name: 'a.obz', mimeType: 'application/octet-stream', buffer: fichier })
  await page.locator('[data-confirmer-restauration]').waitFor()
  await verrouillerLesImages(page, 900)
  await page.locator('[data-confirmer-restauration]').click()

  // pendant l'attente, le parent ne peut plus rien toucher et le message le dit
  await expect(page.locator('[data-remplacement-en-cours]')).toHaveText("Enregistrement en cours. Ne fermez pas l'application.")
  await expect(page.locator('[data-espace-parents]')).toHaveAttribute('inert', '')
  await expect(page.locator('[data-onglet="mots"]').click({ timeout: 400, trial: true }), 'l espace parents répond pendant la restauration').rejects.toThrow()
  // un geste qui passerait quand même (clavier, lecteur d'écran) ne doit rien écraser
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-onglet="mots"]')?.click())

  await attendreLaGrille(page)
  await laisserPasserLeMenage(page)
  const apres = await base(page)
  enFamille(dansLeFichier, apres, 'après la restauration')
  await page.reload(); await attendreLaGrille(page)
  enFamille(dansLeFichier, await base(page), 'après la relance')
  await expect(page.locator('[data-case="maman"] img'), 'maman n a plus son visage à l écran').toBeVisible()
})

test('P13 : une photo puis une bascule, la photo et la bascule sont gardées après relance', async ({ neufAppareil, neufServeur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil()
  const page = await demarrer(s, a)
  await ouvrirEspaceParents(page)
  await page.locator('[data-modifier-case="papa"]').click()
  await page.locator('[data-champ-photo-galerie]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.locator('[data-apercu-photo]')).toBeVisible()
  await verrouillerLesImages(page, 900)
  await page.locator('[data-enregistrer-case]').click()
  await page.locator('[data-case-parent="loki"]').click()

  await expect.poll(async () => (await base(page)).caches, { message: 'la bascule a été perdue' }).not.toContain('loki')
  await laisserPasserLeMenage(page)
  const etat = await base(page)
  expect(etat.images, 'la photo de papa a disparu').toContain('papa')
  await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(14)
  const relance = await base(page)
  expect(relance.images, 'la photo de papa a disparu à la relance').toContain('papa')
  expect(relance.caches, 'la bascule a disparu à la relance').not.toContain('loki')
  await ouvrirEspaceParents(page)
  await expect(page.locator('[data-case-parent="papa"] img'), 'papa n a plus sa photo à l écran').toBeVisible()
})

test('P14 : valeur illisible pour de bon, la restauration du fichier remet la famille en route', async ({ neufAppareil, neufServeur, moteur }) => {
  test.skip(moteur === 'webkit', 'les fichiers de valeurs se rangent autrement dans WebKit')
  const s = await neufServeur('a'); const a = await neufAppareil(); let page = await demarrer(s, a); await famille(page)
  await modifierConfiguration(page, `c.contextes[0].pages[0].bourrage=Array.from({length:40000},()=>crypto.randomUUID().slice(0,8)).join('')`)
  await page.reload(); await attendreLaGrille(page)
  await ouvrirEspaceParents(page)
  const fichier = await sauvegardeAvecLaPhoto(page)
  await page.waitForTimeout(800); await a.fermer()
  const dossier = join(a.profil, 'Default/IndexedDB')
  for (const d of readdirSync(dossier)) if (d.endsWith('.blob')) rmSync(join(dossier, d), { recursive: true })

  page = await a.ouvrir(); await page.goto(s.adresse)
  await attendreLaGrille(page)
  await ouvrirEspaceParents(page)
  await expect(page.locator('[data-depot-illisible]'), 'la base abîmée n est pas annoncée').toBeVisible()
  await ouvrirOngletSauvegarde(page)
  await restaurer(page, fichier)
  await expect(page.locator('[data-ecran]'), 'la restauration d une base abîmée a été refusée').toBeVisible()

  await page.reload(); await attendreLaGrille(page)
  const apres = await base(page)
  expect(apres.contextes?.[0], 'les mots du fichier ne sont pas revenus').toBe('Chez nous')
  expect(apres.images, 'la photo de maman n est pas revenue').toContain('maman')
  await ouvrirEspaceParents(page)
  await expect(page.locator('[data-depot-illisible]'), 'le bandeau est resté après la restauration').toHaveCount(0)
})

test('P15 : place pleine, tout effacer vide d abord la base, la démo est semée au démarrage suivant', async ({ neufAppareil, neufServeur, moteur }) => {
  test.skip(moteur === 'webkit', 'le quota ne se règle que par le protocole de Chromium')
  test.setTimeout(200_000)
  const s = await neufServeur('a'); const a = await neufAppareil(); const page = await demarrer(s, a); await famille(page)
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result) })
    const o = new Uint8Array(8e6); for (let i = 0; i < o.length; i += 65536) crypto.getRandomValues(o.subarray(i, i + 65536))
    const t = db.transaction('images', 'readwrite'); t.objectStore('images').put(new Blob([o], { type: 'image/png' }), 'maman')
    await new Promise((ok) => { t.oncomplete = ok }); db.close()
  })
  const cdp = await a.contexte.newCDPSession(page)
  await page.waitForTimeout(1000)
  const usage = (await page.evaluate(() => navigator.storage.estimate())).usage!
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: s.origine, quotaSize: usage + 3000 })
  // le navigateur ne relit son quota que de temps en temps : on lui laisse le temps
  await page.waitForTimeout(40_000)
  await page.reload(); await attendreLaGrille(page)

  await ouvrirEspaceParents(page)
  await page.locator('[data-case-parent="loki"]').click()
  await expect(page.locator('[data-erreur-enregistrement]'), 'la place pleine n est pas dite avec ses mots').toContainText("n'a plus de place")

  await ouvrirOngletSauvegarde(page)
  await page.locator('[data-demander-effacement]').click(); await page.locator('[data-confirmer-effacement]').click()
  // Mesuré : la première transaction (tout vider) passe à quota plein, la seconde (poser la démo)
  // échoue tant que le navigateur n'a pas rendu la place. Rien ne reste de la famille, et le
  // démarrage suivant sème la démo.
  await expect.poll(async () => (await base(page)).images, { message: 'tout effacer n a pas vidé les photos à quota plein' }).toEqual([])
  await page.reload(); await attendreLaGrille(page)
  const vide = await base(page)
  expect(vide.sons, 'les voix sont restées').toEqual([])
  expect(vide.contextes?.[0], 'la démo n a pas été semée au démarrage suivant').not.toBe('Chez nous')
})

test('P16 : une base qui ne répond plus est déclarée illisible, rien n est perdu', async ({ neufAppareil, neufServeur }) => {
  test.setTimeout(90_000)
  const s = await neufServeur('a'); const a = await neufAppareil(); const page = await a.ouvrir()
  await a.contexte.addInitScript(() => {
    const vrai = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (...x: any[]) {
      const q = (vrai as any).apply(this, x)
      if ((window as any).fige) for (const e of ['success', 'error']) q.addEventListener(e, (ev: Event) => ev.stopImmediatePropagation())
      else (window as any).ouvertes = [...((window as any).ouvertes ?? []), q]
      return q
    }
  })
  await page.goto(s.adresse); await attendreLaGrille(page)
  await famille(page)
  const avant = await base(page)
  await ouvrirEspaceParents(page)
  await page.evaluate(() => { (window as any).fige = true; (window as any).ouvertes.forEach((q: any) => q.result.close()) })

  await page.locator('[data-case-parent="loki"]').click()
  await expect(page.locator('[data-depot-illisible]'), 'la base muette n est jamais déclarée illisible').toBeVisible({ timeout: 25_000 })
  await expect(page.locator('[data-erreur-enregistrement]')).toContainText('ne répond plus')

  await page.reload(); await attendreLaGrille(page)
  enFamille(avant, await base(page), 'après une base muette')
})
