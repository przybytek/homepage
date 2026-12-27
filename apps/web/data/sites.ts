// The sites the stats page reports on. The ids must match SITES in
// infra/lambda/visits/index.mjs and STACK_PREFIXES in infra/lambda/costs/index.mjs,
// and each site's visit counter sends its id as ?site=<id>.
export interface Site {
  id: string
  name: string
  url: string
}

export const sites: Site[] = [
  { id: 'home', name: 'przybytek.com', url: 'https://przybytek.com' },
  { id: 'pantheon', name: 'Pantheon', url: 'https://pantheon.przybytek.com' },
  { id: 'murder-board', name: 'Murder Board', url: 'https://murder-board.przybytek.com' },
  {
    id: 'keybind-studio',
    name: 'ESDF Keybind Studio',
    url: 'https://wow-keybind-studio.przybytek.com',
  },
]
