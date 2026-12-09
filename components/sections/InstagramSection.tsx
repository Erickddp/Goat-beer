import { getInstagramFeed } from "@/lib/instagram/server";
import Instagram from "./Instagram";

/** Galería de Instagram: API oficial si hay token, posts elegidos a mano, o el mosaico de la marca. */
export default async function InstagramSection() {
  const feed = await getInstagramFeed();
  return <Instagram posts={feed.posts} />;
}
