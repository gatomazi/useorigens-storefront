import type { Metadata } from "next";
import { ArticleKindPage, articleKindMetadata } from "@/components/umapenca/ArticleKindPage";

export const revalidate = 3600;

type Props = { params: Promise<{ region: string }> };

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { region } = await params;
  return articleKindMetadata(region, "ecobag");
}

/** `/<region>/ecobags`: the Uma Penca ecobags of the region, on a page of their own (see ArticleKindPage). */
export default async function EcobagsPage({ params }: Props) {
  const { region } = await params;
  return <ArticleKindPage region={region} kind="ecobag" />;
}
