/**
 * Faux élément audio. happy-dom ne lit aucun son, et un vrai MP3 rendrait les tests
 * lents et intermittents. Sert de sonde : ce qui a été lancé, coupé, refusé.
 */
export class AudioFactice {
  static creees: AudioFactice[] = []
  /** Les sources lancées, dans l'ordre : un même élément en dit plusieurs. */
  static lectures: string[] = []
  static refuseDeJouer = false

  paused = true
  volume = 1
  preload = ''
  currentTime = 0
  duration = 0.8
  error: unknown = null
  onplaying: (() => void) | null = null
  onended: (() => void) | null = null
  onerror: (() => void) | null = null

  constructor(public src = '') {
    AudioFactice.creees.push(this)
  }

  load(): void {}

  removeAttribute(): void {
    this.src = ''
  }

  play(): Promise<void> {
    this.paused = false
    AudioFactice.lectures.push(this.src)
    return AudioFactice.refuseDeJouer
      ? Promise.reject(new Error('son introuvable'))
      : Promise.resolve()
  }

  pause(): void {
    this.paused = true
  }

  static reinitialiser(): void {
    AudioFactice.creees = []
    AudioFactice.lectures = []
    AudioFactice.refuseDeJouer = false
  }
}
