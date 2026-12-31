export function heartbeat(ctx: DurableObjectState) {
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
}

export function send(socket: WebSocket, data: unknown) {
  try {
    socket.send(JSON.stringify(data))
  } catch {
    // A tab can disappear while a broadcast is in progress.
    try {
      socket.close(1011, 'Reconnect')
    } catch {
      /* already closed */
    }
  }
}

export function subscribe(ctx: DurableObjectState, who: { player: string }, ...messages: unknown[]) {
  const [client, server] = Object.values(new WebSocketPair())
  ctx.acceptWebSocket(server, [who.player])
  server.serializeAttachment(who)
  for (const msg of messages) send(server, msg)
  return new Response(null, { status: 101, webSocket: client })
}
