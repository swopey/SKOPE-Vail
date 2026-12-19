/* SKOPE map key, served from Cloudflare, never from GitHub.
   The key itself lives in Cloudflare Pages > Settings > Variables and
   Secrets, under the name MAPBOX_TOKEN. This file only hands it to the
   app, so the app never has to ask for it again on any phone. */
export async function onRequest(context) {
  var t = (context.env && context.env.MAPBOX_TOKEN) || '';
  return new Response(t, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }
  });
}
