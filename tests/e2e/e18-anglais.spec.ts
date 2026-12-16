import { test, expect, type Page } from '@playwright/test'
import { en } from '../../src/textes/en'
import { configurationPersistee, ouvrirEspaceParents, ouvrirOngletReglages, ouvrirOngletSauvegarde } from './verrou'

/** La voix de synthèse, remplacée par un carnet : ce qu'on lui a demandé, et dans quelle langue. */
async function espionnerLaSynthese(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const dits: string[] = []
    Object.assign(window, { dits })
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak: (phrase: SpeechSynthesisUtterance) => dits.push(`${phrase.lang} ${phrase.text}`),
        cancel: () => {},
        getVoices: () => [{ lang: 'en-US' }],
      },
    })
  })
}
const dits = (page: Page) => page.evaluate(() => (window as unknown as { dits: string[] }).dits)

/** Tout ce qu'un parent peut lire ou se faire lire, textes cachés compris. */
async function textesFrancais(page: Page): Promise<string[]> {
  // sans accent ni article, « Boissons et nourriture » passait entre les mailles
  const phrases = Object.entries(en).filter(([fr, anglais]) => fr !== anglais).map(([fr]) => fr)
  return page.evaluate((connues) => {
    const textes: string[] = []
    const noeuds = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    while (noeuds.nextNode()) {
      const noeud = noeuds.currentNode
      const parent = noeud instanceof Element ? noeud : noeud.parentElement
      if (parent?.closest('[data-choix-langue], script, style')) continue
      if (noeud instanceof Element) {
        for (const nom of ['aria-label', 'title', 'placeholder', 'alt']) textes.push(noeud.getAttribute(nom) ?? '')
      } else textes.push(noeud.textContent ?? '')
    }
    return textes.filter((texte) => connues.includes(texte.trim()) || /[éèêàùçœ«»]|\b(le|la|les|un|une|des|vous|mots?|ici|sur|page de)\b/i.test(texte))
  }, phrases)
}

test.describe('E18 : sur un appareil en anglais', () => {
  test.use({ locale: 'en-GB' })
  test.beforeEach(async ({ page }) => {
    await espionnerLaSynthese(page)
    await page.goto('/')
    await expect(page.locator('[data-case]')).toHaveCount(13)
  })

  test('l enfant voit des mots anglais et la tablette les dit en anglais', async ({ page }) => {
    await expect(page.locator('[data-case="boire"]')).toContainText('DRINK')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('[data-ecran]')).toHaveAttribute('lang', 'en')

    await page.locator('[data-case="boire"]').click()

    await expect.poll(() => dits(page)).toEqual(['en-US Drink'])
    expect(await textesFrancais(page)).toEqual([])
  })

  test('aucun texte français dans les écrans des parents', async ({ page }) => {
    await page.locator('[data-case="boire"]').click()
    await ouvrirEspaceParents(page)
    expect(await textesFrancais(page)).toEqual([])

    await ouvrirOngletSauvegarde(page)
    expect(await textesFrancais(page)).toEqual([])
    await ouvrirOngletReglages(page)
    await expect(page.locator('[data-voix-francaise]')).toContainText('English voice')
    expect(await textesFrancais(page)).toEqual([])

    await page.locator('[data-onglet="mots"]').click()
    await page.locator('[data-modifier-case="boire"]').click()
    await expect(page.locator('[data-editeur-case]')).toBeVisible()
    expect(await textesFrancais(page)).toEqual([])
  })
})

test.describe('E18 : changer de langue', () => {
  test.beforeEach(async ({ page }) => {
    await espionnerLaSynthese(page)
    await page.goto('/')
    await expect(page.locator('[data-case="boire"]')).toContainText('BOIRE')
    await ouvrirEspaceParents(page)
  })

  const choisirLAnglais = async (page: Page) => {
    await ouvrirOngletReglages(page)
    await page.locator('[data-langue="en"]').click()
    await expect(page.locator('[data-fermer-parents]')).toHaveText('Done')
    await expect.poll(async () => ((await configurationPersistee(page)).reglages as { langue?: string }).langue).toBe('en')
    await page.reload()
  }

  test('sur les mots livrés : tout passe en anglais, et y reste au lancement suivant', async ({ page }) => {
    await choisirLAnglais(page)
    await expect(page.locator('[data-case="boire"]')).toContainText('DRINK')
  })

  test('sur les mots d une famille : seuls les textes des parents changent', async ({ page }) => {
    await page.locator('[data-case-parent="boire"]').click()
    await choisirLAnglais(page)

    await expect(page.locator('[data-case]')).toHaveCount(12)
    await expect(page.locator('[data-case="manger"]')).toContainText('MANGER')
    await expect(page.locator('[data-ecran]')).toHaveAttribute('lang', 'fr')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })
})
