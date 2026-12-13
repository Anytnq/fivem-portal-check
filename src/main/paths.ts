import { app } from 'electron'
import { join } from 'path'

const demo = process.argv.includes('--demo') || process.argv.includes('--screenshots')
// ponytail: the folder keeps the name from before the rename to FiveM Portal Check, so settings and the portal session stay.
app.setPath('userData', join(app.getPath('appData'), demo ? 'fivem-portal-push-demo' : 'fivem-portal-push'))
