// Egy § története, régebbi ablak: csak a `datum` napnál korábbi időállapotok.
// A lapozás útvonal-szegmens, nem query-paraméter, hogy az oldal cache-elhető maradjon.

import type { Metadata } from "next";
import TortenetNezet, { tortenetMetadata } from "../../../TortenetNezet";

// késve bekerülő régebbi időállapot ezt az ablakot is érintheti
export const revalidate = 21600;

interface Props {
  params: Promise<{ slug: string; horgony: string; datum: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, horgony, datum } = await params;
  return tortenetMetadata({ slug, horgony, elott: datum });
}

export default async function SzakaszTortenetRegebbiOldal({ params }: Props) {
  const { slug, horgony, datum } = await params;
  return <TortenetNezet slug={slug} horgony={horgony} elott={datum} />;
}
