import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, attendreInstallation, modifierConfiguration, versionDe, type Appareil } from './outils'
import { ouvrirEspaceParents, ouvrirOngletReglages, ouvrirOngletSauvegarde } from '../e2e/verrou'
import type { Page } from '@playwright/test'

const TOUT_REVELER = `
  for (const p of [...c.contextes.flatMap((x) => x.pages), c.barre]) for (const b of p.buttons) b.hidden = false`

async function imagesMortes(page: Page) {
  await expect.poll(() => page.evaluate(() => [...document.images].every((i) => i.complete))).toBe(true)
  return page.evaluate(() => ({
    total: document.images.length,
    mortes: [...document.images].filter((i) => i.naturalWidth === 0).map((i) => i.src),
  }))
}

/** Un appui réel par case : le son de chacune doit partir, durer et avancer. */
async function ecouterToutesLesCases(page: Page) {
  const resultats: { id: string; erreur: string | null; duree: number; avance: number }[] = []
  for (const id of await page.locator('[data-case]').evaluateAll((n) => n.map((x) => (x as HTMLElement).dataset.case!))) {
    const avant = await page.evaluate(() => (window as any).__lectures.length)
    await page.locator(`[data-case="${id}"]`).click()
    resultats.push({ id, ...(await page.evaluate(async (rang) => {
      const fin = performance.now() + 4000
      while (performance.now() < fin) {
        const a = (window as any).__lectures[rang] as HTMLAudioElement | undefined
        if (a && (a.error || a.currentTime > 0)) return { erreur: a.error?.message ?? null, duree: a.duration, avance: a.currentTime }
        await new Promise((ok) => setTimeout(ok, 15))
      }
      const a = (window as any).__lectures[rang] as HTMLAudioElement | undefined
      return { erreur: a ? `rien en 4 s (readyState ${a.readyState})` : 'aucun son demandé', duree: a?.duration ?? 0, avance: a?.currentTime ?? 0 }
    }, avant)) })
  }
  return resultats
}

async function preparer(a: Appareil) {
  const page = await a.ouvrir()
  await a.contexte.addInitScript(() => {
    const jouer = HTMLMediaElement.prototype.play
    ;(window as any).__lectures = []
    HTMLMediaElement.prototype.play = function () { (window as any).__lectures.push(this); return jouer.call(this) }
  })
  return page
}

for (const [version, prefixe] of [['a', '/'], ['a-pages', '/mes-mots/']] as const) {
  test(`A1 A4 ${prefixe} : serveur coupé, navigateur fermé puis rouvert, tout s'affiche et tout parle`, async ({ neufAppareil, neufServeur }) => {
    const serveur = await neufServeur(process.env.CASSER === 'A1' ? 'a-casse' : version, prefixe)
    const a = await neufAppareil()
    let page = await preparer(a)
    await page.goto(serveur.adresse)
    await attendreInstallation(page)
    await expect(page.locator('[data-case]')).toHaveCount(13)
    await modifierConfiguration(page, TOUT_REVELER)
    await a.fermer()
    await serveur.arreter()

    page = await preparer(a)
    await page.goto(serveur.adresse)
    await expect(page.locator('[data-grille="contexte"] [data-case]')).toHaveCount(16)
    const etats: Record<string, unknown> = {}
    const verifierImages = async (ecran: string) => {
      const r = await imagesMortes(page); etats[ecran] = r.total
      expect(r.mortes, `images mortes, ${ecran}`).toEqual([])
      expect(r.total, ecran).toBeGreaterThan(0)
    }
    await verifierImages('maison et impression')
    expect(await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts].map((f) => `${f.family} ${f.status}`)
    })).toEqual([expect.stringMatching(/Fredoka.* loaded/i)])

    const sons = await ecouterToutesLesCases(page)
    await page.locator('[data-contexte="exterieur"]').click()
    await expect(page.locator('[data-case="magasin"]')).toBeVisible()
    await verifierImages('extérieur')
    for (const s of await ecouterToutesLesCases(page)) if (!sons.some((x) => x.id === s.id)) sons.push(s)
    expect(sons.length, 'les 21 MP3 livrés').toBe(21)
    expect(sons.filter((s) => s.erreur || !(s.duree > 0) || !(s.avance > 0)), JSON.stringify(sons)).toEqual([])

    await page.locator('[data-contexte="douleur"]').click()
    await expect(page.locator('[data-case="mal-tete"]')).toBeVisible()
    await verifierImages("j'ai mal, page 1")
    await page.locator('[data-pagination] button').last().click()
    await expect(page.locator('[data-case="mal-yeux"]')).toBeVisible()
    await verifierImages("j'ai mal, page 2")

    await ouvrirEspaceParents(page)
    await verifierImages('espace parents')
    await ouvrirOngletReglages(page); await ouvrirOngletSauvegarde(page)
    await page.emulateMedia({ media: 'print' })
    await verifierImages('impression')
    await page.emulateMedia({ media: 'screen' })

    await modifierConfiguration(page, 'c.reglages.corpsAToucher = true')
    await page.reload()
    await page.locator('[data-contexte="douleur"]').click()
    await expect(page.locator('[data-silhouette]').first()).toBeVisible()
    await verifierImages('silhouettes')
    expect(serveur.journal.filter((l) => l.statut === 404)).toEqual([])
    console.log(`images par écran ${JSON.stringify(etats)} ; 21 sons lus, durée min ${Math.min(...sons.map((s) => s.duree)).toFixed(2)} s`)
    expect(a.erreurs).toEqual([])
  })
}

test('A2 : fichiers absents du précache, et ce que l appli demande vraiment au réseau', async ({ neufAppareil, neufServeur }) => {
  const dossier = versionDe('a')
  const tous = (readdirSync(dossier, { recursive: true }) as string[]).filter((f) => statSync(join(dossier, f)).isFile())
  const precache = [...readFileSync(join(dossier, 'sw.js'), 'utf8').matchAll(/url:"([^"]+)"/g)].map((m) => m[1]!)
  const absents = tous.filter((f) => !precache.includes(f)).sort()
  console.log('absents du précache :', absents.join(', '))
  expect(precache.filter((p) => !tous.includes(p))).toEqual([])
  const serveur = await neufServeur('a')
  const a = await neufAppareil()
  let page = await a.ouvrir()
  await page.goto(serveur.adresse); await attendreInstallation(page); await a.fermer()
  serveur.journal.length = 0
  page = await a.ouvrir()
  await page.goto(serveur.adresse)
  await expect(page.locator('[data-case]')).toHaveCount(13)
  await page.waitForTimeout(1500)
  const demandes = [...new Set(serveur.journal.map((l) => `${l.url} ${l.statut}`))]
  console.log('demandé au réseau à la relance :', demandes.join(', '))
  expect(absents.filter((f) => !/^(sw|workbox-.*)\.js$/.test(f)), 'un fichier utile manque hors ligne').toEqual([])
})

for (const n of [8, 40]) {
  test(`A3 : précache interrompu après ${n} réponses, puis reprise`, async ({ neufAppareil, neufServeur }) => {
    const serveur = await neufServeur('a')
    serveur.couperApres = n; serveur.retardMs = 10
    const a = await neufAppareil()
    let page = await a.ouvrir()
    await page.goto(serveur.adresse).catch(() => undefined)
    await page.waitForTimeout(2500)
    const interrompu = await page.evaluate(async () => ({
      actif: !!(await navigator.serviceWorker?.getRegistration())?.active,
    })).catch(() => ({ actif: false }))
    expect(interrompu.actif, 'un service worker incomplet s est activé').toBe(false)
    await a.fermer()
    serveur.couperApres = null; serveur.retardMs = 0
    await serveur.demarrer()
    page = await a.ouvrir()
    await page.goto(serveur.adresse)
    await attendreInstallation(page)
    await a.fermer(); await serveur.arreter()
    page = await a.ouvrir()
    await page.goto(serveur.adresse)
    await expect(page.locator('[data-case]')).toHaveCount(13)
    expect((await imagesMortes(page)).mortes).toEqual([])
  })
}

test('A4 : /mes-mots sans barre finale et lien profond, en ligne puis hors ligne', async ({ neufAppareil, neufServeur }) => {
  const serveur = await neufServeur('a-pages', '/mes-mots/')
  const a = await neufAppareil()
  let page = await a.ouvrir()
  const essayer = async (chemin: string) => {
    await page.goto(serveur.origine + chemin, { waitUntil: 'load' }).catch(() => undefined)
    return page.locator('[data-case]').first().waitFor({ timeout: 4000 }).then(() => 'appli', () => 'PAS appli')
  }
  const r: Record<string, string> = {}
  r['en ligne, première visite, /mes-mots'] = await essayer('/mes-mots')
  await page.goto(serveur.adresse); await attendreInstallation(page)
  r['en ligne, lien profond'] = await essayer('/mes-mots/une/page')
  await a.fermer(); await serveur.arreter()
  page = await a.ouvrir()
  r['hors ligne, /mes-mots/'] = await essayer('/mes-mots/')
  r['hors ligne, lien profond'] = await essayer('/mes-mots/une/page')
  r['hors ligne, /mes-mots/?source=x'] = await essayer('/mes-mots/?source=x')
  r['hors ligne, /mes-mots'] = await essayer('/mes-mots')
  console.log(JSON.stringify(r, null, 1))
  expect(r['en ligne, première visite, /mes-mots']).toBe('appli')
  expect(r['hors ligne, /mes-mots/']).toBe('appli')
  expect(r['hors ligne, lien profond']).toBe('appli')
})

test('A3 bis : réseau lent, combien de temps avant que l appli tienne hors ligne, et le dit-elle ?', async ({ neufAppareil, neufServeur, moteur }) => {
  const serveur = await neufServeur('a'); serveur.retardMs = 300
  const a = await neufAppareil(); const page = await a.ouvrir()
  await page.goto(serveur.adresse); await expect(page.locator('[data-case]')).toHaveCount(13)
  const visible = Date.now()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 100_000, intervals: [250] }).toBe(true)
  const pret = Date.now() - visible
  const texte = await page.locator('body').innerText()
  console.log(`${moteur} latence 300 ms : prête hors ligne ${(pret / 1000).toFixed(1)} s après l'affichage de la grille ; annoncé à l'écran : ${/hors ligne|prête/i.test(texte)}`)
})
