import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { etatDeLaVoix, LecteurAudio } from '../../src/domaine/lecteurAudio'
import { AudioFactice } from './audioFactice'

describe('lecteur audio', () => {
  beforeEach(() => {
    AudioFactice.reinitialiser()
    vi.stubGlobal('Audio', AudioFactice)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('joue le son demandé', () => {
    new LecteurAudio().jouer('/sons/oui.mp3', 'le mot')
    expect(AudioFactice.lectures).toEqual(['/sons/oui.mp3'])
  })

  it('coupe la phrase en cours quand une nouvelle commence', () => {
    // exigence EF-03. C'est le cœur du confort d'usage : l'enfant qui change d'avis
    // entend son nouveau mot tout de suite, il n'attend pas la fin du précédent.
    const lecteur = new LecteurAudio()
    lecteur.jouer('/sons/oui.mp3', 'le mot')
    lecteur.jouer('/sons/non.mp3', 'le mot')

    const [element, ...autres] = AudioFactice.creees
    expect(autres, 'chaque mot crée un élément que WebKit garde en mémoire').toEqual([])
    expect(AudioFactice.lectures).toEqual(['/sons/oui.mp3', '/sons/non.mp3'])
    expect(element!.paused).toBe(false)
  })

  it('un son préparé part sans être rechargé, depuis son début, et le suivant le coupe', () => {
    const lecteur = new LecteurAudio()
    lecteur.preparer(['/sons/oui.mp3', '/sons/non.mp3'])
    lecteur.preparer(['/sons/oui.mp3'])
    const [oui, non, ...autres] = AudioFactice.creees
    oui!.currentTime = 0.5
    lecteur.jouer('/sons/oui.mp3', 'Oui')
    expect([oui!.paused, oui!.currentTime]).toEqual([false, 0])
    lecteur.jouer('/sons/non.mp3', 'Non')
    expect([oui!.paused, non!.paused, autres]).toEqual([true, false, []])
  })

  it('une phrase relue ne fait parler que des éléments déjà touchés, seuls admis sur iOS', () => {
    const lecteur = new LecteurAudio()
    lecteur.preparer(['/sons/oui.mp3', '/sons/non.mp3'])
    const relire = (source: string) => lecteur.jouer(source, 'mot', undefined, () => undefined)
    lecteur.jouer('/sons/oui.mp3', 'Oui')
    relire('/sons/oui.mp3')
    expect(AudioFactice.creees.map((a) => a.paused), 'OUI a été touché').toEqual([false, true])
    relire('/sons/non.mp3')
    expect(AudioFactice.creees.map((a) => a.paused), 'NON ne l a jamais été').toEqual([true, true, false])
  })

  it('ne garde jamais plus de trente sons prêts, et libère ceux qu on oublie', () => {
    const lecteur = new LecteurAudio()
    const sources = Array.from({ length: 50 }, (_, i) => `/sons/${i}.mp3`)
    lecteur.preparer(sources)
    expect(AudioFactice.creees).toHaveLength(30)
    lecteur.oublier(sources)
    expect(AudioFactice.creees.filter((a) => a.src)).toEqual([])
  })

  it('un son mal préparé est rechargé', () => {
    const lecteur = new LecteurAudio()
    lecteur.preparer(['/sons/oui.mp3'])
    AudioFactice.creees[0]!.error = { code: 2 }
    lecteur.jouer('/sons/oui.mp3', 'Oui')
    expect(AudioFactice.creees.map((a) => a.paused)).toEqual([true, false])
  })

  it.each([
    ['la durée du fichier', 0.8, 800],
    ['une estimation quand l enregistrement annonce une durée infinie', Infinity, 750],
  ])('annonce le vrai départ du son, avec %s', (_, duree, attendue) => {
    const departs: number[] = []
    const lecteur = new LecteurAudio()
    lecteur.surDepart = (ms) => departs.push(ms)
    lecteur.jouer('/sons/oui.mp3', 'Je mange !')
    const element = AudioFactice.creees[0]!
    element.duration = duree
    expect(departs).toEqual([])
    element.onplaying!()
    expect(departs).toEqual([attendue])
  })

  it('un son illisible est dit par la voix de la tablette, une seule fois, et la case s éteint', async () => {
    const dites: any[] = []
    vi.stubGlobal('speechSynthesis', { speak: (p: any) => dites.push(p), cancel: () => undefined })
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    AudioFactice.refuseDeJouer = true
    const fins: string[] = []

    new LecteurAudio().jouer('/sons/absent.mp3', 'Je veux boire', () => fins.push('fin'))
    // le navigateur signale le même échec deux fois : par `error`, puis par le rejet de `play`
    AudioFactice.creees[0]!.onerror?.()
    await Promise.resolve()
    await Promise.resolve()

    expect(dites.map((p) => p.text)).toEqual(['Je veux boire'])
    dites[0].onend()
    expect(fins).toEqual(['fin'])
  })

  it('l échec tardif d un mot déjà remplacé ne coupe pas le suivant', async () => {
    const dites: string[] = []
    vi.stubGlobal('speechSynthesis', { speak: (p: any) => dites.push(p.text), cancel: () => undefined })
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} })
    const lecteur = new LecteurAudio()
    AudioFactice.refuseDeJouer = true
    lecteur.jouer('/sons/oui.mp3', 'Oui')
    AudioFactice.refuseDeJouer = false
    lecteur.jouer('/sons/non.mp3', 'Non')
    await Promise.resolve()
    await Promise.resolve()

    expect(dites, 'OUI a parlé par-dessus NON').toEqual([])
    expect(AudioFactice.creees[0]!.paused).toBe(false)
  })

  it('laisse une trace en console quand le son est illisible', async () => {
    AudioFactice.refuseDeJouer = true
    const trace = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    new LecteurAudio().jouer('/sons/absent.mp3', 'le mot')

    await vi.waitFor(() => expect(trace).toHaveBeenCalled())
    expect(String(trace.mock.calls[0]![0])).toContain('/sons/absent.mp3')
  })
})

describe('lecteur audio, son personnalisé de la famille (P8)', () => {
  beforeEach(() => {
    AudioFactice.reinitialiser()
    vi.stubGlobal('Audio', AudioFactice)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('joue un blob par une URL d objet', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:son-famille')

    new LecteurAudio().jouerBlob(new Blob(['un son']), 'le mot')

    expect(AudioFactice.lectures).toEqual(['blob:son-famille'])
  })

  it("libère l'URL d'objet quand une nouvelle lecture coupe la précédente", () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValueOnce('blob:a').mockReturnValueOnce('blob:b')
    const espionRevoke = vi.spyOn(URL, 'revokeObjectURL')

    const lecteur = new LecteurAudio()
    lecteur.jouerBlob(new Blob(['a']), 'le mot')
    lecteur.jouerBlob(new Blob(['b']), 'le mot')

    expect(espionRevoke).toHaveBeenCalledWith('blob:a')
  })

  it("libère l'URL d'objet quand un son livré coupe un son personnalisé", () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:a')
    const espionRevoke = vi.spyOn(URL, 'revokeObjectURL')

    const lecteur = new LecteurAudio()
    lecteur.jouerBlob(new Blob(['a']), 'le mot')
    lecteur.jouer('/sons/oui.mp3', 'le mot')

    expect(espionRevoke).toHaveBeenCalledWith('blob:a')
  })
})

describe('le volume choisi par le parent (P9)', () => {
  beforeEach(() => {
    AudioFactice.reinitialiser()
    vi.stubGlobal('Audio', AudioFactice)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('s applique au son suivant, sans bouton appliquer', () => {
    const lecteur = new LecteurAudio()

    lecteur.reglerVolume(0.4)
    lecteur.jouer('/sons/maman.mp3', 'le mot')

    expect(AudioFactice.creees.at(-1)!.volume).toBe(0.4)
  })

  it('s applique aussi à la voix enregistrée par la famille', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:voix')
    const lecteur = new LecteurAudio()

    lecteur.reglerVolume(0.4)
    lecteur.jouerBlob(new Blob(['voix']), 'le mot')

    expect(AudioFactice.creees.at(-1)!.volume).toBe(0.4)
  })

  it('rattrape le son déjà en cours, pour que le parent entende son réglage tout de suite', () => {
    const lecteur = new LecteurAudio()
    lecteur.jouer('/sons/maman.mp3', 'le mot')

    lecteur.reglerVolume(0.4)

    expect(AudioFactice.creees.at(-1)!.volume).toBe(0.4)
  })

  it('refuse une valeur hors bornes plutôt que de rendre la tablette muette', () => {
    const lecteur = new LecteurAudio()

    lecteur.reglerVolume(-3)
    lecteur.jouer('/sons/maman.mp3', 'le mot')

    expect(AudioFactice.creees.at(-1)!.volume).toBe(0)
  })
})

/** La phrase telle que le lecteur la manipule : les rappels du DOM réclament un évènement
 *  que personne ne lit ici, et le test n'a pas à en fabriquer un. */
type PhraseFactice = {
  text: string
  lang: string
  volume: number
  onend: (() => void) | null
  onerror: (() => void) | null
}

/** Synthèse fabriquée : retient ce qu'on lui demande de dire et les coupures. */
function syntheseFactice() {
  const dites: PhraseFactice[] = []
  const coupures: string[] = []
  return {
    dites,
    coupures,
    speak: (phrase: SpeechSynthesisUtterance) => dites.push(phrase as unknown as PhraseFactice),
    cancel: () => coupures.push('coupée'),
  }
}

describe('la voix de la tablette, faute de son enregistré', () => {
  let synthese: ReturnType<typeof syntheseFactice>

  beforeEach(() => {
    AudioFactice.reinitialiser()
    vi.stubGlobal('Audio', AudioFactice)
    synthese = syntheseFactice()
    vi.stubGlobal('speechSynthesis', synthese)
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      lang = ''
      volume = 1
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(public text: string) {}
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lit le texte en français, au volume réglé', () => {
    const lecteur = new LecteurAudio()
    lecteur.reglerVolume(0.4)

    lecteur.lireTexte("C'est moi l'enfant")

    expect(synthese.dites).toHaveLength(1)
    expect(synthese.dites[0]!.text).toBe("C'est moi l'enfant")
    expect(synthese.dites[0]!.lang).toBe('fr-FR')
    expect(synthese.dites[0]!.volume).toBe(0.4)
  })

  it('un mot enregistré coupe le texte en cours de lecture', () => {
    const lecteur = new LecteurAudio()
    lecteur.lireTexte('La promenade')

    lecteur.jouer('/sons/oui.mp3', 'le mot')

    expect(synthese.coupures).toHaveLength(1)
  })

  it('la coupure ne fait pas croire que le mot est fini', () => {
    // `cancel` émet `end` : sans couper le rappel, le halo de la case qu'on vient de
    // toucher s'éteindrait à la place de celui qu'on interrompt
    const lecteur = new LecteurAudio()
    const fins: string[] = []
    lecteur.lireTexte('La promenade', () => fins.push('promenade'))

    lecteur.lireTexte('La voiture', () => fins.push('voiture'))
    synthese.dites[0]!.onend?.()

    expect(fins).toEqual([])
  })

  it('une voix française absente compte comme une fin, sinon la case reste allumée', () => {
    const lecteur = new LecteurAudio()
    const fins: string[] = []
    lecteur.lireTexte('La promenade', () => fins.push('fin'))

    synthese.dites[0]!.onerror?.()

    expect(fins).toEqual(['fin'])
  })

  it('une synthèse muette laisse la case s éteindre, et une fin tardive ne compte pas deux fois', () => {
    vi.useFakeTimers()
    const fins: string[] = []
    new LecteurAudio().lireTexte('La promenade', () => fins.push('fin'))

    vi.advanceTimersByTime(2400)
    expect(fins).toEqual([])
    vi.advanceTimersByTime(200)
    expect(fins).toEqual(['fin'])
    expect(synthese.coupures, 'la voix partie en retard doit être entendue').toEqual([])

    synthese.dites[0]!.onend?.()
    expect(fins).toEqual(['fin'])
    vi.useRealTimers()
  })

  it('le mot suivant d une phrase attend une synthèse qui se réveille tard, mais pas pour toujours', () => {
    vi.useFakeTimers()
    const suites: string[] = []
    const lecteur = new LecteurAudio()
    lecteur.lireTexte('Maman', undefined, () => suites.push('réveillée'))
    vi.advanceTimersByTime(2600)
    expect(suites).toEqual([])
    synthese.dites[0]!.onend?.()
    expect(suites).toEqual(['réveillée'])

    lecteur.lireTexte('Papa', undefined, () => suites.push('muette'))
    vi.advanceTimersByTime(8100)
    expect(suites).toEqual(['réveillée', 'muette'])
    vi.useRealTimers()
  })

  it('une phrase longue garde la case vivante jusqu à sa fin', () => {
    vi.useFakeTimers()
    const fins: string[] = []
    new LecteurAudio().lireTexte('La promenade', () => fins.push('fin'))
    ;(synthese.dites[0] as any).onstart()

    vi.advanceTimersByTime(6000)
    expect(fins).toEqual([])
    vi.advanceTimersByTime(15_000)
    expect(fins).toEqual(['fin'])
    vi.useRealTimers()
  })

  it('sur un appareil sans synthèse, rend la main au lieu de laisser la case vivante', () => {
    vi.stubGlobal('speechSynthesis', undefined)
    const fins: string[] = []

    new LecteurAudio().lireTexte('La promenade', () => fins.push('fin'))

    expect(fins).toEqual(['fin'])
  })
})

describe('ce que le parent lit sur la voix de la tablette', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['aucune synthèse', undefined, 'absente'],
    ['liste vide, courant sur Android qui parle pourtant', [], 'inconnue'],
    ['anglais seulement', ['en-US'], 'autre-langue'],
    ['français du Canada', ['en-US', 'fr-CA'], 'presente'],
  ])('%s', (_, langues, attendu) => {
    vi.stubGlobal('speechSynthesis', langues && { getVoices: () => (langues as string[]).map((lang) => ({ lang })) })
    expect(etatDeLaVoix()).toBe(attendu)
  })
})
