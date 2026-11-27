#!/usr/bin/env node
import { createServer as createHttpServer } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createServer } from './speakerspice.js'

const PORT = Number(process.env.PORT || 8787)
const TOKEN = process.env.SPEAKERSPICE_TOKEN || ''
const MCP_PATH = '/mcp'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
  'Access-Control-Max-Age': '86400',
}

const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'Content-Type': 'application/json', ...CORS, ...headers })
  res.end(JSON.stringify(body))
}

const rpcError = (code, message, id = null) => ({ jsonrpc: '2.0', error: { code, message }, id })

async function readBody(req) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 4e6) throw new Error('Request body too large')
  }
  return raw ? JSON.parse(raw) : undefined
}

const httpServer = createHttpServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)

  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end() }
  if (url.pathname === '/healthz') return send(res, 200, { ok: true, server: 'speakerspice-mcp' })
  if (url.pathname !== MCP_PATH) return send(res, 404, { error: `MCP endpoint is ${MCP_PATH}` })

  if (TOKEN) {
    const auth = req.headers.authorization || ''
    if (auth !== `Bearer ${TOKEN}`) {
      return send(res, 401, rpcError(-32001, 'Unauthorized: missing or invalid bearer token'),
        { 'WWW-Authenticate': 'Bearer' })
    }
  }

  if (req.method !== 'POST') {
    return send(res, 405, rpcError(-32000, 'Method not allowed: this server is stateless, POST each request'),
      { Allow: 'POST, OPTIONS' })
  }

  let body
  try { body = await readBody(req) } catch (e) { return send(res, 400, rpcError(-32700, `Parse error: ${e.message}`)) }

  const server = createServer()
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => { transport.close(); server.close() })
  try {
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v)
    await server.connect(transport)
    await transport.handleRequest(req, res, body)
  } catch (e) {
    if (!res.headersSent) send(res, 500, rpcError(-32603, `Internal error: ${e.message}`))
  }
})

httpServer.listen(PORT, () => {
  console.error(`SpeakerSpice MCP server listening on http://0.0.0.0:${PORT}${MCP_PATH}`
    + (TOKEN ? ' (bearer auth ON)' : ' (NO AUTH — set SPEAKERSPICE_TOKEN before exposing publicly)'))
})
