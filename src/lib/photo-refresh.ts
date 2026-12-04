type Listener = () => void;

const listeners = new Set<Listener>();

/** Feed and profile subscribe so a successful upload shows up without remounting the tab. */
export function subscribePhotoRefresh(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyPhotosChanged(): void {
  for (const listener of [...listeners]) listener();
}
