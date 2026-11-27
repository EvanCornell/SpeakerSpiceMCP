#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createServer } from './speakerspice.js'

await createServer().connect(new StdioServerTransport())
console.error('SpeakerSpice MCP server ready (stdio)')
