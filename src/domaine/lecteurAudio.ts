import { langueDesMots, type Langue } from '../textes'

/**
 * Vrai si l'appareil sait lire un texte à voix haute. Faux sur une tablette sans moteur de
 * synthèse : l'éditeur le dit au parent plutôt que d'offrir un bouton sans effet.
 */
export function syntheseDisponible(): boolean {
  return typeof speechSynthesis !== 'undefined'
}

export type EtatDeLaVoix = 'absente' | 'autre-langue' | 'presente' | 'inconnue'

export function etatDeLaVoix(): EtatDeLaVoix {
  if (!syntheseDisponible()) return 'absente'
  const voix = speechSynthesis.getVoices()
  // Android répond souvent une liste vide alors qu'il parle très bien
  if (voix.length === 0) return 'inconnue'
  return voix.some((v) => v.lang.toLowerCase().startsWith(langueDesMots.value)) ? 'presente' : 'autre-langue'
}

/** Sans `start` passé ce délai, la synthèse est tenue pour muette : la case s'éteint. */
const DELAI_SYNTHESE_MUETTE_MS = 2500
/** Une synthèse qui se réveille tard dit encore son mot : le suivant de la phrase l'attend jusque-là. */
const DELAI_AVANT_LE_MOT_SUIVANT_MS = 8000
/** Au-delà, la fin s'est perdue : aucune phrase de l'application ne dure autant. */
const DUREE_MAXIMALE_SYNTHESE_MS = 20_000
/** Android refuse tout nouveau lecteur passé quelques dizaines : l'application deviendrait muette. */
const SONS_PRETS_AU_PLUS = 30
/** La synthèse n'annonce pas sa durée. */
const dureeEstimeeMs = (texte: string) => Math.max(600, texte.length * 75)

/**
 * Lecture d'une phrase. Un nouvel appui coupe la phrase en cours (exigence EF-03) :
 * les phrases ne s'accumulent jamais en file d'attente.
 */
export class LecteurAudio {
  /** Un seul élément pour toute la session : WebKit garde en mémoire chaque élément coupé, et
   *  iOS ne laisse parler hors d'un geste qu'un élément qui a déjà parlé dans un geste. */
  private audio: HTMLAudioElement | null = null
  /** Les sons livrés, chargés d'avance : recharger le fichier à chaque appui retardait le mot
   *  d'une demi-seconde. */
  private prets = new Map<string, HTMLAudioElement>()
  /** Ceux qu'un appui a déjà fait parler : iOS les laisse ensuite parler dans une phrase relue. */
  private admis = new WeakSet<HTMLAudioElement>()
  private enCours: HTMLAudioElement | null = null
  /** Le son sort vraiment : le mot écrit se remplit à partir d'ici, en `dureeMs`. */
  surDepart: ((dureeMs: number) => void) | null = null
  /** Monte à chaque départ et à chaque coupure : l'échec tardif d'une lecture dépassée se tait. */
  private lecture = 0
  private urlObjetEnCours: string | null = null
  /** P9. Appliqué au son suivant : le parent règle et réappuie pour juger, sans bouton. */
  private volume = 1
  /** Celle du mot à lire, quand sa page n'est pas dans la langue des autres. */
  langue: Langue | null = null
  /** Chrome ramasse une phrase de synthèse dont plus personne ne tient la référence, et son
   *  `onend` ne part alors jamais : la case resterait vivante après le mot. */
  private phraseEnCours: SpeechSynthesisUtterance | null = null
  private gardeTemps: ReturnType<typeof setTimeout> | undefined

  reglerVolume(valeur: number): void {
    this.volume = Math.min(1, Math.max(0, valeur))
    if (this.enCours) this.enCours.volume = this.volume
  }

  preparer(sources: string[]): void {
    for (const source of sources) {
      if (this.prets.has(source) || this.prets.size >= SONS_PRETS_AU_PLUS) continue
      const audio = new Audio(source)
      audio.preload = 'auto'
      this.prets.set(source, audio)
    }
  }

  oublier(sources: string[]): void {
    for (const source of sources) {
      const audio = this.prets.get(source)
      this.prets.delete(source)
      if (!audio || audio === this.enCours) continue
      audio.removeAttribute('src')
      audio.load()
    }
  }

  /** `surFin` sert au retour visuel : la case reste vivante tant que le mot est dit.
   *  `texteDeSecours` est lu par la tablette si le son ne peut pas l'être. `apres` part quand
   *  plus rien ne peut être dit : c'est lui qui enchaîne le mot suivant d'une phrase. */
  jouer(source: string, texteDeSecours: string, surFin?: () => void, apres?: () => void): void {
    this.arreter()
    this.lancer(source, texteDeSecours, surFin, apres)
  }

  /** Un son enregistré par la famille (P8) n'a pas d'URL propre : celle-ci ne sert qu'à cette lecture. */
  jouerBlob(son: Blob, texteDeSecours: string, surFin?: () => void, apres?: () => void): void {
    this.arreter()
    this.urlObjetEnCours = URL.createObjectURL(son)
    this.lancer(this.urlObjetEnCours, texteDeSecours, surFin, apres)
  }

  private lancer(source: string, texteDeSecours: string, surFin?: () => void, apres?: () => void): void {
    const pret = this.prets.get(source)
    // une phrase relue s'enchaîne hors d'un geste, où iOS refuse un élément encore jamais touché
    const utilisable = pret && !pret.error && (!apres || this.admis.has(pret))
    const audio = utilisable ? pret : (this.audio ??= new Audio())
    if (!apres) this.admis.add(audio)
    this.enCours = audio
    const lecture = this.lecture
    // un fichier illisible émet `error` ET rejette `play` : le second passe après la coupure
    const echouer = (cause: unknown) => {
      if (lecture !== this.lecture) return
      console.error(`son illisible : ${source}`, cause)
      this.lireTexte(texteDeSecours, surFin, apres)
    }
    audio.onended = () => {
      surFin?.()
      apres?.()
    }
    audio.onerror = () => echouer(audio.error)
    // un enregistrement fait dans le navigateur annonce souvent une durée infinie
    audio.onplaying = () =>
      this.surDepart?.(Number.isFinite(audio.duration) ? audio.duration * 1000 : dureeEstimeeMs(texteDeSecours))
    audio.volume = this.volume
    if (audio === pret) audio.currentTime = 0
    else audio.src = source
    void audio.play().catch(echouer)
  }

  /**
   * Faute de son enregistré, la tablette lit le texte avec sa propre voix. Aucun fichier
   * n'en sort : c'est le texte qui voyage dans la sauvegarde, et l'autre appareil le relira
   * avec la sienne.
   */
  lireTexte(texte: string, surFin?: () => void, apres?: () => void): void {
    this.arreter()
    if (!syntheseDisponible()) {
      // sans cette sortie la case resterait allumée sur un appareil qui ne parle pas
      surFin?.()
      apres?.()
      return
    }
    const phrase = new SpeechSynthesisUtterance(texte)
    phrase.lang = (this.langue ?? langueDesMots.value) === 'en' ? 'en-US' : 'fr-FR'
    phrase.volume = this.volume
    let eteinte = false
    const eteindre = () => {
      if (eteinte) return
      eteinte = true
      surFin?.()
    }
    let finie = false
    const finir = () => {
      if (finie) return
      finie = true
      clearTimeout(this.gardeTemps)
      eteindre()
      apres?.()
    }
    const terminer = () => {
      this.phraseEnCours = null
      finir()
    }
    phrase.onend = terminer
    // une voix absente dans cette langue échoue au lieu de parler : sans ça la case ne s'éteint pas
    phrase.onerror = terminer
    phrase.onstart = () => {
      this.surDepart?.(dureeEstimeeMs(texte))
      if (finie) return
      clearTimeout(this.gardeTemps)
      this.gardeTemps = setTimeout(finir, DUREE_MAXIMALE_SYNTHESE_MS)
    }
    // éteint la case sans couper la voix : sur Android le premier mot part parfois en retard
    this.gardeTemps = setTimeout(() => {
      eteindre()
      this.gardeTemps = setTimeout(finir, DELAI_AVANT_LE_MOT_SUIVANT_MS - DELAI_SYNTHESE_MUETTE_MS)
    }, DELAI_SYNTHESE_MUETTE_MS)
    this.phraseEnCours = phrase
    speechSynthesis.speak(phrase)
  }

  /** Coupe ce qui parle. L'éditeur s'en sert en se fermant : la synthèse continuerait
   *  sinon de lire un texte dont le panneau a disparu. */
  couper(): void {
    this.arreter()
  }

  private arreter(): void {
    this.lecture += 1
    clearTimeout(this.gardeTemps)
    if (this.phraseEnCours) {
      // `cancel` émet `end` : sans couper les rappels d'abord, la case qui vient d'être
      // touchée éteindrait son halo au lieu de celle qu'on interrompt
      this.phraseEnCours.onstart = null
      this.phraseEnCours.onend = null
      this.phraseEnCours.onerror = null
      this.phraseEnCours = null
      speechSynthesis.cancel()
    }
    if (this.enCours) {
      // le signal de fin ne doit pas partir pour un son coupé par le suivant : la case
      // éteindrait alors le retour visuel du mot en train d'être dit
      this.enCours.onended = null
      this.enCours.onerror = null
      this.enCours.onplaying = null
      this.enCours.pause()
      this.enCours = null
    }
    // libérée ici, seul point de sortie d'un son en cours : par une coupure ou par le suivant
    if (this.urlObjetEnCours) {
      URL.revokeObjectURL(this.urlObjetEnCours)
      this.urlObjetEnCours = null
    }
  }
}
