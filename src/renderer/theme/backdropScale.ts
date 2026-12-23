// Flou réglable (LiveBackdrop.svelte) : de combien réduire l'écran filmé. Un pixel réduit vaut au
// plus la moitié du flou : il ne reste rien à perdre (atténuation e^-20 au-delà). Puissances de
// deux : le curseur du flou ne relance la capture que trois fois sur toute sa course.
export const backdropScale = (blur: number): number =>
  blur >= 16 ? 8 : blur >= 8 ? 4 : blur >= 4 ? 2 : 1
