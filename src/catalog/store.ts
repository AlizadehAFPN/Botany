/**
 * The catalog the app shows right now. It changes only when sync installs or removes a course,
 * so screens read it with useCatalog() and redraw then; code outside React uses getCatalog().
 */
import { create } from 'zustand';

import { Catalog } from './catalog';

const useCatalogStore = create<{ catalog: Catalog }>(() => ({ catalog: new Catalog([]) }));

export function useCatalog(): Catalog {
  return useCatalogStore((s) => s.catalog);
}

export function getCatalog(): Catalog {
  return useCatalogStore.getState().catalog;
}

export function setCatalog(catalog: Catalog): void {
  useCatalogStore.setState({ catalog });
}
