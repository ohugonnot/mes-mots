import { beforeEach } from 'vitest'
import { langue, langueDesMots } from '../../src/textes'

/** La tablette de la famille est en français ; l'environnement simulé, lui, se dit anglais. */
Object.defineProperty(navigator, 'languages', { value: ['fr-FR', 'fr'], configurable: true })
beforeEach(() => {
  localStorage.clear()
  langue.value = 'fr'
  langueDesMots.value = 'fr'
})
