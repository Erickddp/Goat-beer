import { getInstagramFeed } from "@/lib/instagram/server";
import { getSitePhotos, sitePhotoSrc } from "@/lib/site-photos/server";
import Instagram from "./Instagram";

/** Galería: posts de Instagram si hay token o elegidos a mano; si no, las fotos del panel o las que vienen con el sitio. */
export default async function InstagramSection() {
  const [feed, photos] = await Promise.all([getInstagramFeed(), getSitePhotos("gallery")]);
  const gallery = photos.map((p) => ({ src: sitePhotoSrc(p.id), alt: p.alt, width: p.width, height: p.height, unoptimized: true }));
  return <Instagram posts={feed.posts} gallery={gallery} />;
}
