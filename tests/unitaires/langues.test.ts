import { describe, expect, it } from 'vitest'
import {
  changerDeLangue,
  graineDe,
  graineDeSecours,
  langueAuDemarrage,
  langueDesMotsDe,
  langueDuNavigateur,
  langueReglee,
  retenirLesLangues,
} from '../../src/domaine/langues'
import { toutesLesPlanches, type Configuration } from '../../src/domaine/planche'
import { livrerLesNouveautes } from '../../src/domaine/livraison'
import { replierSurLesMediasLivres } from '../../src/domaine/archive'
import { formaterTaille } from '../../src/domaine/taille'
import { langue } from '../../src/textes'

const cases = (configuration: Configuration) => toutesLesPlanches(configuration).flatMap((p) => p.buttons)

describe('la langue au premier lancement', () => {
  it.each([
    [['fr-CA', 'en'], 'fr'],
    [['en-GB', 'fr'], 'en'],
    [['de-DE', 'fr-FR'], 'fr'],
    [['de-DE', 'es'], 'en'],
    [[], 'en'],
  ])('%j donne %s', (langues, attendue) => {
    expect(langueDuNavigateur(langues)).toBe(attendue)
  })

  it('une langue déjà choisie passe avant celle de l appareil', () => {
    expect(langueAuDemarrage()).toBe('fr')
    retenirLesLangues('en', 'fr')
    expect(langueAuDemarrage()).toBe('en')
  })

  it('une tablette installée avant l anglais reste en français', () => {
    const { langue: _absente, ...avant } = graineDe('fr').reglages
    expect(langueReglee({ ...graineDe('fr'), reglages: avant })).toBe('fr')
  })
})

describe('les mots de secours, quand la base ne s ouvre pas', () => {
  const langues = (configuration: Configuration) => [langueReglee(configuration), langueDesMotsDe(configuration)]

  it('reprennent la langue des mots de la famille, pas celle des parents', () => {
    retenirLesLangues('en', 'fr')
    expect(langues(graineDeSecours(true))).toEqual(['en', 'fr'])
  })

  it('une tablette en service d avant l anglais reste en français, un appareil neuf suit le sien', () => {
    Object.defineProperty(navigator, 'languages', { value: ['de-DE'], configurable: true })
    expect(langues(graineDeSecours(true))).toEqual(['fr', 'fr'])
    expect(langues(graineDeSecours(false))).toEqual(['en', 'en'])
    expect(langues(graineDeSecours(true)), 'sa deuxième visite a déjà un service worker').toEqual(['en', 'en'])
    Object.defineProperty(navigator, 'languages', { value: ['fr-FR', 'fr'], configurable: true })
  })
})

describe('les mots anglais', () => {
  const anglaise = graineDe('en')

  it('gardent la place, l image, la couleur et le masquage des mots français', () => {
    const geometrie = (configuration: Configuration) =>
      cases(configuration).map(({ id, image_id, background_color, border_color, hidden }) =>
        JSON.stringify({ id, image_id, background_color, border_color, hidden }),
      )
    const prenoms = ['loki', 'venum']
    expect(geometrie(anglaise)).toEqual(
      geometrie(graineDe('fr')).filter((c) => !prenoms.includes(JSON.parse(c).id as string)),
    )
    expect(anglaise.contextes[0]!.pages[0]!.grid.order).toEqual([
      ['maman', 'papa', 'moi', 'doudou'],
      ['boire', 'manger', 'douche', 'chambre'],
      ['voiture', 'tablette', 'promenade', null],
      ['oui', 'non', null, 'pipi'],
    ])
  })

  it('ne demandent aucune voix livrée, elles parlent français', () => {
    expect(cases(anglaise).filter((c) => c.sound_id)).toEqual([])
  })

  it('ne contiennent aucun mot français', () => {
    const textes = [
      ...cases(anglaise).flatMap((c) => [c.label, c.vocalization, c.ext_mesmots_enchaine]),
      ...anglaise.contextes.map((c) => c.name),
      ...toutesLesPlanches(anglaise).map((p) => p.name),
    ]
    const francais = new Set(
      cases(graineDe('fr')).flatMap((c) => [c.label, c.vocalization]).concat(graineDe('fr').contextes.map((c) => c.name)),
    )
    expect(textes.filter((texte) => !texte || francais.has(texte) || /[éèàê]/i.test(texte))).toEqual([])
  })

  it('une voix perdue à la restauration ne retombe pas sur le MP3 français', () => {
    const [maison, ...autres] = anglaise.contextes
    const page = maison!.pages[0]!
    const avecVoix: Configuration = {
      ...anglaise,
      contextes: [
        { ...maison!, pages: [{ ...page, buttons: page.buttons.map((b) => (b.id === 'maman' ? { ...b, sound_id: 'perso/maman' } : b)) }] },
        ...autres,
      ],
    }
    const relue = replierSurLesMediasLivres(avecVoix, new Map())
    expect(cases(relue).find((c) => c.id === 'maman')!.sound_id).toBeUndefined()
  })

  it('la mise à jour suivante ne leur ajoute rien de français', () => {
    const livraison = livrerLesNouveautes(anglaise, graineDe(langueDesMotsDe(anglaise)))
    expect(livraison.ajoutes).toEqual([])
  })
})

describe('changer de langue', () => {
  it('les mots de la livraison, jamais touchés, suivent la langue', () => {
    const anglaise = changerDeLangue(graineDe('fr'), 'en')
    expect(langueDesMotsDe(anglaise)).toBe('en')
    expect(langueReglee(anglaise)).toBe('en')
    expect(changerDeLangue(anglaise, 'fr').contextes).toEqual(graineDe('fr').contextes)
  })

  it('un seul mot retouché, et tous les mots de la famille restent', () => {
    const famille = structuredClone(graineDe('fr'))
    famille.contextes[0]!.pages[0]!.buttons[0]!.label = 'MAMOUNE'
    const anglaise = changerDeLangue(famille, 'en')
    expect(anglaise.contextes).toEqual(famille.contextes)
    expect(anglaise.barre).toEqual(famille.barre)
    expect(langueReglee(anglaise)).toBe('en')
    expect(langueDesMotsDe(anglaise)).toBe('fr')
  })

  it('un mot masqué puis réaffiché n a pas changé les mots', () => {
    const famille = structuredClone(graineDe('fr'))
    const mot = famille.contextes[0]!.pages[0]!.buttons[0]!
    famille.contextes[0]!.pages[0]!.buttons[0] = { hidden: false, ...mot }
    expect(langueDesMotsDe(changerDeLangue(famille, 'en'))).toBe('en')
  })

  it('un mot supprimé après le changement ne revient pas à la mise à jour suivante', () => {
    const anglaise = livrerLesNouveautes(graineDe('en'), graineDe('en')).configuration
    const francaise = structuredClone(changerDeLangue(anglaise, 'fr'))
    const page = francaise.contextes[0]!.pages[0]!
    page.buttons = page.buttons.filter((b) => b.id !== 'loki')
    page.grid.order = page.grid.order.map((rangee) => rangee.map((id) => (id === 'loki' ? null : id)))
    expect(livrerLesNouveautes(francaise, graineDe('fr')).ajoutes).toEqual([])
  })

  it('une taille de fichier s écrit dans la langue choisie', () => {
    expect(formaterTaille(3.4 * 1024 * 1024)).toBe('3,4 Mo')
    langue.value = 'en'
    expect(formaterTaille(3.4 * 1024 * 1024)).toBe('3.4 MB')
  })
})
