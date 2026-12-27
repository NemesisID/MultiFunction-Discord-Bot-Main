import {existsSync} from 'node:fs'
if(existsSync('.env'))process.loadEnvFile('.env')
const production=new URL('./lavalink.env',import.meta.url)
if(existsSync(production))process.loadEnvFile(production)
await import('./bot.mjs')
