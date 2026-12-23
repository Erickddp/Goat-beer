import { getSitePhotos, sitePhotoSrc } from "@/lib/site-photos/server";
import Crave from "./Crave";

/** "Así se sirve" con las fotos y frases del panel; sin ninguna, las que vienen con el sitio. */
export default async function CraveSection() {
  const photos = await getSitePhotos("crave");
  const custom = photos
    .filter((p) => p.title)
    .map((p) => ({ src: sitePhotoSrc(p.id), word: p.title!, line: p.body ?? "", alt: p.alt, unoptimized: true }));
  return <Crave custom={custom} />;
}
