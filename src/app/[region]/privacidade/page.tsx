import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { measurementRequiresConsent } from "@/lib/consent/policy";
import { clarityProjectId, tiktokPixelId } from "@/lib/config/public-env";
import { PrivacyPreferencesLink } from "@/components/consent/PrivacyPreferencesLink";
import { checkoutStoreFor } from "@/lib/catalog/commerce-mode";
import { REGIONS, isRegionSlug } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";
import { PARTNER_RETENTION_DAYS } from "@/lib/partners/application";

export const revalidate = 3600;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ region: string }> }): Promise<Metadata> {
  const { region } = await params;
  if (!isRegionSlug(region)) return {};
  return { title: "Política de privacidade", alternates: { canonical: `/${region}/privacidade` } };
}

/**
 * Public cookies/privacy notice. Deliberately states only what the site verifiably does today (which optional
 * tools load, only after acceptance, and what the storefront does and does not send). It carries NO controller
 * identity, contact channel, DPO or retention period: none of those are confirmed, so they are omitted rather
 * than shown as placeholders or invented. When they are confirmed, add "Responsável e contato" / "Prazo de
 * retenção" sections here (see docs/deploy/ for the open items).
 */
const LAST_UPDATED = "7 de dezembro de 2026";

export default async function PrivacyPolicyPage({ params }: { params: Promise<{ region: string }> }) {
  const { region } = await params;
  if (!isRegionSlug(region) || !isRegionLaunched(region)) notFound();
  const r = REGIONS[region];
  const gated = measurementRequiresConsent(); // false by default: measurement does not wait for the banner (src/lib/consent/policy.ts)
  const clarity = clarityProjectId() !== null; // mentioned only when it is actually loaded (NEXT_PUBLIC_CLARITY_PROJECT_ID)
  const tiktok = tiktokPixelId() !== null; // same for the TikTok Pixel (NEXT_PUBLIC_TIKTOK_PIXEL_ID)
  // The third parties actually loaded, in the order they are named below: the lists in the text follow it.
  const vendors = [
    { name: "Meta", of: "da Meta", href: "https://www.facebook.com/privacy/policy/" },
    { name: "Google", of: "do Google", href: "https://policies.google.com/privacy" },
    ...(clarity ? [{ name: "Microsoft", of: "da Microsoft", href: "https://privacy.microsoft.com/pt-br/privacystatement" }] : []),
    ...(tiktok ? [{ name: "TikTok", of: "do TikTok", href: "https://www.tiktok.com/legal/page/row/privacy-policy/pt" }] : []),
  ];

  return (
    <div className="wrap py-14 lg:py-20">
      <h1 className="t-h1 max-w-2xl">Política de privacidade e cookies</h1>
      <p className="t-body mt-4 max-w-2xl text-ink-soft">Use Origens {r.name} — última atualização em {LAST_UPDATED}.</p>

      <div className="mt-10 max-w-2xl space-y-8">
        <section>
          <h2 className="t-h3">O que este site faz com cookies</h2>
          <p className="t-body mt-2 text-ink-soft">
            {gated
              ? "Usamos cookies essenciais para o funcionamento do site — por exemplo, para lembrar a sua escolha sobre cookies — e, apenas com a sua aceitação, cookies opcionais de análise e marketing, que nos ajudam a entender como as pessoas encontram a camiseta da própria cidade e a melhorar a experiência."
              : "Usamos cookies essenciais para o funcionamento do site — por exemplo, para lembrar a sua escolha no aviso de cookies — e cookies e ferramentas de análise e marketing de terceiros, que nos ajudam a entender como as pessoas encontram a camiseta da própria cidade, a medir anúncios e a melhorar a experiência. Essas ferramentas funcionam desde que você abre o site."}
          </p>
        </section>

        <section>
          <h2 className="t-h3">Categorias de cookies</h2>
          <ul className="t-body mt-2 list-disc space-y-1 pl-5 text-ink-soft">
            <li>
              <strong>Essenciais</strong>: guardam a sua escolha no aviso de cookies e preferências básicas de
              navegação. O site depende deles para funcionar, por isso não podem ser desativados.
            </li>
            <li>
              <strong>Análise e marketing</strong>:{" "}
              {gated
                ? "ferramentas de medição que só são ativadas depois que você aceita. Sem o seu aceite, elas não são carregadas e nenhuma informação é enviada a elas."
                : `ferramentas de medição de terceiros (${vendors.length > 2 ? `${vendors.slice(0, -1).map((v) => v.name).join(", ")} e ${vendors[vendors.length - 1].name}` : "Meta e Google"}) que ficam ativas ao navegar pelo site, independentemente da sua escolha no aviso de cookies.`}
            </li>
          </ul>
        </section>

        <section>
          <h2 className="t-h3">Ferramentas de análise e marketing</h2>
          <p className="t-body mt-2 text-ink-soft">
            {gated ? "Hoje, quando você aceita, usamos" : "Hoje usamos"} o Meta Pixel (Meta Platforms, Inc.) e o Google Analytics (Google LLC).
            Eles registram, de forma agregada, ações como visitar páginas, concluir uma busca de cidade, escolher uma
            cidade ou um estado e seguir para a loja. Nunca enviamos nome, e-mail, telefone ou outro dado pessoal
            digitado por você. Podemos incluir outras ferramentas de medição no futuro; se isso acontecer, esta página
            será atualizada.
          </p>
          {clarity && (
            <p className="t-body mt-2 text-ink-soft">
              Também usamos o Microsoft Clarity (Microsoft Corporation), que registra como as páginas são usadas — cliques, rolagem e
              movimentos do mouse — para gerar mapas de calor e reproduções da navegação. O que você digita nos campos do site é mascarado
              antes de sair do seu navegador.
            </p>
          )}
          {tiktok && (
            <p className="t-body mt-2 text-ink-soft">
              Também usamos o TikTok Pixel (TikTok), que registra as páginas visitadas para medirmos os resultados dos nossos anúncios no TikTok e
              mostrarmos nossas campanhas a quem já conhece o site. Nunca enviamos nome, e-mail, telefone ou outro dado pessoal digitado por você.
            </p>
          )}
          <p className="t-body mt-2 text-ink-soft">
            Saiba como cada empresa trata esses dados na{" "}
            {vendors.map((v, i) => (
              <span key={v.name}>
                {i > 0 && (i === vendors.length - 1 ? " e na " : ", na ")}
                <a href={v.href} className="link-line font-semibold" rel="noopener noreferrer" target="_blank">
                  política de privacidade {v.of}
                </a>
              </span>
            ))}
            .
          </p>
        </section>

        <section>
          <h2 className="t-h3">{gated ? "Como rejeitar ou mudar de ideia" : "Suas escolhas"}</h2>
          <p className="t-body mt-2 text-ink-soft">
            {gated
              ? "Você pode rejeitar os cookies opcionais no aviso que aparece na primeira visita e mudar a sua escolha a qualquer momento, aqui ou em \"Preferências de privacidade\", no rodapé do site. Se você retirar o aceite, deixamos de enviar novos eventos para essas ferramentas. Rejeitar não limita o uso da busca, a navegação pelas cidades ou a compra."
              : "O aviso de cookies registra a sua escolha, mas ela não desliga as ferramentas de medição acima. Para limitar esse rastreamento, use as configurações do seu navegador, extensões de bloqueio ou os controles de anúncios da Meta e do Google (links nas políticas acima). Nada disso limita o uso da busca, a navegação pelas cidades ou a compra."}
          </p>
          <div className="mt-3">
            <PrivacyPreferencesLink />
          </div>
        </section>

        <section>
          <h2 className="t-h3">Assistente virtual</h2>
          <p className="t-body mt-2 text-ink-soft">
            Quando você escreve no assistente, guardamos a pergunta e o tipo de resposta por até 90 dias, só para melhorar as respostas. Não guardamos
            quem perguntou: nem IP, nem cookie, nem identificação do visitante. E-mails e números longos (telefone, CEP, número de pedido) são
            apagados do texto antes de guardar, e mensagens com CPF, cartão ou senha não são guardadas. Para tratar do seu pedido, use Meus pedidos
            ou o WhatsApp, sem escrever dados pessoais no chat.
          </p>
        </section>

        <section>
          <h2 className="t-h3">Inscrição no programa de parceiros</h2>
          <p className="t-body mt-2 text-ink-soft">
            Quem se inscreve em{" "}
            <Link href={`/${region}/seja-parceiro`} className="link-line font-semibold">
              Seja parceiro
            </Link>{" "}
            nos informa nome, WhatsApp, cidade e perfil e, se quiser, e-mail, Instagram, número de seguidores e uma mensagem. Usamos esses dados só para
            avaliar a inscrição e conversar sobre a parceria. Eles ficam guardados por até {PARTNER_RETENTION_DAYS} dias e depois são apagados; quando a
            parceria é fechada, ficam enquanto ela durar. Não pedimos CPF, endereço nem dados bancários nessa etapa.
          </p>
        </section>

        <section>
          <h2 className="t-h3">Compra e dados na loja</h2>
          <p className="t-body mt-2 text-ink-soft">
            Você escolhe a cidade e o estilo aqui e conclui a compra {checkoutStoreFor(region).finishIn}, onde ficam tamanho, cor,
            frete, pagamento e endereço. A loja tem a sua própria política de privacidade e os seus próprios cookies, e
            é ela que vale para tudo o que acontece lá.
          </p>
        </section>
      </div>
    </div>
  );
}
