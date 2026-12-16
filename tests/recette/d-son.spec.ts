import { test, expect, attendreInstallation, modifierConfiguration, versionAffichee, versionConstruite, versionDe } from './outils'
import type { Page } from '@playwright/test'

const sonde = () => {
  const jouer = HTMLMediaElement.prototype.play; const w = window as any
  w.__lectures = []
  // un seul élément sert à tous les mots : seule la dernière lecture peut encore parler
  HTMLMediaElement.prototype.play = function () {
    const audio = this
    const l: any = { src: audio.src, cree: performance.now(), joue: 0, x: { get paused() { return audio.paused || w.__lectures.at(-1) !== l } } }
    audio.addEventListener('playing', () => { const derniere = w.__lectures.at(-1); if (derniere) derniere.joue ||= performance.now() }, { once: true })
    w.__lectures.push(l); return jouer.call(audio)
  }
  window.addEventListener('pointerdown', () => (w.__pose = performance.now()), true)
  window.addEventListener('pointerup', () => (w.__leve = performance.now()), true)
}
async function voixFamille(page: Page, idCase: string, source: string | null) {
  await page.evaluate(async ({ idCase, source }) => {
    const blob = source ? await (await fetch(source)).blob() : new Blob([new Uint8Array(900).fill(7)], { type: 'audio/webm' })
    const base = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result) })
    await new Promise<void>((ok) => {
      const t = base.transaction(['sons', 'config'], 'readwrite'); t.objectStore('sons').put(blob, idCase)
      const l = t.objectStore('config').get('configuration')
      l.onsuccess = () => {
        for (const b of l.result.contextes.flatMap((c: any) => c.pages).flatMap((p: any) => p.buttons)) if (b.id === idCase) b.sound_id = `perso/${idCase}`
        t.objectStore('config').put(l.result, 'configuration')
      }
      t.oncomplete = () => ok()
    }); base.close()
  }, { idCase, source })
}
const mediane = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!

for (const [nom, ralenti] of [['machine normale', 1], ['processeur ralenti x4', 4]] as const) {
  test(`D15 : délai entre le doigt et le son, 30 appuis, ${nom}`, async ({ neufAppareil, neufServeur, moteur }) => {
    test.skip(moteur === 'webkit' && ralenti > 1, 'ralentir le processeur passe par CDP')
    const s = await neufServeur('a'); const a = await neufAppareil(); let page = await a.ouvrir()
    await a.contexte.addInitScript(sonde)
    await page.goto(s.adresse); await attendreInstallation(page); await voixFamille(page, 'papa', '/sons/papa.mp3'); await page.reload()
    await expect(page.locator('[data-case]')).toHaveCount(13)
    if (ralenti > 1) await (await a.contexte.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: ralenti })
    const mots = ['maman', 'papa', 'boire', 'manger', 'voiture', 'oui']
    const livres: number[] = []; const famille: number[] = []; const depuisPose: number[] = []
    for (let i = 0; i < 30; i++) {
      const mot = mots[i % mots.length]!
      const n = await page.evaluate(() => (window as any).__lectures.length)
      await page.locator(`[data-case="${mot}"]`).click({ delay: 60 })
      const m = await page.waitForFunction((n) => { const w = window as any; const l = w.__lectures[n]; return l?.joue ? { lever: l.joue - w.__leve, pose: l.joue - w.__pose } : false }, n, { timeout: 5000, polling: 5 })
      const v = (await m.jsonValue()) as { lever: number; pose: number }
      ;(mot === 'papa' ? famille : livres).push(v.lever); depuisPose.push(v.pose)
      await page.waitForTimeout(120)
    }
    const f = (v: number[]) => `médiane ${mediane(v).toFixed(0)} ms, pire ${Math.max(...v).toFixed(0)} ms`
    console.log(`${moteur} ${nom} : MP3 livrés ${f(livres)} ; voix de la famille ${f(famille)} ; depuis la pose du doigt (60 ms d appui) ${f(depuisPose)}`)
    expect(mediane([...livres, ...famille])).toBeLessThan(150)
  })
}

test('D15 : appuis répétés, appui long, deux doigts, mot coupé', async ({ neufAppareil, neufServeur, moteur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil(); const page = await a.ouvrir()
  await a.contexte.addInitScript(sonde)
  await page.goto(s.adresse); await attendreInstallation(page); await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
  const nb = () => page.evaluate(() => (window as any).__lectures.length)
  const quiParle = () => page.evaluate(() => (window as any).__lectures.filter((l: any) => !l.x.paused).map((l: any) => l.src.split('/').pop()))
  for (let i = 0; i < 10; i++) await page.locator('[data-case="boire"]').click({ noWaitAfter: true })
  await page.waitForTimeout(300)
  const repetes = await nb()
  await page.waitForTimeout(1500)
  let n = await nb(); await page.locator('[data-case="oui"]').click({ delay: 2500 }); await page.waitForTimeout(200)
  const long = (await nb()) - n
  await page.waitForTimeout(1500); n = await nb()
  await page.evaluate(() => {
    const ev = (t: string, sel: string, id: number) => document.querySelector(sel)!.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: id, pointerType: 'touch', isPrimary: id === 5, ...(() => { const b = document.querySelector(sel)!.getBoundingClientRect(); return { clientX: b.x + 20, clientY: b.y + 20 } })() }))
    ev('pointerdown', '[data-case="maman"]', 5); ev('pointerdown', '[data-case="non"]', 6)
    ev('pointerup', '[data-case="maman"]', 5); ev('pointerup', '[data-case="non"]', 6)
  })
  await page.waitForTimeout(150)
  const deuxDoigts = { demandes: (await nb()) - n, parle: await quiParle() }
  await page.waitForTimeout(1500)
  await page.locator('[data-case="promenade"]').click(); await page.waitForTimeout(150); await page.locator('[data-case="non"]').click(); await page.waitForTimeout(80)
  const coupe = await quiParle()
  console.log(`${moteur} 10 appuis très rapides : ${repetes} lectures ; appui de 2,5 s : ${long} ; deux doigts : ${JSON.stringify(deuxDoigts)} ; coupé : ${coupe}`)
  expect(long).toBe(1); expect(deuxDoigts.parle).toEqual(['non.mp3']); expect(coupe).toEqual(['non.mp3'])
  expect(a.erreurs.filter((e) => !e.includes('interrupted') && !e.includes('AbortError'))).toEqual([])
})

for (const lent of [0, 40]) {
  test(`D15 : le dernier mot touché gagne, même après une voix de la famille (lecture du dépôt +${lent} ms)`, async ({ neufAppareil, neufServeur, moteur }) => {
    const s = await neufServeur('a'); const a = await neufAppareil(); const page = await a.ouvrir()
    await a.contexte.addInitScript(sonde)
    await page.goto(s.adresse); await attendreInstallation(page); await voixFamille(page, 'papa', '/sons/promenade.mp3')
    await page.addInitScript((lent) => {
      if (!lent) return
      const lire = IDBObjectStore.prototype.get
      IDBObjectStore.prototype.get = function (this: IDBObjectStore, cle: any) {
        const r = lire.call(this, cle); if (this.name !== 'sons') return r
        const ajouter = r.addEventListener.bind(r)
        r.addEventListener = ((t: string, f: any, o: any) => ajouter(t, t === 'success' ? (e: Event) => setTimeout(() => f.call(r, e), lent) : f, o)) as any
        return r
      } as any
    }, lent)
    await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13); await page.waitForTimeout(300)
    let inverses = 0
    for (let i = 0; i < 10; i++) {
      const parle = await page.evaluate(async () => {
        const w = window as any; w.__lectures.length = 0
        const toucher = (id: string, p: number) => { const n = document.querySelector(`[data-case="${id}"]`)!; const b = n.getBoundingClientRect(); for (const t of ['pointerdown', 'pointerup']) n.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: p, clientX: b.x + 20, clientY: b.y + 20 })) }
        toucher('papa', 5); toucher('non', 6)
        await new Promise((ok) => setTimeout(ok, 160))
        const r = w.__lectures.filter((l: any) => !l.x.paused).map((l: any) => (l.src.startsWith('blob:') ? 'papa' : 'non')).join('+')
        await new Promise((ok) => setTimeout(ok, 900)); return r
      })
      if (parle !== 'non') inverses++
    }
    const bande = await page.locator('[data-phrase-dite]').innerText()
    console.log(`${moteur} +${lent} ms : ${inverses} fois sur 10 la tablette dit PAPA alors que NON a été touché après ; la bande écrit « ${bande} »`)
    expect(inverses, 'le premier mot parle à la place du dernier touché').toBe(0)
  })
}

test('D15 : largeur de la fenêtre où l ordre des mots s inverse', async ({ neufAppareil, neufServeur, moteur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil(); const page = await a.ouvrir()
  await a.contexte.addInitScript(sonde)
  await page.goto(s.adresse); await attendreInstallation(page); await voixFamille(page, 'papa', '/sons/promenade.mp3'); await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
  const bilan: string[] = []
  for (const ralenti of moteur === 'chromium' ? [1, 4] : [1]) {
    if (moteur === 'chromium') await (await a.contexte.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: ralenti })
    for (const ecart of [1, 3, 6, 12, 25, 50]) {
      let inverses = 0
      for (let i = 0; i < 10; i++) inverses += await page.evaluate(async (ecart) => {
        const w = window as any; w.__lectures.length = 0
        const toucher = (id: string, p: number) => { const n = document.querySelector(`[data-case="${id}"]`)!; const b = n.getBoundingClientRect(); for (const t of ['pointerdown', 'pointerup']) n.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: p, clientX: b.x + 20, clientY: b.y + 20 })) }
        toucher('papa', 5); const t = performance.now(); await new Promise((ok) => setTimeout(ok, ecart)); w.__reel = performance.now() - t; toucher('non', 6)
        await new Promise((ok) => setTimeout(ok, 150)); const faux = w.__lectures.some((l: any) => !l.x.paused && l.src.startsWith('blob:'))
        await new Promise((ok) => setTimeout(ok, 500)); return faux ? 1 : 0
      }, ecart)
      bilan.push(`x${ralenti} ${ecart} ms : ${inverses}/10`)
    }
  }
  console.log(`${moteur} inversions selon l'écart entre les deux doigts : ${bilan.join(' ; ')}`)
})

test('D16 : voix de la famille illisible par cet appareil, la case doit s éteindre et laisser passer la mise à jour', async ({ neufAppareil, neufServeur, moteur }) => {
  const s = await neufServeur('a'); const a = await neufAppareil(); const page = await a.ouvrir()
  await page.goto(s.adresse); await attendreInstallation(page); await voixFamille(page, 'papa', null)
  await modifierConfiguration(page, 'c.reglages.enchainement = true'); await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
  await page.locator('[data-case="papa"]').click(); await page.locator('[data-case="papa"]').waitFor(); await page.waitForTimeout(4000)
  const allumee = await page.locator('[data-case="papa"].parle').count()
  await page.locator('[data-vider-phrase]').click()
  await page.locator('[data-case="papa"]').click(); await page.locator('[data-case="boire"]').click(); await page.waitForTimeout(1500)
  await page.evaluate(() => { const jouer = HTMLMediaElement.prototype.play; (window as any).__s = []; HTMLMediaElement.prototype.play = function () { (window as any).__s.push(this.src.slice(0, 5)); return jouer.call(this) } })
  await page.locator('[data-mots-poses]').click(); await page.waitForTimeout(3000)
  const relus = await page.evaluate(() => (window as any).__s)
  await page.locator('[data-vider-phrase]').click(); await page.waitForTimeout(300)
  await modifierConfiguration(page, 'c.reglages.enchainement = false'); await page.reload(); await expect(page.locator('[data-case]')).toHaveCount(13)
  await page.locator('[data-case="papa"]').click(); await page.waitForTimeout(1500)
  // le navigateur fait sa propre recherche après une relance et fusionnerait la nôtre avec elle
  await page.waitForTimeout(8000)
  s.dossier = versionDe('b')
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update())
  const aJour = await expect.poll(() => versionAffichee(page).catch(() => '?'), { timeout: 45_000 }).toBe(versionConstruite('b')).then(() => true, () => false)
  console.log(`${moteur} voix illisible : case encore allumée après 4 s ${allumee} ; relecture de PAPA BOIRE, sons lancés ${JSON.stringify(relus)} ; mise à jour passée ${aJour} ; console ${a.erreurs[0]}`)
  expect.soft(allumee, 'la case reste allumée sans parler').toBe(0)
  expect.soft(relus.length, 'la relecture s arrête au mot illisible').toBe(2)
  expect.soft(aJour, 'la mise à jour attend pour toujours').toBe(true)
})

for (const etat of ['moteur réel du test', 'aucune synthèse', 'voix anglaises seulement, erreur', 'la synthèse se tait sans rien dire'] as const) {
  test(`D16 : « J'ai mal » sans voix française (${etat})`, async ({ neufAppareil, neufServeur, moteur }) => {
    const s = await neufServeur('a'); const a = await neufAppareil(); const page = await a.ouvrir()
    await a.contexte.addInitScript((etat) => {
      if (etat === 'moteur réel du test') return
      const faux = { getVoices: () => [{ lang: 'en-US', name: 'en', localService: true, default: true }], cancel() {}, speak(u: any) { if (etat.includes('erreur')) setTimeout(() => u.onerror?.(new Event('error')), 30) }, addEventListener() {}, pending: false, speaking: false }
      if (etat === 'aucune synthèse') { delete (Window.prototype as any).speechSynthesis; delete (window as any).speechSynthesis }
      else Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: faux })
    }, etat)
    await page.goto(s.adresse); await attendreInstallation(page); await page.reload()
    await page.locator('[data-contexte="douleur"]').click(); await page.locator('[data-case="mal-tete"]').click(); await page.waitForTimeout(3000)
    const r = await page.evaluate(() => ({ synthese: typeof speechSynthesis, voix: typeof speechSynthesis === 'undefined' ? 0 : speechSynthesis.getVoices().length }))
    const allumee = await page.locator('[data-case="mal-tete"].parle').count()
    const bande = await page.locator('[data-phrase-dite]').innerText()
    const corps = await page.locator('body').innerText()
    console.log(`${moteur} ${etat} : ${JSON.stringify(r)} ; case allumée 3 s après ${allumee} ; bande « ${bande} » ; avertissement à l'écran ${/voix|son/i.test(corps)}`)
    expect(bande).toContain('mal à la tête')
    expect(allumee, 'la case reste allumée').toBe(0)
  })
}
