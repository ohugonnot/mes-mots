import { langue } from '../textes'

/**
 * Une taille en octets, lisible par un parent : « 217 Ko », « 3,4 Mo », « 5,0 Go ». Un seul
 * endroit pour ce savoir, le compte rendu de sauvegarde et le bloc d'état l'affichent tous
 * deux : le quota d'une tablette sortait en « 5120,9 » sans unité, cinq gigas en mégas.
 */
export function formaterTaille(octets: number): string {
  const Ko = 1024
  const Mo = Ko * 1024
  const Go = Mo * 1024
  const anglais = langue.value === 'en'
  const virgule = (n: number) => (anglais ? n.toFixed(1) : n.toFixed(1).replace('.', ','))
  const octet = anglais ? 'B' : 'o'
  if (octets >= Go) return `${virgule(octets / Go)} G${octet}`
  if (octets >= Mo) return `${virgule(octets / Mo)} M${octet}`
  return `${Math.round(octets / Ko)} K${octet}`
}
