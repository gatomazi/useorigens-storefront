import Link from "next/link";
import { CUSTOMIZER_MOCKUP, sizeHintText } from "@/lib/admin/image-sizes";
import { notFound } from "next/navigation";
import { publishTargetAction, removeCustomizerAction, restoreTargetAction, saveCustomizerAction } from "@/app/admin/actions";
import { CollectionCombobox } from "@/components/admin/CollectionCombobox";
import { CustomFieldsEditor } from "@/components/admin/CustomFieldsEditor";
import { StudioArtsEditor } from "@/components/admin/StudioArtsEditor";
import { Flash } from "@/components/admin/Flash";
import { PreviewFrame } from "@/components/admin/PreviewFrame";
import { requireAdmin } from "@/lib/admin/auth/guard";
import { toComboEntries } from "@/lib/admin/combo";
import { listMedia } from "@/lib/admin/media";
import { listHistory, preflightDoc } from "@/lib/admin/ops";
import { MODEL_STATE_LABEL, modelState } from "@/lib/admin/pages-view";
import { platform } from "@/lib/admin/platform";
import { currentScope, storeOf } from "@/lib/admin/scope";
import { loadWorkspace } from "@/lib/admin/workspace";
import { libraryEntries } from "@/lib/catalog/collection-source";
import { findCollection, getStoreCollections } from "@/lib/catalog/collections-file";
import { enabledInternalIds } from "@/lib/site-config/collections-enabled";
import { customizerHref } from "@/lib/site-config/pages";
import { MAX_ART_VERSIONS, MAX_CUSTOM_FIELDS, MAX_STUDIO_ARTS, customizerProductLabel, isUmaPencaSource } from "@/lib/site-config/schema";
import { ARTICLE_KIND_LABELS, ARTICLE_KIND_PATHS } from "@/lib/umapenca/types";
import { OriginSelect } from "@/components/admin/OriginSelect";
import { serverPrintStore } from "@/lib/print-studio/server";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR") : "—");

export default async function CustomizerEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const actor = await requireAdmin();
  const scope = await currentScope(actor);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ws = await loadWorkspace(scope);
  const model = ws.doc.customizers?.find((m) => m.id === id);
  if (!model) notFound();
  const published = (await platform().files.read())?.docs[scope] ?? ws.baseDoc;
  const live = published.customizers?.find((m) => m.id === id);
  const state = modelState(model as never, live as never);
  const rev = ws.record?.rev ?? null;
  const store = storeOf(scope);
  const entries = toComboEntries(libraryEntries(store, enabledInternalIds(ws.doc, store)));
  const media = await listMedia();
  const savedPrints = await serverPrintStore().list().catch(() => null);
  const templateError = savedPrints === null;
  const templates = (savedPrints ?? []).filter((item) => item.kind === "template");
  const blockers = await preflightDoc(ws.doc, { kind: "customizer", id });
  const history = (await listHistory()).filter((r) => r.status === "live" && r.scopesChanged.includes(`customizer:${live?.slug ?? model.slug}`));
  const source = model.source;
  const umaPenca = isUmaPencaSource(source);
  const collection = umaPenca ? null : findCollection(source.store, source.collectionId);
  const g = model.lineGroup;
  const hidden = <><input type="hidden" name="rev" value={rev ?? "null"} /><input type="hidden" name="scope" value={scope} /></>;
  const currentRef = umaPenca ? "" : `${source.store}:${source.collectionId}`;
  // The direct purchase creates the product in the region's store; its categories, hidden ones first (the usual pick), by name.
  const inkCategories = [...(getStoreCollections(store)?.collections ?? [])].sort((a, b) => Number(a.isAvailable) - Number(b.isAvailable) || a.name.localeCompare(b.name, "pt-BR"));
  const inkCategory = model.directPurchase?.inkCollectionId;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/personalizacao" className="a-link text-[0.875rem]">← Modelos</Link>
        <h1 className="a-h1 mt-2">{model.name}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2">
          <span className={`a-badge ${state === "published" ? "ok" : state === "changed" ? "warn" : ""}`}>{MODEL_STATE_LABEL[state]}</span>
          {live?.active && <code>{customizerHref(scope, live)}</code>}
          <span className="a-muted">v{live?.version ?? model.version}</span>
        </p>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,44rem)_1fr]">
        <section className="a-card p-5" aria-label="Editor do modelo">
          <form action={saveCustomizerAction} className="space-y-8">
            {hidden}
            <input type="hidden" name="id" value={model.id} />
            <fieldset className="space-y-4">
              <legend className="a-h2 mb-3">Identificação</legend>
              <div><label className="a-label" htmlFor="name">Nome</label><input id="name" name="name" defaultValue={model.name} className="a-input" maxLength={80} required /></div>
              <div>
                <label className="a-label" htmlFor="slug">Endereço</label>
                <input id="slug" name="slug" defaultValue={model.slug} className="a-input" maxLength={60} readOnly={Boolean(live)} />
                <p className="a-muted mt-1 text-[0.8125rem]">A página fica em <code>/{scope}/personalizar/{model.slug}</code>. {live ? "Já publicado: o endereço não muda." : "Trava depois da primeira publicação."}</p>
              </div>
              <div><label className="a-label" htmlFor="description">Descrição (aparece na página)</label><textarea id="description" name="description" defaultValue={model.description ?? ""} className="a-textarea" maxLength={300} /></div>
              <div>
                <label className="a-label" htmlFor="ink_url">Personalização na INK (endereço do produto)</label>
                <input id="ink_url" name="ink_url" defaultValue={model.inkUrl ?? ""} className="a-input" inputMode="url" maxLength={200} placeholder="https://loja.useorigens.com.br/useorigens/product/natal-em-familia-universitario" />
                <p className="a-muted mt-1 text-[0.8125rem]">Para o modelo criado como “Personalizável Automático” no painel da INK. Preenchido, o card, o banner, a busca e o endereço <code>/{scope}/personalizar/{model.slug}</code> levam direto ao produto na INK, e o formulário do site não é usado. O preço do card vem da própria INK (preço e promoção do produto, atualizados sozinhos em até algumas horas); o “Preço mostrado” abaixo só vale até a INK responder. Vazio = o formulário do site, como antes.</p>
              </div>
              <div>
                <label className="a-label" htmlFor="price">Preço mostrado na página (R$)</label>
                <input id="price" name="price" className="a-input" inputMode="decimal" placeholder="129,90" defaultValue={model.price ? model.price.replace(".", ",") : ""} />
                <p className="a-muted mt-1 text-[0.8125rem]">Aparece acima do botão de envio desta página, nunca nos cards, no menu nem na home. Vazio = sem preço. Com a compra direta ligada, a página mostra o preço da compra direta.</p>
              </div>
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="a-h2 mb-3">Origem do produto</legend>
              <OriginSelect id="source_origin" name="source_origin" defaultValue={umaPenca ? `umapenca:${source.articleKind}` : "ink"} />
              <CollectionCombobox name="source_collection" label="Coleção da INK (só para camisetas, desta loja)" entries={entries} defaultValue={currentRef} libraryFrom={`/admin/personalizacao/${model.id}`} hint="Pública, ou interna habilitada na Biblioteca. Isto não altera a coleção na INK. Ignorada quando a origem é a Uma Penca." />
              {umaPenca ? (
                <p className="a-muted text-[0.8125rem]">Publicado e ativo, este modelo pode ser posto como o primeiro card (“Crie a sua”) de um carrossel de {ARTICLE_KIND_LABELS[source.articleKind].plural} da home (na seção, “Destacar um produto personalizável”). Ele não aparece nas páginas <code>/{scope}/{ARTICLE_KIND_PATHS[source.articleKind]}</code>. O link do produto pronto, em cada solicitação, precisa ser da Uma Penca.</p>
              ) : (
                !collection && <p className="a-flash err">Esta coleção não existe no snapshot sincronizado.</p>
              )}
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="a-h2 mb-3">Imagens</legend>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="a-label" htmlFor="mockup_image">Mockup da página (obrigatório para ativar)</label>
                  <select id="mockup_image" name="mockup_image" className="a-select" defaultValue={model.pageMockup?.assetId ?? ""}>
                    <option value="">Sem imagem</option>
                    {media.filter((m) => m.kind === "upload").map((m) => <option key={m.assetId} value={m.assetId}>{m.label} ({m.width}×{m.height})</option>)}
                    <optgroup label="Banners do projeto">{media.filter((m) => m.kind === "banner").map((m) => <option key={m.assetId} value={m.assetId}>{m.label}</option>)}</optgroup>
                  </select>
                  <p className="a-muted mt-1 text-[0.8125rem]">{sizeHintText(CUSTOMIZER_MOCKUP)}</p>
                  <label className="a-label mt-2" htmlFor="mockup_alt">Descrição do mockup (acessibilidade)</label>
                  <input id="mockup_alt" name="mockup_alt" defaultValue={model.pageMockup?.alt ?? ""} className="a-input" maxLength={200} placeholder={`${customizerProductLabel(source)} ${model.name}`} />
                </div>
                <div>
                  <label className="a-label" htmlFor="card_image">Imagem do card (opcional; usa o mockup se vazia)</label>
                  <select id="card_image" name="card_image" className="a-select" defaultValue={model.cardImage?.assetId ?? ""}>
                    <option value="">Usar o mockup da página</option>
                    {media.filter((m) => m.kind === "upload").map((m) => <option key={m.assetId} value={m.assetId}>{m.label} ({m.width}×{m.height})</option>)}
                  </select>
                  <label className="a-label mt-2" htmlFor="card_alt">Descrição da imagem do card</label>
                  <input id="card_alt" name="card_alt" defaultValue={model.cardImage?.alt ?? ""} className="a-input" maxLength={200} />
                </div>
              </div>
              <p className="a-muted text-[0.8125rem]">No formulário de textos, a página mostra o <strong>mockup fixo e o resumo do que o cliente digitou</strong>, com o aviso “Imagem ilustrativa”. Ao vincular uma base do estúdio abaixo, o cliente passa a ver a prévia editável da arte. Envie novas imagens em Mídia.</p>
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="a-h2 mb-3">Editor de arte para o cliente</legend>
              <StudioArtsEditor initial={model.studioArts ?? []} templates={templates.map((t) => ({ id: t.id, name: `${t.name} · ${when(t.createdAt)}` }))} max={MAX_STUDIO_ARTS} maxVersions={MAX_ART_VERSIONS} disabled={templateError} />
              <p className="a-muted text-[0.875rem]">Sem artes, a página usa o formulário de textos. Com mais de uma arte, o cliente escolhe qual quer personalizar; com mais de uma versão (por exemplo, Adulto e Infantil), escolhe a versão. A prévia mostra a arte numa camiseta, e o cliente pode trocar a cor da camiseta só para ver como fica: nas camisetas branca, cinza e amarela aparece a base “branca, cinza e amarela” (arte escura), nas demais a outra base. Uma versão na Camiseta Infantil mostra só as 6 cores que a INK tem para ela. A primeira arte aparece ao abrir a página, numa camiseta preta. Todas as bases precisam pedir os mesmos campos (por exemplo, só o sobrenome). A solicitação registra a arte escolhida.</p>
              <p className="a-muted text-[0.875rem]">Numa base sem campo, o cliente edita os textos visíveis, a fonte e a cor, com prévia ao vivo. A posição dos elementos e as logos seguem a base. Os campos e o grupo de linhas abaixo ficam substituídos pelos textos da arte.</p>
              <p className="a-muted text-[0.875rem]">Prepare a composição em <Link className="a-link" href="/admin/estampas">Estúdio de estampas</Link> e use <strong>Salvar como modelo</strong>. As fontes incorporadas à base e as fontes padrão ficam disponíveis para o cliente. Salve o rascunho para testar na prévia ao lado; publique para disponibilizar na loja.</p>
              {templateError && <p className="a-flash err">Não foi possível carregar as bases. Recarregue a página para trocar as artes; as atuais serão preservadas.</p>}
            </fieldset>

            <fieldset className="space-y-3" data-testid="direct-purchase">
              <legend className="a-h2 mb-3">Compra direta na INK</legend>
              <input type="hidden" name="direct_form" value="1" />
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="direct_enabled" defaultChecked={model.directPurchase?.enabled ?? false} /> Criar o produto na INK e levar o cliente até ele</label>
              <div className="grid gap-4 md:grid-cols-2">
                <div><label className="a-label" htmlFor="direct_price">Preço da camiseta (R$)</label><input id="direct_price" name="direct_price" className="a-input" inputMode="decimal" placeholder="109,90" defaultValue={(model.directPurchase?.price ?? "109.90").replace(".", ",")} /></div>
                <div><label className="a-label" htmlFor="direct_kids_price">Preço da Camiseta Infantil (R$)</label><input id="direct_kids_price" name="direct_kids_price" className="a-input" inputMode="decimal" placeholder="obrigatório com versão infantil" defaultValue={model.directPurchase?.kidsPrice?.replace(".", ",") ?? ""} /></div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div><label className="a-label" htmlFor="direct_promo_price">Preço promocional da camiseta (R$)</label><input id="direct_promo_price" name="direct_promo_price" className="a-input" inputMode="decimal" placeholder="opcional, termina em ,90" defaultValue={model.directPurchase?.promoPrice?.replace(".", ",") ?? ""} /></div>
                <div><label className="a-label" htmlFor="direct_kids_promo_price">Preço promocional da Camiseta Infantil (R$)</label><input id="direct_kids_promo_price" name="direct_kids_promo_price" className="a-input" inputMode="decimal" placeholder="opcional, termina em ,90" defaultValue={model.directPurchase?.kidsPromoPrice?.replace(".", ",") ?? ""} /></div>
                <div><label className="a-label" htmlFor="direct_promo_starts">Promo começa</label><input id="direct_promo_starts" name="direct_promo_starts" type="datetime-local" className="a-input" defaultValue={model.directPurchase?.promoStartsAt ?? ""} /></div>
                <div><label className="a-label" htmlFor="direct_promo_ends">Promo termina</label><input id="direct_promo_ends" name="direct_promo_ends" type="datetime-local" className="a-input" defaultValue={model.directPurchase?.promoEndsAt ?? ""} /></div>
              </div>
              <p className="a-muted text-[0.8125rem]">Hora de Brasília. Dentro da janela, o produto criado (ou reaproveitado) vai para a INK com o preço promocional e o card mostra o preço normal riscado. Sem início, a promoção já vale; sem fim, não acaba. Todo preço promocional termina em ,90 e fica abaixo do normal.</p>
              <div>
                <label className="a-label" htmlFor="direct_collection">Categoria na INK</label>
                <select id="direct_collection" name="direct_collection" className="a-select" defaultValue={inkCategory ? String(inkCategory) : ""}>
                  <option value="">Nenhuma</option>
                  {inkCategory && !inkCategories.some((c) => c.id === inkCategory) && <option value={inkCategory}>#{inkCategory} (ainda não sincronizada)</option>}
                  <optgroup label="Ocultas">{inkCategories.filter((c) => !c.isAvailable).map((c) => <option key={c.id} value={c.id}>{c.name} · #{c.id}</option>)}</optgroup>
                  <optgroup label="Públicas">{inkCategories.filter((c) => c.isAvailable).map((c) => <option key={c.id} value={c.id}>{c.name} · #{c.id}</option>)}</optgroup>
                </select>
                <p className="a-muted mt-1 text-[0.8125rem]">Todo produto criado por este modelo entra nesta categoria, para a equipe achar os personalizados no painel da INK. Prefira uma oculta (por exemplo, “Sobrenomes”). Uma categoria criada agora na INK aparece aqui depois de sincronizar as coleções. Se ela for apagada na INK, o produto é criado sem categoria e o aviso fica em Produtos criados.</p>
                {model.directPurchase?.enabled && !inkCategory && <p className="a-flash err mt-2">A compra direta está ligada sem categoria: os produtos deste modelo não ficam agrupados na INK.</p>}
              </div>
              <p className="a-muted text-[0.875rem]">Só para artes com campo (por exemplo, só o sobrenome). Ao tocar em criar, o servidor desenha a arte, cria um produto <strong>oculto</strong> na INK (a arte escura na branca, na cinza e na amarela; a clara nas outras) e leva o cliente até ele quando a foto fica pronta, ou depois de 1 minuto. O mesmo nome na mesma arte reaproveita o produto. Nomes com palavrões ou ofensas, o limite do dia e qualquer erro caem na solicitação para a equipe. A INK não apaga produtos: veja todos em <Link className="a-link" href="/admin/personalizacao/produtos">Produtos criados</Link>.</p>
            </fieldset>

            <CustomFieldsEditor
              max={MAX_CUSTOM_FIELDS}
              initial={[...model.fields].sort((a, b) => a.position - b.position).map((f) => ({ key: f.key, type: f.type, label: f.label, placeholder: f.placeholder, helperText: f.helperText, required: f.required, maxLength: f.maxLength, defaultValue: f.defaultValue }))}
            />

            <fieldset className="space-y-4">
              <legend className="a-h2 mb-3">Grupo de linhas repetíveis</legend>
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="lg_show" defaultChecked={Boolean(g)} /> O cliente escreve várias linhas (adiciona e remove dentro do intervalo)</label>
              <div className="grid gap-4 md:grid-cols-2">
                <div><label className="a-label" htmlFor="lg_label">Título do grupo</label><input id="lg_label" name="lg_label" defaultValue={g?.label ?? "Linhas da camiseta"} className="a-input" maxLength={60} /></div>
                <div><label className="a-label" htmlFor="lg_line_label">Rótulo de cada linha ({"{n}"} = número)</label><input id="lg_line_label" name="lg_line_label" defaultValue={g?.lineLabel ?? "Linha {n}"} className="a-input" maxLength={40} /></div>
                <div><label className="a-label" htmlFor="lg_min">Mínimo de linhas</label><input id="lg_min" name="lg_min" type="number" min={0} max={10} defaultValue={g?.min ?? 1} className="a-input" /></div>
                <div><label className="a-label" htmlFor="lg_initial">Linhas mostradas no início</label><input id="lg_initial" name="lg_initial" type="number" min={0} max={10} defaultValue={g?.initial ?? 4} className="a-input" /></div>
                <div><label className="a-label" htmlFor="lg_max">Máximo de linhas</label><input id="lg_max" name="lg_max" type="number" min={1} max={10} defaultValue={g?.max ?? 6} className="a-input" /></div>
                <div><label className="a-label" htmlFor="lg_maxlength">Máximo de caracteres por linha</label><input id="lg_maxlength" name="lg_maxlength" type="number" min={1} max={200} defaultValue={g?.maxLength ?? 18} className="a-input" /></div>
                <div><label className="a-label" htmlFor="lg_placeholder">Exemplo (placeholder)</label><input id="lg_placeholder" name="lg_placeholder" defaultValue={g?.placeholder ?? ""} className="a-input" maxLength={80} /></div>
                <div><label className="a-label" htmlFor="lg_helper">Ajuda (opcional)</label><input id="lg_helper" name="lg_helper" defaultValue={g?.helperText ?? ""} className="a-input" maxLength={200} /></div>
              </div>
              <div><label className="a-label" htmlFor="lg_defaults">Valores iniciais das linhas (um por linha, opcional)</label><textarea id="lg_defaults" name="lg_defaults" defaultValue={(g?.defaults ?? []).join("\n")} className="a-textarea" rows={4} /></div>
              <p className="a-muted text-[0.8125rem]">O limite de caracteres não garante que o texto caiba na estampa: a validação de largura tipográfica fica para a etapa da arte final.</p>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="a-h2 mb-3">Estado</legend>
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="active" defaultChecked={model.active} /> Modelo ativo (página de personalização disponível quando publicado)</label>
              <p className="a-muted text-[0.8125rem]">Ativar exige o mockup. Desativar e publicar tira a página do ar; as solicitações já feitas continuam com os dados originais.</p>
            </fieldset>

            <div className="flex flex-wrap items-center gap-3 border-t border-black/15 pt-5"><button type="submit" className="a-btn">Salvar rascunho</button><span className="a-muted text-[0.875rem]">Salvar atualiza a prévia. Nada vai para a loja até publicar.</span></div>
          </form>
        </section>

        <div className="space-y-6">
          <section className="a-card p-5" aria-label="Pré-visualização"><PreviewFrame version={ws.record?.rev ?? 0} customizer={model.id} height={760} /></section>
          <section className="a-card p-5" aria-labelledby="publicar-modelo">
            <h2 id="publicar-modelo" className="a-h2">Publicar este modelo</h2>
            <p className="a-muted mt-1 text-[0.875rem]">Publica só este modelo. É a <strong>página de solicitação</strong>: cada envio vai para a fila com o contato do cliente. Não é checkout e não envia nada à INK.</p>
            {blockers.length > 0 && <div className="a-flash err mt-3"><p className="font-extrabold">Ainda não dá para publicar:</p><ul className="mt-1 list-disc pl-5">{blockers.map((b) => <li key={b}>{b}</li>)}</ul></div>}
            <form action={publishTargetAction} className="mt-3 flex flex-wrap items-end gap-3">
              {hidden}<input type="hidden" name="target" value="customizer" /><input type="hidden" name="id" value={model.id} />
              <div className="grow"><label className="a-label" htmlFor="note">Nota (opcional)</label><input id="note" name="note" className="a-input" maxLength={200} /></div>
              <button type="submit" className="a-btn" disabled={blockers.length > 0 || state === "published"}>{platform().mode === "prod" ? "Publicar página de personalização" : "Publicar página no sandbox local"}</button>
            </form>
            {!live && <form action={removeCustomizerAction} className="mt-3">{hidden}<input type="hidden" name="id" value={model.id} /><button type="submit" className="a-btn danger">Apagar rascunho</button></form>}
            {history.length > 0 && (
              <div className="mt-5 overflow-x-auto">
                <table className="a-table a-stack">
                  <caption className="a-h2 text-left">Versões deste modelo</caption>
                  <thead><tr><th scope="col">Release</th><th scope="col">Quando</th><th scope="col"><span className="sr-only">Ação</span></th></tr></thead>
                  <tbody>{history.slice(0, 10).map((r) => (
                    <tr key={r.id}><td data-label="Release" className="font-bold">#{r.id}</td><td data-label="Quando">{when(r.promotedAt ?? null)}</td><td>{r.id === history[0].id ? <span className="a-badge ok">No ar</span> : <form action={restoreTargetAction}>{hidden}<input type="hidden" name="target" value="customizer" /><input type="hidden" name="id" value={model.id} /><input type="hidden" name="release" value={r.id} /><button type="submit" className="a-btn sm ghost">Restaurar esta versão</button></form>}</td></tr>
                  ))}</tbody>
                </table>
                <p className="a-muted mt-2 text-[0.8125rem]">Restaurar um modelo não altera solicitações já feitas: cada uma guarda os rótulos e a versão do momento do envio.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
