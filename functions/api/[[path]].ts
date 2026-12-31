// Preserve the edge request (including WebSocket upgrade) through a private service binding.
export const onRequest: PagesFunction<{ GAME: Fetcher }> = ({ request, env }) => env.GAME.fetch(request)
