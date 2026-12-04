import Link from "next/link";
import { setProductsMenuPlaceAction } from "@/app/admin/actions";
import { productsMenuOverview, type ProductsMenuRow } from "@/lib/catalog/mega-menu";
import type { RegionSlug } from "@/lib/geo/regions";
import { MAX_COLLECTION_NOTE, type ScopeDoc } from "@/lib/site-config/schema";

const WHERE: Record<ProductsMenuRow["where"], string> = { inside: "Dentro de", strip: "Faixa de baixo", none: "Fora do menu", others: "Mais coleções" };

/**
 * The hierarchy of the header's "Produtos" menu. The parents are the state page's categories (edited in "Página do estado"); every other public
 * collection is placed here: inside one of them, in the strip under the menu, or out of it. "Automático" leaves it to the products the collection shares
 * with the categories. The collections that exist only to navigate in INK ("ZZ …") never appear, here or in the menu.
 */
export function ProductsMenuCard({ region, doc, rev, readOnly }: { region: RegionSlug; doc: ScopeDoc; rev: number | null; readOnly: boolean }) {
  const overview = productsMenuOverview(region, doc);
  if (!overview) return null;
  const { parents, rows } = overview;
  const valueOf = (r: ProductsMenuRow) => (typeof r.choice === "number" ? String(r.choice) : r.choice);
  const effective = (r: ProductsMenuRow) => (r.where === "inside" ? `${WHERE.inside} ${r.inside}` : WHERE[r.where]);

  return (
    <section id="menu-produtos" className="a-card scroll-mt-4 p-5" aria-labelledby="menu-produtos-titulo" data-testid="products-menu">
      <h2 id="menu-produtos-titulo" className="a-h2">Menu “Produtos”: o que fica dentro de cada categoria</h2>
      <p className="a-muted mt-2 max-w-3xl">
        O menu grande do topo do site. As <strong>categorias</strong> são as da <Link href="/admin/estados#estado-categorias" className="a-link">página do estado</Link>:{" "}
        {parents.length > 0 ? parents.map((p) => p.name).join(", ") : "nenhuma que possa guardar coleções"}. Para cada outra coleção pública, escolha onde ela aparece e, se quiser, escreva uma <strong>descrição curta</strong>: ela fica embaixo do nome no menu, como nas categorias (as descrições das categorias estão em “Descrições das coleções no menu”, logo abaixo).
        <strong> Automático</strong> deixa a coleção na categoria com a qual ela divide mais produtos; sem nenhum em comum, ela vai para “Mais coleções”. As coleções ZZ (só de navegação na INK) nunca entram.
      </p>
      {rows.length === 0 ? (
        <p className="a-muted mt-4">Nenhuma outra coleção pública com página no site.</p>
      ) : (
        <ul className="mt-4 divide-y divide-black/10">
          {rows.map((r) => {
            const ref = `${r.ref.store}:${r.ref.collectionId}`;
            return (
              <li key={ref} className="py-3" data-testid="products-menu-row">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="min-w-48 font-semibold">{r.name}</span>
                  <span className="a-muted text-[0.875rem]">{effective(r)}</span>
                  {r.choice === "auto" ? <span className="a-badge">automático</span> : <span className="a-badge ok">escolha sua</span>}
                </div>
                {!readOnly && (
                  <form action={setProductsMenuPlaceAction} className="mt-2 flex flex-wrap items-center gap-2 md:flex-nowrap">
                    <input type="hidden" name="ref" value={ref} />
                    <input type="hidden" name="rev" value={rev ?? "null"} />
                    <input type="hidden" name="scope" value={region} />
                    <label className="sr-only" htmlFor={`note-${r.ref.collectionId}`}>Descrição curta de “{r.name}” no menu Produtos</label>
                    <input id={`note-${r.ref.collectionId}`} name="note" defaultValue={r.note ?? ""} maxLength={MAX_COLLECTION_NOTE} className="a-input min-w-0 flex-1" placeholder="Descrição curta embaixo do nome (opcional)" />
                    <label className="sr-only" htmlFor={`place-${r.ref.collectionId}`}>Onde “{r.name}” aparece no menu Produtos</label>
                    <div className="w-60 shrink-0">
                      <select id={`place-${r.ref.collectionId}`} name="place" defaultValue={valueOf(r)} className="a-select">
                        <option value="auto">Automático</option>
                        {parents.map((p) => <option key={p.id} value={String(p.id)}>Dentro de {p.name}</option>)}
                        <option value="strip">Faixa de baixo</option>
                        <option value="none">Fora do menu</option>
                      </select>
                    </div>
                    <button type="submit" className="a-btn sm">Salvar</button>
                  </form>
                )}
                {readOnly && r.note && <p className="a-muted mt-1 text-[0.875rem]">{r.note}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
