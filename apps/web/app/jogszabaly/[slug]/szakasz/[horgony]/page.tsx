// Egy § története: a legfrissebb időállapotok ablaka. A régebbi változások az
// elott/[datum] oldalon folytatódnak.

import type { Metadata } from "next";
import TortenetNezet, { tortenetMetadata } from "../TortenetNezet";

export const revalidate = 21600;

interface Props {
  params: Promise<{ slug: string; horgony: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return tortenetMetadata(await params);
}

export default async function SzakaszTortenetOldal({ params }: Props) {
  const { slug, horgony } = await params;
  return <TortenetNezet slug={slug} horgony={horgony} />;
}
