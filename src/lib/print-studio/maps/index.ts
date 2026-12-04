/** One state of Brazil as the "Seu bairro" map draws it (`scripts/build-malhas.mts`): every municipality's rings, flat [x0, y0, x1, y1, …], in a `w` × `h` box. */
export type StateMap = { w: number; h: number; rings: number[][] };
export type MapData = Record<string, StateMap>;

const loaded = new Map<string, Promise<StateMap | null>>();
/** One state's file (9 to 155 KB), loaded on demand and once: a page only downloads the state the customer picked. A state with no file draws nothing. */
const loadMap = (uf: string): Promise<StateMap | null> => {
  let map = loaded.get(uf);
  if (!map) {
    map = /^[A-Z]{2}$/.test(uf) ? import(`./estados/${uf}.json`).then((m) => m.default as StateMap, () => null) : Promise.resolve(null);
    loaded.set(uf, map);
  }
  return map;
};

export async function loadMaps(ufs: Iterable<string>): Promise<MapData> {
  const wanted = [...new Set(ufs)];
  const maps = await Promise.all(wanted.map(loadMap));
  return Object.fromEntries(wanted.flatMap((uf, i) => (maps[i] ? [[uf, maps[i]]] : [])));
}
