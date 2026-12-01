import { notFound, redirect } from "next/navigation";
import { isRegionSlug } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";
import { articleNavItems } from "@/lib/umapenca/nav";

export const revalidate = 3600;

type Props = { params: Promise<{ region: string }> };

export function generateStaticParams() {
  return [];
}

/**
 * "Outros artigos" was one page for canecas and ecobags; each kind now has its own (`/<region>/canecas`, `/<region>/ecobags`). The old address stays alive
 * for the links already out there (the home's "Ver todas", the Uma Penca store's header, shared filters) and leads to the first kind the region has. A
 * temporary redirect: where it leads follows what the feed has. The city filter (`?cidade=`, `?uf=`) is not carried over: reading it here would make
 * the page dynamic.
 */
export default async function OutrosArtigosPage({ params }: Props) {
  const { region } = await params;
  if (!isRegionSlug(region) || !isRegionLaunched(region)) notFound();
  const [first] = articleNavItems(region);
  if (!first) notFound();
  redirect(first.href);
}
