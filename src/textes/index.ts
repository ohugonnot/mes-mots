import { ref } from 'vue'
import { en } from './en'

export type Langue = 'fr' | 'en'

/** La langue de l'application. */
export const langue = ref<Langue>('fr')

/** La langue des mots de l'enfant : c'est elle que la voix de la tablette doit parler. */
export const langueDesMots = ref<Langue>('fr')

/**
 * Le français est dans le code et sert de clé : le traduire ne peut pas le changer. Un texte
 * sans traduction s'affiche en français, et `textes.test.ts` refuse qu'il en reste un.
 * `{0}`, `{1}` reçoivent les valeurs dans l'ordre.
 */
export function t(francais: string, ...valeurs: unknown[]): string {
  const texte = langue.value === 'en' ? (en[francais] ?? francais) : francais
  return valeurs.length === 0 ? texte : texte.replace(/\{(\d)\}/g, (_, rang) => String(valeurs[Number(rang)]))
}
